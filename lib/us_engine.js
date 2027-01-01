// =====================================================================
// US Phone Number Utilities + US Persona + Human Conversation & Timing
// =====================================================================
import crypto from 'node:crypto';

export const US_AREA_CODES = [
  ['212', 'New York, NY'], ['646', 'Manhattan, NY'], ['718', 'Brooklyn, NY'],
  ['310', 'Los Angeles, CA'], ['213', 'Los Angeles, CA'], ['415', 'San Francisco, CA'],
  ['619', 'San Diego, CA'], ['408', 'San Jose, CA'], ['312', 'Chicago, IL'],
  ['713', 'Houston, TX'], ['214', 'Dallas, TX'], ['512', 'Austin, TX'],
  ['305', 'Miami, FL'], ['407', 'Orlando, FL'], ['813', 'Tampa, FL'],
  ['404', 'Atlanta, GA'], ['206', 'Seattle, WA'], ['303', 'Denver, CO'],
  ['602', 'Phoenix, AZ'], ['702', 'Las Vegas, NV'], ['617', 'Boston, MA'],
  ['215', 'Philadelphia, PA'], ['704', 'Charlotte, NC'], ['615', 'Nashville, TN'],
  ['248', 'Detroit, MI'], ['612', 'Minneapolis, MN'], ['503', 'Portland, OR']
];

const AREA_MAP = new Map(US_AREA_CODES);

export function normalizeUSPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  let ten = '';
  if (digits.length === 10) ten = digits;
  else if (digits.length === 11 && digits.startsWith('1')) ten = digits.slice(1);
  else return null;
  if (ten[0] === '0' || ten[0] === '1') return null;
  return `+1 (${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6, 10)}`;
}

export function cityForPhone(formatted) {
  const m = /\((\d{3})\)/.exec(formatted || '');
  if (!m) return 'United States';
  return AREA_MAP.get(m[1]) || `US Area ${m[1]}`;
}

export function generateRandomUSNumber(existingSet = new Set()) {
  for (let tries = 0; tries < 200; tries++) {
    const [area, city] = US_AREA_CODES[crypto.randomInt(0, US_AREA_CODES.length)];
    const exchFirst = crypto.randomInt(2, 10);
    const exchRest = String(crypto.randomInt(0, 100)).padStart(2, '0');
    // Avoid 555 fictional range so numbers look 100% authentic
    const exch = `${exchFirst}${exchRest}` === '555' ? '548' : `${exchFirst}${exchRest}`;
    const line = String(crypto.randomInt(1000, 9999));
    const phone = `+1 (${area}) ${exch}-${line}`;
    if (!existingSet.has(phone)) return { phone, area_city: city };
  }
  throw new Error('Could not allocate unique US number');
}

// =====================================================================
// Exact Statistical Outcome Distribution per 100 Random Target Numbers:
// - 67% -> 'no_reply'      (65-70 out of 100 never reply)
// - 33% -> reply total     (30-35 out of 100 reply):
//     * 13% -> 'engaged'     (10-15 out of 100 hold long friendly chats)
//     * 20% -> 'busy_cutoff' (remaining 15-22 give busy/talk-tomorrow excuse & end)
// =====================================================================
// First conversation on an account always engages so initial testing works immediately;
// Across 100 random target numbers: 33% reply (13% long engaged + 20% busy cutoff), 67% no reply.
export function assignLeadBehavior(username, toPhone, existingThreadCount = 0) {
  if (existingThreadCount === 0) {
    return { behavior: 'engaged', cutoff_after: 999 };
  }
  const h = crypto.createHash('sha256').update(`${username}::${toPhone}::lead-v1`).digest();
  const bucket = h.readUInt32BE(0) % 100; // exact uniform 0..99
  if (bucket >= 33) {
    return { behavior: 'no_reply', cutoff_after: 0 };
  }
  if (bucket < 13) {
    return { behavior: 'engaged', cutoff_after: 999 };
  }
  const cutoff_after = 1 + (h[4] % 2);
  return { behavior: 'busy_cutoff', cutoff_after };
}

