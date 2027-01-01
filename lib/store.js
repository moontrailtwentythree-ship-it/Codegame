// =====================================================================
// Unified Data Store:
// - Automatically uses Supabase PostgreSQL REST API when SUPABASE_URL
//   and SUPABASE_SERVICE_KEY are set (100% Free Forever Cloud DB!)
// - Falls back seamlessly to persistent local JSON DB (data/store.json)
//   for zero-config local execution.
// =====================================================================
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADMIN_ACCOUNT, ensureCredentialFiles, generate1000Accounts } from './accounts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function resolveWritableDataDir() {
  const localDir = path.join(ROOT, 'data');
  try {
    fs.mkdirSync(localDir, { recursive: true });
    fs.accessSync(localDir, fs.constants.W_OK);
    return localDir;
  } catch (_) {
    const tmpDir = path.join(os.tmpdir(), 'pulseline-data');
    try { fs.mkdirSync(tmpDir, { recursive: true }); } catch (_) {}
    return tmpDir;
  }
}

const DATA_DIR = resolveWritableDataDir();
const DB_FILE = path.join(DATA_DIR, 'store.json');

const ALL_ACCOUNTS = [ADMIN_ACCOUNT, ...generate1000Accounts()];
const ACCOUNT_MAP = new Map(ALL_ACCOUNTS.map(a => [a.username.toUpperCase(), a]));

try { ensureCredentialFiles(); } catch (_) {}

function supaCfg() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY || '';
  return url && key ? { url, key } : null;
}

