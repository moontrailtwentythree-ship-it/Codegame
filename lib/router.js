// =====================================================================
// API Router (shared by local Node server AND Vercel /api serverless)
// =====================================================================
import {
  addPermanentUserNumber,
  authenticateAccount,
  buildClientSnapshot,
  cancelPendingReplies,
  countUserThreads,
  findOrCreateThread,
  getAdminOverview,
  getAllAllocatedPhones,
  getSettings,
  getThreadById,
  getThreadsForLine,
  getUserNumbers,
  getVisibleMessages,
  insertMessage,
  rehydrateFromClientSnapshot,
  signToken,
  updateSettings,
  updateThread,
  verifyToken
} from './store.js';
import {
  assignLeadBehavior,
  cityForPhone,
  computeHumanDelayMs,
  detectUserGender,
  generateRandomUSNumber,
  generateSimulatedUSReply,
  normalizeUSPhone,
  pickPersona
} from './us_engine.js';

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (e) { resolve({}); }
    });
    req.on('error', reject);
  });
}

function getAuthAccount(req) {
  const h = req.headers.authorization || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  return verifyToken(tok);
}

export async function handleApiRequest(req, res, urlObj) {
  const route = urlObj.pathname.replace(/^\/api/, '') || '/';
  const method = req.method.toUpperCase();

  try {
    // 1. Login (only valid 1,000 credentials + admin)
    if (route === '/login' && method === 'POST') {
      const { username, password } = await readBody(req);
      const acc = await authenticateAccount(username, password);
      if (!acc) {
        return json(res, 401, { error: 'Invalid User ID or Password. Access restricted to authorized accounts.' });
      }
      const token = signToken(acc);
      return json(res, 200, {
        token,
        user: { username: acc.username, role: acc.role }
      });
    }

    // Require valid auth for all other routes
    const acc = getAuthAccount(req);
    if (!acc) {
      return json(res, 401, { error: 'Session expired or unauthorized.' });
    }

    // Rehydrate serverless memory if Supabase isn't active yet
    const snapHeader = req.headers['x-pl-snap'] || '';
    if (snapHeader) rehydrateFromClientSnapshot(acc.username, snapHeader);

    const withSnap = payload => {
      const snap = buildClientSnapshot(acc.username);
      return snap ? { ...payload, snap } : payload;
    };

    // 2. Session & Numbers
    if (route === '/me' && method === 'GET') {
      const numbers = await getUserNumbers(acc.username);
      return json(res, 200, withSnap({
        user: { username: acc.username, role: acc.role },
        numbers,
        maxNumbers: 10
      }));
    }

    // 3. Generate permanent random US From number (Max 10, NON-DELETABLE)
    if (route === '/numbers/generate' && method === 'POST') {
      const current = await getUserNumbers(acc.username);
      if (current.length >= 10) {
        return json(res, 403, { error: 'Maximum limit of 10 permanent US numbers reached for this account.' });
      }
      const allocated = await getAllAllocatedPhones();
      const gen = generateRandomUSNumber(allocated);
      const created = await addPermanentUserNumber(acc.username, gen.phone, gen.area_city);
      const updated = await getUserNumbers(acc.username);
      return json(res, 200, withSnap({ number: created, numbers: updated, maxNumbers: 10 }));
    }

    // Explicitly block any DELETE attempt on /numbers
    if (route.startsWith('/numbers') && method === 'DELETE') {
      return json(res, 403, { error: 'Allocated US numbers are permanent and cannot be deleted.' });
    }

    // 4. List threads for a selected From US number (Window 2)
    if (route === '/threads' && method === 'GET') {
      const fromPhone = urlObj.searchParams.get('from') || '';
      const myNums = await getUserNumbers(acc.username);
      if (!myNums.some(n => n.phone === fromPhone)) {
        return json(res, 403, { error: 'Selected From number does not belong to this account.' });
      }
      const threads = await getThreadsForLine(acc.username, fromPhone);
      return json(res, 200, withSnap({ threads }));
    }

    // 5. Fetch messages for a specific thread (Window 3)
    if (route === '/messages' && method === 'GET') {
      const threadId = urlObj.searchParams.get('threadId') || '';
      const isAdmin = acc.role === 'admin';
      const thread = await getThreadById(acc.username, threadId, isAdmin);
      if (!thread) return json(res, 404, { error: 'Conversation not found.' });
      const { messages, typing } = await getVisibleMessages(thread.id, !isAdmin);
      return json(res, 200, withSnap({
        thread: {
          id: thread.id,
          from_phone: thread.from_phone,
          to_phone: thread.to_phone,
          to_city: thread.to_city
        },
        messages,
        typing
      }));
    }

    // 6. Send manual SMS from From -> To (Window 3) & schedule automated US reply
    if (route === '/messages/send' && method === 'POST') {
      const { fromPhone, toPhone, body } = await readBody(req);
      const text = String(body || '').trim();
      if (!text) return json(res, 400, { error: 'Message text cannot be empty.' });

      const myNums = await getUserNumbers(acc.username);
      if (!myNums.some(n => n.phone === fromPhone)) {
        return json(res, 403, { error: 'Please select a valid From US number from the left panel first.' });
      }

      const formattedTo = normalizeUSPhone(toPhone);
      if (!formattedTo) {
        return json(res, 400, { error: 'Enter a valid 10-digit US phone number (e.g. +1 (212) 555-0192 or 2124829104).' });
      }
      if (formattedTo === fromPhone) {
        return json(res, 400, { error: 'From and To US numbers cannot be identical.' });
      }

      const toCity = cityForPhone(formattedTo);
      const priorThreads = await countUserThreads(acc.username);
      const initBehavior = assignLeadBehavior(acc.username, formattedTo, priorThreads);
      let thread = await findOrCreateThread(acc.username, fromPhone, formattedTo, toCity, initBehavior);

      const nowIso = new Date().toISOString();
      await insertMessage(thread.id, 'me', text, nowIso, true);

      // Detect if user mentioned their gender -> lock opposite US persona gender!
      const detectedGender = detectUserGender(text);
      const patch = { last_activity_at: nowIso };

      if (detectedGender && !thread.user_gender) {
        const oppositeGender = detectedGender === 'male' ? 'female' : 'male';
        const persona = pickPersona(`${acc.username}::${formattedTo}`, oppositeGender);
        Object.assign(patch, {
          user_gender: detectedGender,
          persona_gender: persona.persona_gender,
          persona_name: persona.persona_name,
          persona_bio: persona.persona_bio
        });
      } else if (!thread.persona_name) {
        // Assign default US persona (flips automatically if user later states gender)
        const defaultGender = (formattedTo.charCodeAt(5) % 2 === 0) ? 'female' : 'male';
        const persona = pickPersona(`${acc.username}::${formattedTo}`, defaultGender);
        Object.assign(patch, {
          persona_gender: persona.persona_gender,
          persona_name: persona.persona_name,
          persona_bio: persona.persona_bio
        });
      }

      thread = await updateThread(thread.id, patch) || { ...thread, ...patch };

      // Check if this To number is eligible to reply (30-35% reply rate; busy_cutoff stops once closed)
      if (thread.behavior !== 'no_reply' && !thread.closed) {
        // If user sent multiple quick messages before previous reply delivered, merge into one fresh reply
        const cancelled = await cancelPendingReplies(thread.id);
        const adjustedAiCount = Math.max(0, (thread.ai_replies_sent || 0) - cancelled);
        thread.ai_replies_sent = adjustedAiCount;

        const settings = await getSettings();
        const { messages: visibleHistory } = await getVisibleMessages(thread.id, false);
        const replyText = await generateSimulatedUSReply(thread, visibleHistory, settings.geminiApiKey);
        const delayMs = computeHumanDelayMs(thread, settings.timingMode);
        const deliverIso = new Date(Date.now() + delayMs).toISOString();

        await insertMessage(thread.id, 'them', replyText, deliverIso, false);

        const nextSent = adjustedAiCount + 1;
        const willClose = thread.behavior === 'busy_cutoff' && nextSent >= (thread.cutoff_after || 2);
        const nextStreak = delayMs >= 4 * 60 * 1000 ? 0 : (thread.streak_count || 0) + 1;

        await updateThread(thread.id, {
          ai_replies_sent: nextSent,
          closed: willClose,
          streak_count: nextStreak,
          last_activity_at: deliverIso > nowIso ? nowIso : deliverIso
        });
      }

      const { messages, typing } = await getVisibleMessages(thread.id, true);
      return json(res, 200, withSnap({
        thread: {
          id: thread.id,
          from_phone: thread.from_phone,
          to_phone: thread.to_phone,
          to_city: thread.to_city
        },
        messages,
        typing
      }));
    }

    // 7. Admin-Only Endpoints (manage settings, view 1,000 credentials & live chats)
    if (route.startsWith('/admin')) {
      if (acc.role !== 'admin') {
        return json(res, 403, { error: 'Admin privileges required.' });
      }
      if (route === '/admin/overview' && method === 'GET') {
        const [overview, settings] = await Promise.all([getAdminOverview(), getSettings()]);
        return json(res, 200, {
          ...overview,
          settings: {
            timingMode: settings.timingMode,
            storageMode: settings.storageMode,
            hasGeminiKey: Boolean(settings.geminiApiKey)
          }
        });
      }
      if (route === '/admin/settings' && method === 'POST') {
        const body = await readBody(req);
        const patch = {};
        if (body.timingMode === 'human' || body.timingMode === 'fast') patch.timingMode = body.timingMode;
        if (typeof body.geminiApiKey === 'string') patch.geminiApiKey = body.geminiApiKey.trim();
        const updated = await updateSettings(patch);
        return json(res, 200, {
          settings: {
            timingMode: updated.timingMode,
            storageMode: updated.storageMode,
            hasGeminiKey: Boolean(updated.geminiApiKey)
          }
        });
      }
    }

    return json(res, 404, { error: 'Endpoint not found.' });
  } catch (err) {
    return json(res, 500, { error: err.message || 'Internal server error' });
  }
}