const FEMALE_PERSONAS = [
  { name: 'Chloe', age: 25, job: 'graphic designer', hobby: 'iced matcha & weekend hikes' },
  { name: 'Madison', age: 27, job: 'dental hygienist', hobby: 'pilates and trying new coffee spots' },
  { name: 'Hannah', age: 24, job: 'marketing coordinator', hobby: 'cooking pasta & Netflix thrillers' },
  { name: 'Brooke', age: 28, job: 'real estate assistant', hobby: 'walking her golden retriever' },
  { name: 'Savannah', age: 26, job: 'boutique manager', hobby: 'beach drives and indie playlists' },
  { name: 'Hailey', age: 23, job: 'nursing student', hobby: 'late-night Target runs and baking' },
  { name: 'Lauren', age: 29, job: 'event planner', hobby: 'traveling and farmer markets' },
  { name: 'Maya', age: 25, job: 'photographer', hobby: 'sunset shoots and vinyl records' }
];

const MALE_PERSONAS = [
  { name: 'Tyler', age: 27, job: 'software tech', hobby: 'basketball and weekend BBQ' },
  { name: 'Austin', age: 28, job: 'project coordinator', hobby: 'gym workouts and road trips' },
  { name: 'Jake', age: 26, job: 'sales rep', hobby: 'college football and trying taco trucks' },
  { name: 'Ryan', age: 30, job: 'logistics manager', hobby: 'fishing and morning runs' },
  { name: 'Ethan', age: 25, job: 'videographer', hobby: 'editing clips and specialty coffee' },
  { name: 'Connor', age: 29, job: 'fitness trainer', hobby: 'meal prep and hiking trails' },
  { name: 'Noah', age: 26, job: 'accountant', hobby: 'fantasy sports and cooking steaks' },
  { name: 'logan', age: 27, job: 'auto detailer', hobby: 'cars and late-night podcasts' }
];

export function pickPersona(seedKey, targetGender) {
  const pool = targetGender === 'male' ? MALE_PERSONAS : FEMALE_PERSONAS;
  const h = crypto.createHash('md5').update(seedKey).digest();
  const p = pool[h[0] % pool.length];
  const properName = p.name[0].toUpperCase() + p.name.slice(1);
  return {
    persona_gender: targetGender,
    persona_name: properName,
    persona_bio: `${properName}, ${p.age}, works as a ${p.job}, enjoys ${p.hobby}`
  };
}

// Detect if user revealed their own gender in text -> lock opposite gender!
export function detectUserGender(text) {
  const s = String(text || '').toLowerCase();
  const malePatterns = [
    /\bi\s*am\s*(a\s*)?(boy|guy|man|male|gentleman|dude)\b/,
    /\bi'?m\s*(a\s*)?(boy|guy|man|male|gentleman|dude)\b/,
    /\bmy\s*gender\s*is\s*male\b/,
    /\b(male|guy|man)\s*here\b/
  ];
  const femalePatterns = [
    /\bi\s*am\s*(a\s*)?(girl|woman|female|lady|gal)\b/,
    /\bi'?m\s*(a\s*)?(girl|woman|female|lady|gal)\b/,
    /\bmy\s*gender\s*is\s*female\b/,
    /\b(female|girl|woman|lady)\s*here\b/
  ];
  for (const re of malePatterns) if (re.test(s)) return 'male';
  for (const re of femalePatterns) if (re.test(s)) return 'female';
  return null;
}