async function supaReq(tablePath, method = 'GET', body = null, prefer = 'return=representation') {
  const cfg = supaCfg();
  const headers = {
    apikey: cfg.key,
    ...(cfg.key.startsWith('eyJ') ? { Authorization: `Bearer ${cfg.key}` } : {}),
    'Content-Type': 'application/json',
    Prefer: prefer
  };
  const res = await fetch(`${cfg.url}/rest/v1/${tablePath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Supabase ${method} ${tablePath} -> ${res.status}: ${txt}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// ---------------- Local Persistent Store ----------------
let localCache = null;
function loadLocal() {
  if (localCache) return localCache;
  if (fs.existsSync(DB_FILE)) {
    try {
      localCache = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      localCache.settings = localCache.settings || { timingMode: 'human', geminiApiKey: '' };
      return localCache;
    } catch (_) {}
  }
  localCache = {
    numbers: [],   // { id, username, phone, area_city, created_at }
    threads: [],   // { id, username, from_phone, to_phone, to_city, behavior, cutoff_after, ai_replies_sent, closed, user_gender, persona_gender, persona_name, persona_bio, streak_count, last_activity_at, created_at }
    messages: [],  // { id, thread_id, sender, body, created_at, deliver_at, read_by_user }
    settings: { timingMode: 'human', geminiApiKey: '' }
  };
  saveLocal();
  return localCache;
}

function saveLocal() {
  if (!localCache) return;
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(localCache, null, 2), 'utf8');
  } catch (_) {}
}

// ---------------- Signed Stateless Auth Token ----------------
const TOKEN_SECRET = process.env.AUTH_SECRET || 'pulseline-us-2027-hmac-secret-key-9941';

export function signToken(account) {
  const payload = Buffer.from(JSON.stringify({
    u: account.username,
    r: account.role,
    iat: Date.now()
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    const obj = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const acc = ACCOUNT_MAP.get(String(obj.u || '').toUpperCase());
    return acc || null;
  } catch (_) {
    return null;
  }
}

export async function authenticateAccount(username, password) {
  const cleanUser = String(username || '').trim().toUpperCase();
  const cleanPass = String(password || '').trim();
  const acc = ACCOUNT_MAP.get(cleanUser);
  if (!acc || acc.password !== cleanPass) return null;

  // Ensure account row exists in Supabase if connected
  if (supaCfg()) {
    try {
      await supaReq(
        'pl_accounts?on_conflict=username',
        'POST',
        [{ username: acc.username, password: acc.password, role: acc.role }],
        'resolution=merge-duplicates,return=minimal'
      );
    } catch (_) {}
  }
  return acc;
}

export function listAllAccountsMeta() {
  return ALL_ACCOUNTS.filter(a => a.role === 'user');
}

// ---------------- Settings ----------------
export async function getSettings() {
  const envGemini = process.env.GEMINI_API_KEY || '';
  if (supaCfg()) {
    try {
      const rows = await supaReq('pl_settings?select=*');
      const map = Object.fromEntries((rows || []).map(r => [r.key, r.value]));
      return {
        timingMode: map.timingMode || 'human',
        geminiApiKey: map.geminiApiKey || envGemini,
        storageMode: 'supabase'
      };
    } catch (_) {}
  }
  const db = loadLocal();
  return {
    timingMode: db.settings.timingMode || 'human',
    geminiApiKey: db.settings.geminiApiKey || envGemini,
    storageMode: 'local'
  };
}

export async function updateSettings(patch) {
  if (supaCfg()) {
    const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
    if (entries.length) {
      await supaReq(
        'pl_settings?on_conflict=key',
        'POST',
        entries.map(([key, value]) => ({ key, value: String(value) })),
        'resolution=merge-duplicates,return=minimal'
      );
    }
    return getSettings();
  }
  const db = loadLocal();
  if (patch.timingMode !== undefined) db.settings.timingMode = patch.timingMode;
  if (patch.geminiApiKey !== undefined) db.settings.geminiApiKey = patch.geminiApiKey;
  saveLocal();
  return getSettings();
}

// ---------------- Permanent US Numbers (Max 10, NON-DELETABLE) ----------------
export async function getUserNumbers(username) {
  if (supaCfg()) {
    const rows = await supaReq(`pl_numbers?username=eq.${encodeURIComponent(username)}&order=created_at.asc`);
    return rows || [];
  }
  const db = loadLocal();
  return db.numbers.filter(n => n.username === username);
}

export async function getAllAllocatedPhones() {
  if (supaCfg()) {
    const rows = await supaReq('pl_numbers?select=phone');
    return new Set((rows || []).map(r => r.phone));
  }
  const db = loadLocal();
  return new Set(db.numbers.map(n => n.phone));
}

export async function addPermanentUserNumber(username, phone, area_city) {
  const current = await getUserNumbers(username);
  if (current.length >= 10) {
    throw new Error('LIMIT_10_REACHED');
  }
  const row = {
    id: crypto.randomUUID(),
    username,
    phone,
    area_city,
    created_at: new Date().toISOString()
  };
  if (supaCfg()) {
    const ins = await supaReq('pl_numbers', 'POST', [row]);
    return ins[0];
  }
  const db = loadLocal();
  db.numbers.push(row);
  saveLocal();
  return row;
}

// ---------------- Threads & Messages ----------------
export async function getThreadsForLine(username, fromPhone) {
  const nowIso = new Date().toISOString();
  if (supaCfg()) {
    const threads = await supaReq(
      `pl_threads?username=eq.${encodeURIComponent(username)}&from_phone=eq.${encodeURIComponent(fromPhone)}&order=last_activity_at.desc`
    ) || [];
    if (!threads.length) return [];
    const ids = threads.map(t => `"${t.id}"`).join(',');
    const msgs = await supaReq(
      `pl_messages?thread_id=in.(${ids})&deliver_at=lte.${encodeURIComponent(nowIso)}&order=deliver_at.asc`
    ) || [];
    const byThread = new Map();
    for (const m of msgs) {
      if (!byThread.has(m.thread_id)) byThread.set(m.thread_id, []);
      byThread.get(m.thread_id).push(m);
    }
    return threads.map(t => {
      const list = byThread.get(t.id) || [];
      const last = list[list.length - 1] || null;
      const unread = list.filter(m => m.sender === 'them' && !m.read_by_user).length;
      return {
        id: t.id,
        from_phone: t.from_phone,
        to_phone: t.to_phone,
        to_city: t.to_city,
        last_message: last ? last.body : '',
        last_at: last ? last.deliver_at : t.last_activity_at,
        unread
      };
    }).sort((a, b) => new Date(b.last_at) - new Date(a.last_at));
  }

  const db = loadLocal();
  const nowMs = Date.now();
  return db.threads
    .filter(t => t.username === username && t.from_phone === fromPhone)
    .map(t => {
      const list = db.messages
        .filter(m => m.thread_id === t.id && new Date(m.deliver_at).getTime() <= nowMs)
        .sort((a, b) => new Date(a.deliver_at) - new Date(b.deliver_at));
      const last = list[list.length - 1] || null;
      const unread = list.filter(m => m.sender === 'them' && !m.read_by_user).length;
      return {
        id: t.id,
        from_phone: t.from_phone,
        to_phone: t.to_phone,
        to_city: t.to_city,
        last_message: last ? last.body : '',
        last_at: last ? last.deliver_at : t.last_activity_at,
        unread
      };
    })
    .sort((a, b) => new Date(b.last_at) - new Date(a.last_at));
}

export async function findOrCreateThread(username, fromPhone, toPhone, toCity, initBehavior) {
  if (supaCfg()) {
    const rows = await supaReq(
      `pl_threads?username=eq.${encodeURIComponent(username)}&from_phone=eq.${encodeURIComponent(fromPhone)}&to_phone=eq.${encodeURIComponent(toPhone)}`
    );
    if (rows && rows.length) return rows[0];
    const row = {
      id: crypto.randomUUID(),
      username,
      from_phone: fromPhone,
      to_phone: toPhone,
      to_city: toCity,
      behavior: initBehavior.behavior,
      cutoff_after: initBehavior.cutoff_after,
      ai_replies_sent: 0,
      closed: false,
      user_gender: null,
      persona_gender: null,
      persona_name: null,
      persona_bio: null,
      streak_count: 0,
      last_activity_at: new Date().toISOString(),
      created_at: new Date().toISOString()
    };
    const ins = await supaReq('pl_threads', 'POST', [row]);
    return ins[0];
  }

  const db = loadLocal();
  let t = db.threads.find(x => x.username === username && x.from_phone === fromPhone && x.to_phone === toPhone);
  if (t) return t;
  t = {
    id: crypto.randomUUID(),
    username,
    from_phone: fromPhone,
    to_phone: toPhone,
    to_city: toCity,
    behavior: initBehavior.behavior,
    cutoff_after: initBehavior.cutoff_after,
    ai_replies_sent: 0,
    closed: false,
    user_gender: null,
    persona_gender: null,
    persona_name: null,
    persona_bio: null,
    streak_count: 0,
    last_activity_at: new Date().toISOString(),
    created_at: new Date().toISOString()
  };
  db.threads.push(t);
  saveLocal();
  return t;
}

export async function getThreadById(username, threadId, isAdmin = false) {
  if (supaCfg()) {
    const q = isAdmin
      ? `pl_threads?id=eq.${encodeURIComponent(threadId)}`
      : `pl_threads?id=eq.${encodeURIComponent(threadId)}&username=eq.${encodeURIComponent(username)}`;
    const rows = await supaReq(q);
    return rows && rows[0] ? rows[0] : null;
  }
  const db = loadLocal();
  return db.threads.find(t => t.id === threadId && (isAdmin || t.username === username)) || null;
}

export async function updateThread(threadId, patch) {
  if (supaCfg()) {
    const rows = await supaReq(`pl_threads?id=eq.${encodeURIComponent(threadId)}`, 'PATCH', patch);
    return rows && rows[0] ? rows[0] : null;
  }
  const db = loadLocal();
  const t = db.threads.find(x => x.id === threadId);
  if (!t) return null;
  Object.assign(t, patch);
  saveLocal();
  return t;
}

export async function getVisibleMessages(threadId, markRead = false) {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  if (supaCfg()) {
    const all = await supaReq(`pl_messages?thread_id=eq.${encodeURIComponent(threadId)}&order=deliver_at.asc`) || [];
    const visible = all.filter(m => new Date(m.deliver_at).getTime() <= nowMs);
    const pendingSoon = all.some(m => {
      const dt = new Date(m.deliver_at).getTime() - nowMs;
      return m.sender === 'them' && dt > 0 && dt <= 6500;
    });
    if (markRead && visible.some(m => m.sender === 'them' && !m.read_by_user)) {
      await supaReq(
        `pl_messages?thread_id=eq.${encodeURIComponent(threadId)}&sender=eq.them&deliver_at=lte.${encodeURIComponent(nowIso)}`,
        'PATCH',
        { read_by_user: true },
        'return=minimal'
      );
    }
    return {
      messages: visible.map(m => ({
        id: m.id,
        sender: m.sender,
        body: m.body,
        at: m.deliver_at
      })),
      typing: pendingSoon
    };
  }

  const db = loadLocal();
  const all = db.messages
    .filter(m => m.thread_id === threadId)
    .sort((a, b) => new Date(a.deliver_at) - new Date(b.deliver_at));

  const visible = [];
  let pendingSoon = false;
  let dirty = false;
  for (const m of all) {
    const dt = new Date(m.deliver_at).getTime() - nowMs;
    if (dt <= 0) {
      if (markRead && m.sender === 'them' && !m.read_by_user) {
        m.read_by_user = true;
        dirty = true;
      }
      visible.push({ id: m.id, sender: m.sender, body: m.body, at: m.deliver_at });
    } else if (m.sender === 'them' && dt <= 6500) {
      pendingSoon = true;
    }
  }
  if (dirty) saveLocal();
  return { messages: visible, typing: pendingSoon };
}

export async function cancelPendingReplies(threadId) {
  const nowIso = new Date().toISOString();
  if (supaCfg()) {
    const removed = await supaReq(
      `pl_messages?thread_id=eq.${encodeURIComponent(threadId)}&sender=eq.them&deliver_at=gt.${encodeURIComponent(nowIso)}`,
      'DELETE'
    );
    return (removed || []).length;
  }
  const db = loadLocal();
  const nowMs = Date.now();
  const before = db.messages.length;
  db.messages = db.messages.filter(m => !(m.thread_id === threadId && m.sender === 'them' && new Date(m.deliver_at).getTime() > nowMs));
  const cancelled = before - db.messages.length;
  if (cancelled > 0) saveLocal();
  return cancelled;
}

export async function insertMessage(threadId, sender, body, deliverAtIso, readByUser = false) {
  const row = {
    id: crypto.randomUUID(),
    thread_id: threadId,
    sender,
    body,
    created_at: new Date().toISOString(),
    deliver_at: deliverAtIso,
    read_by_user: readByUser
  };
  if (supaCfg()) {
    const ins = await supaReq('pl_messages', 'POST', [row]);
    return ins[0];
  }
  const db = loadLocal();
  db.messages.push(row);
  saveLocal();
  return row;
}

export async function getAdminOverview() {
  const accounts = listAllAccountsMeta();
  if (supaCfg()) {
    const nums = await supaReq('pl_numbers?select=username,phone,area_city,created_at') || [];
    const threads = await supaReq('pl_threads?select=id,username,from_phone,to_phone,behavior,ai_replies_sent,last_activity_at&order=last_activity_at.desc&limit=200') || [];
    return { accounts, numbers: nums, recentThreads: threads };
  }
  const db = loadLocal();
  return {
    accounts,
    numbers: db.numbers,
    recentThreads: [...db.threads].sort((a, b) => new Date(b.last_activity_at) - new Date(a.last_activity_at)).slice(0, 200)
  };
}