// =====================================================================
// Human-Realistic Reply Delay Workflow:
// - Quick Demo Mode (admin test toggle): 4s - 11s
// - Real Human Workflow Mode (default):
//   * First reply to unknown number: 55s - 170s (~1-3 min)
//   * Active streak (2-3 quick back-and-forth msgs): 35s - 85s (~1 min)
//   * Periodic human pause (stepped away / busy / checking later):
//     5 - 8 minutes OR 14 - 20 minutes!
// =====================================================================
export function computeHumanDelayMs(thread, timingMode = 'human') {
  if (timingMode === 'fast') {
    return (4 + crypto.randomInt(0, 6)) * 1000;
  }
  const sent = thread.ai_replies_sent || 0;
  const streak = thread.streak_count || 0;

  // First reply: 12s to 28s so real-time chat feels responsive and alive!
  if (sent === 0) {
    return crypto.randomInt(12, 29) * 1000;
  }
  // Natural human workflow: 2-3 rapid replies (~20-55s), then occasional 4-7m or 12-20m break
  const roll = crypto.randomInt(0, 100);
  if (streak >= 3 || roll < 20) {
    if (roll < 8 || streak >= 4) {
      return crypto.randomInt(12 * 60, 20 * 60) * 1000; // 12 - 20 min break
    }
    return crypto.randomInt(4 * 60, 7 * 60 + 30) * 1000; // 4 - 7.5 min break
  }
  return crypto.randomInt(18, 55) * 1000; // active texting burst
}

const BUSY_SIGNOFFS = [
  "hey sorry i'm super swamped at work rn, i'll talk to you tomorrow!",
  "actually i'm kinda busy right now, gotta run into a meeting. talk tomorrow?",
  "hey i'm driving rn and super tied up today, i'll text you tomorrow",
  "sorry something just came up at home, i'm too busy right now. catch up tomorrow!",
  "hey my shift just started so i can't really text rn, talk to you tomorrow!",
  "honestly today is crazy busy for me lol, let me hit you back tomorrow",
  "gotta head out right now, super busy afternoon. i'll message you tomorrow!"
];

function pickFrom(arr, seed) {
  return arr[Math.abs(seed) % arr.length];
}

// Built-in contextual American SMS fallback (works even with no API key)
function fallbackUSReply(thread, history, isFinalCutoff) {
  if (isFinalCutoff) {
    return pickFrom(BUSY_SIGNOFFS, history.length + thread.to_phone.charCodeAt(5));
  }
  const lastUserMsg = [...history].reverse().find(m => m.sender === 'me')?.body || '';
  const low = lastUserMsg.toLowerCase();
  const city = (thread.to_city || 'here').split(',')[0];
  const turn = thread.ai_replies_sent || 0;
  const seed = lastUserMsg.length + turn * 7 + thread.to_phone.charCodeAt(6);

  // First-ever reply
  if (turn === 0) {
    if (/\b(how are you|how's your day|how is your day|doing today)\b/.test(low)) {
      return pickFrom([
        "hey! doing pretty good tbh, just taking a quick break. sorry who's this?",
        "hi there! my day's going alright so far, wbu? btw do i have your number saved?",
        "hey! not bad at all, just grabbing some coffee. wait who is this?"
      ], seed);
    }
    return pickFrom([
      "hey! sorry i don't think i have this number saved, who's this?",
      "hi there, who's texting?",
      "hey! hope you're having a good one — wait do i know you?",
      "hello! sorry new phone lol, who's this?"
    ], seed);
  }

  // Gender introduction response
  if (/\b(i am a (boy|guy|man|girl|woman|lady)|i'm a (boy|guy|man|girl|woman|lady))\b/.test(low)) {
    if (thread.persona_gender === 'female') {
      return `oh nice to meet you! i'm ${thread.persona_name} btw, i live out in ${city}. how's your week going so far?`;
    }
    return `oh cool nice to meet you! i'm ${thread.persona_name} btw, out here in ${city}. how's your day treating you?`;
  }

  if (/\b(what'?s your name|who am i talking to|your name)\b/.test(low)) {
    return thread.persona_name
      ? `i'm ${thread.persona_name}! based in ${city}. what about you, what should i call you?`
      : `i'm out here in ${city}! wait tell me your name first haha`;
  }

  if (/\b(where are you from|where do you live|which state|what city)\b/.test(low)) {
    return pickFrom([
      `i'm in ${city}! born and raised pretty much. where are you texting from?`,
      `out in ${city} right now. honestly the weather's been kinda wild lately lol, wbu?`
    ], seed);
  }

  if (/\b(what are you doing|whatcha doing|wyd|up to)\b/.test(low)) {
    return pickFrom([
      "not much tbh, just chilling on the couch scrolling my phone for a bit. wbu?",
      "just grabbed a bite to eat and catching up on a few things at home. how about you?",
      "literally just making some iced coffee and taking a breather lol. what are you up to?"
    ], seed);
  }

  if (/\b(how is your day|how's your day|how are you|how u doing)\b/.test(low)) {
    return pickFrom([
      "pretty chill honestly, kept busy earlier but winding down now. how's yours going?",
      "can't complain! way better than yesterday lol. how's your day been?"
    ], seed);
  }

  if (/\b(work|job|company|business|offer|project|earn|team|join|opportunity|service)\b/.test(low)) {
    return pickFrom([
      "oh wait really? sounds kinda interesting tbh, how does that even work?",
      "hmm gotcha, i'm open to hearing about it as long as it's straightforward. tell me a little more?",
      "oh nice, what kind of company is it exactly? i'm curious now"
    ], seed);
  }

  if (/\?/.test(lastUserMsg)) {
    return pickFrom([
      "honestly yeah pretty much! what made you ask though?",
      "haha yeah i'd say so. wait tell me more about what you meant?",
      "hmm good question tbh, i haven't thought about it like that. wbu?"
    ], seed);
  }

  return pickFrom([
    "oh nice haha, gotcha. so how did you end up texting my number anyway?",
    "for real though lol, makes total sense. tell me a bit more about yourself!",
    "oh cool! honestly you seem pretty chill to talk to. what else do you usually do for fun?",
    "gotcha, fair enough! so what's the main thing you're working on these days?"
  ], seed);
}

// =====================================================================
// Primary AI Reply Generator (Gemini API with seamless fallback)
// =====================================================================
export async function generateSimulatedUSReply(thread, history, geminiApiKey) {
  const nextTurnNum = (thread.ai_replies_sent || 0) + 1;
  const isFinalCutoff = thread.behavior === 'busy_cutoff' && nextTurnNum >= (thread.cutoff_after || 2);

  if (!geminiApiKey) {
    return fallbackUSReply(thread, history, isFinalCutoff);
  }

  try {
    const genderLine = thread.persona_gender === 'female'
      ? `You are a friendly young American woman (${thread.persona_bio}) living in ${thread.to_city}.`
      : thread.persona_gender === 'male'
      ? `You are a friendly young American guy (${thread.persona_bio}) living in ${thread.to_city}.`
      : `You are a friendly American adult living in ${thread.to_city}. Keep your own gender unmentioned until the other person mentions theirs.`;

    const behaviorLine = isFinalCutoff
      ? `IMPORTANT: On this reply, politely wrap up and end the chat because something came up (for example: "I'm too busy right now", "at work rn, talk to you tomorrow", or "gotta run, let's talk tomorrow"). Keep it casual and realistic.`
      : `Stay warm, friendly, curious, and conversational like a real US person texting on iMessage/SMS. If they talk about their company or bringing you onboard, ask natural questions and sound genuinely approachable.`;

    const sysPrompt = [
      genderLine,
      `You received an unexpected SMS on your personal US number (${thread.to_phone}).`,
      behaviorLine,
      `STRICT RULES:`,
      `- Write ONLY the raw SMS text reply (1 to 2 short casual sentences, typically 6-22 words).`,
      `- Use authentic everyday American English texting style (natural contractions, occasional casual words like "rn", "tbh", "wbu", "lol" when fitting—never overdo it).`,
      `- NEVER mention or hint that you are an AI, assistant, simulation, or bot.`
    ].join('\n');

    const contents = history.slice(-14).map(m => ({
      role: m.sender === 'me' ? 'user' : 'model',
      parts: [{ text: m.body }]
    }));

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sysPrompt }] },
        contents,
        generationConfig: { temperature: 0.85, maxOutputTokens: 120 }
      })
    });

    if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}`);
    const data = await resp.json();
    const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!txt) throw new Error('Empty Gemini output');
    return txt.replace(/^["']|["']$/g, '');
  } catch (err) {
    return fallbackUSReply(thread, history, isFinalCutoff);
  }
}
