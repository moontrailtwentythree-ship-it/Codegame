(() => {
'use strict';

const $ = s => document.querySelector(s);

let token = localStorage.getItem('pl_token') || '';
let currentUser = null;
let myNumbers = [];
let selectedFrom = '';
let threads = [];
let activeThreadId = '';
let lastMsgCount = 0;
let pollTimer = null;
let adminAccountsCache = [];
let adminNumbersCache = [];

async function api(path, method = 'GET', body = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') logout();
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatTypedUS(val) {
  const d = String(val || '').replace(/\D/g, '');
  const ten = d.startsWith('1') && d.length > 10 ? d.slice(1, 11) : d.slice(0, 10);
  if (ten.length === 10) return `+1 (${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6, 10)}`;
  return val;
}

// Subtle incoming SMS chime
function playIncomingTone() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(880, ac.currentTime);
    o.frequency.setValueAtTime(1175, ac.currentTime + 0.09);
    g.gain.setValueAtTime(0.06, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.28);
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + 0.3);
  } catch (_) {}
}

/* ==================== AUTH ==================== */
$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const errEl = $('#login-err'), btn = $('#login-btn');
  errEl.hidden = true;
  btn.disabled = true;
  btn.textContent = 'Authenticating...';
  try {
    const username = $('#login-id').value.trim();
    const password = $('#login-pass').value.trim();
    const data = await api('/login', 'POST', { username, password });
    token = data.token;
    localStorage.setItem('pl_token', token);
    await bootWorkspace();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign In to Workspace';
  }
});

function logout() {
  token = '';
  currentUser = null;
  myNumbers = [];
  selectedFrom = '';
  activeThreadId = '';
  localStorage.removeItem('pl_token');
  clearInterval(pollTimer);
  $('#app-view').hidden = true;
  $('#admin-modal').hidden = true;
  $('#login-view').hidden = false;
}
$('#logout-btn').addEventListener('click', logout);

/* ==================== BOOT WORKSPACE ==================== */
async function bootWorkspace() {
  const data = await api('/me');
  currentUser = data.user;
  myNumbers = data.numbers || [];

  $('#login-view').hidden = true;
  $('#app-view').hidden = false;
  $('#acct-badge').textContent = currentUser.username;
  $('#admin-open-btn').hidden = currentUser.role !== 'admin';

  if (myNumbers.length && !myNumbers.some(n => n.phone === selectedFrom)) {
    selectedFrom = myNumbers[0].phone;
  }
  renderLeftNumbers();
  if (selectedFrom) await loadThreads();
  else renderThreads();

  clearInterval(pollTimer);
  pollTimer = setInterval(backgroundSync, 3200);
}

/* ==================== PANEL 1: LEFT NUMBERS ==================== */
function renderLeftNumbers() {
  const count = myNumbers.length;
  $('#quota-label').textContent = `${count} / 10`;
  $('#quota-fill').style.width = `${Math.min(100, count * 10)}%`;

  const genBtn = $('#gen-num-btn');
  if (count >= 10) {
    genBtn.disabled = true;
    genBtn.innerHTML = '<span>10 / 10 Permanent Limit Reached</span>';
  } else {
    genBtn.disabled = false;
    genBtn.innerHTML = `<span>+ Generate US Number (${10 - count} left)</span>`;
  }

  const list = $('#numbers-list');
  const sel = $('#from-select');
  list.innerHTML = '';
  sel.innerHTML = '';

  if (!count) {
    list.innerHTML = `<div class="empty-mid">No US lines claimed yet.<br>Click <b>+ Generate US Number</b> above to provision your first line.</div>`;
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Generate a US line first';
    sel.appendChild(opt);
    $('#active-from-sub').textContent = 'Select or generate a US line';
    return;
  }

  myNumbers.forEach(n => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `num-item ${n.phone === selectedFrom ? 'active' : ''}`;
    btn.innerHTML = `
      <div>
        <span class="num-phone">${esc(n.phone)}</span>
        <span class="num-city">${esc(n.area_city)}</span>
      </div>
      <span class="num-lock">Active</span>
    `;
    btn.addEventListener('click', () => selectFromLine(n.phone));
    list.appendChild(btn);

    const opt = document.createElement('option');
    opt.value = n.phone;
    opt.textContent = `${n.phone} (${n.area_city.split(',')[0]})`;
    if (n.phone === selectedFrom) opt.selected = true;
    sel.appendChild(opt);
  });

  $('#active-from-sub').textContent = `Line: ${selectedFrom}`;
}

async function selectFromLine(phone) {
  if (selectedFrom === phone) return;
  selectedFrom = phone;
  activeThreadId = '';
  lastMsgCount = 0;
  $('#to-input').value = '';
  $('#to-city-badge').hidden = true;
  renderLeftNumbers();
  renderEmptyChat();
  await loadThreads();
}

$('#from-select').addEventListener('change', e => {
  if (e.target.value) selectFromLine(e.target.value);
});

$('#gen-num-btn').addEventListener('click', async () => {
  const btn = $('#gen-num-btn');
  btn.disabled = true;
  try {
    const data = await api('/numbers/generate', 'POST');
    myNumbers = data.numbers;
    selectedFrom = data.number.phone;
    activeThreadId = '';
    renderLeftNumbers();
    renderEmptyChat();
    await loadThreads();
  } catch (err) {
    alert(err.message);
    renderLeftNumbers();
  }
});

/* ==================== PANEL 2: MIDDLE THREADS ==================== */
async function loadThreads() {
  if (!selectedFrom) return;
  const data = await api(`/threads?from=${encodeURIComponent(selectedFrom)}`);
  threads = data.threads || [];
  renderThreads();
}

function renderThreads() {
  const wrap = $('#threads-list');
  const q = $('#thread-search').value.trim().toLowerCase();
  const filtered = q
    ? threads.filter(t => t.to_phone.toLowerCase().includes(q) || (t.last_message || '').toLowerCase().includes(q))
    : threads;

  if (!filtered.length) {
    wrap.innerHTML = `<div class="empty-mid">${selectedFrom ? 'No conversations on this line yet.<br>Enter a US <b>To</b> number on the right to start texting.' : 'Generate a US line on the left first.'}</div>`;
    return;
  }

  wrap.innerHTML = '';
  filtered.forEach(t => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `thread-item ${t.id === activeThreadId ? 'active' : ''}`;
    btn.innerHTML = `
      <div class="th-top">
        <span class="th-phone">${esc(t.to_phone)}</span>
        <span class="th-time">${esc(fmtTime(t.last_at))}</span>
      </div>
      <div class="th-city">${esc(t.to_city)}</div>
      <div class="th-bot">
        <span class="th-preview">${esc(t.last_message || 'No messages yet')}</span>
        ${t.unread > 0 ? `<span class="unread-pill">${t.unread}</span>` : ''}
      </div>
    `;
    btn.addEventListener('click', () => openThread(t.id, t.to_phone, t.to_city));
    wrap.appendChild(btn);
  });
}

$('#thread-search').addEventListener('input', renderThreads);

$('#new-msg-btn').addEventListener('click', () => {
  activeThreadId = '';
  lastMsgCount = 0;
  renderThreads();
  renderEmptyChat();
  const toEl = $('#to-input');
  toEl.value = '';
  $('#to-city-badge').hidden = true;
  toEl.focus();
});

/* ==================== PANEL 3: RIGHT CHAT ==================== */
function renderEmptyChat() {
  $('#typing-bar').hidden = true;
  $('#chat-stream').innerHTML = `
    <div class="empty-chat">
      <div class="empty-icon">💬</div>
      <h3>New Outbound US SMS</h3>
      <p>Enter any 10-digit US phone number in the <b>To</b> field above and send your message below.</p>
    </div>
  `;
}

async function openThread(threadId, toPhone, toCity) {
  activeThreadId = threadId;
  $('#to-input').value = toPhone;
  if (toCity) {
    $('#to-city-badge').textContent = toCity;
    $('#to-city-badge').hidden = false;
  }
  renderThreads();
  await loadActiveMessages(true);
}

async function loadActiveMessages(scrollBottom = false) {
  if (!activeThreadId) return;
  const data = await api(`/messages?threadId=${encodeURIComponent(activeThreadId)}`);
  const msgs = data.messages || [];
  $('#to-input').value = data.thread.to_phone;
  $('#to-city-badge').textContent = data.thread.to_city;
  $('#to-city-badge').hidden = false;
  $('#typing-bar').hidden = !data.typing;

  if (!scrollBottom && msgs.length > lastMsgCount) {
    const newest = msgs[msgs.length - 1];
    if (newest && newest.sender === 'them') playIncomingTone();
    scrollBottom = true;
  }
  lastMsgCount = msgs.length;
  renderMessages(msgs, scrollBottom);
}

function renderMessages(msgs, scrollBottom) {
  const box = $('#chat-stream');
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
  if (!msgs.length) {
    renderEmptyChat();
    return;
  }
  box.innerHTML = msgs.map(m => `
    <div class="msg-row ${m.sender === 'me' ? 'me' : 'them'}">
      <div class="bubble">${esc(m.body)}</div>
      <span class="msg-meta">${esc(fmtTime(m.at))}${m.sender === 'me' ? ' • Delivered' : ''}</span>
    </div>
  `).join('');

  if (scrollBottom || nearBottom) {
    box.scrollTop = box.scrollHeight;
  }
}

$('#to-input').addEventListener('blur', e => {
  e.target.value = formatTypedUS(e.target.value);
  const match = threads.find(t => t.to_phone === e.target.value);
  if (match && match.id !== activeThreadId) {
    openThread(match.id, match.to_phone, match.to_city);
  }
});

$('#send-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!selectedFrom) {
    alert('Generate or select a US From number in the left panel first.');
    return;
  }
  const toVal = formatTypedUS($('#to-input').value.trim());
  $('#to-input').value = toVal;
  const text = $('#msg-input').value.trim();
  if (!toVal) { $('#to-input').focus(); return; }
  if (!text) { $('#msg-input').focus(); return; }

  const btn = $('#send-btn');
  btn.disabled = true;
  try {
    $('#msg-input').value = '';
    const data = await api('/messages/send', 'POST', {
      fromPhone: selectedFrom,
      toPhone: toVal,
      body: text
    });
    activeThreadId = data.thread.id;
    $('#to-input').value = data.thread.to_phone;
    $('#to-city-badge').textContent = data.thread.to_city;
    $('#to-city-badge').hidden = false;
    lastMsgCount = data.messages.length;
    renderMessages(data.messages, true);
    $('#typing-bar').hidden = !data.typing;
    await loadThreads();
  } catch (err) {
    $('#msg-input').value = text;
    alert(err.message);
  } finally {
    btn.disabled = false;
    $('#msg-input').focus();
  }
});

async function backgroundSync() {
  if (!token || document.hidden) return;
  try {
    const prevUnread = threads.reduce((s, t) => s + (t.unread || 0), 0);
    if (selectedFrom) await loadThreads();
    const nextUnread = threads.reduce((s, t) => s + (t.unread || 0), 0);
    if (nextUnread > prevUnread) playIncomingTone();
    if (activeThreadId) await loadActiveMessages(false);
  } catch (_) {}
}

/* ==================== ADMIN CONSOLE ==================== */
$('#admin-open-btn').addEventListener('click', async () => {
  $('#admin-modal').hidden = false;
  $('#admin-save-msg').textContent = '';
  const data = await api('/admin/overview');
  adminAccountsCache = data.accounts || [];
  adminNumbersCache = data.numbers || [];
  $('#admin-timing').value = data.settings.timingMode || 'human';
  $('#admin-storage-badge').textContent = `Database: ${data.settings.storageMode === 'supabase' ? 'Supabase Cloud (Permanent)' : 'Local Persistent JSON'} • Gemini Key: ${data.settings.hasGeminiKey ? 'Connected' : 'Built-in US Engine'}`;
  renderAdminAccounts();
});

$('#admin-close-btn').addEventListener('click', () => { $('#admin-modal').hidden = true; });
$('#admin-acc-search').addEventListener('input', renderAdminAccounts);

function renderAdminAccounts() {
  const q = $('#admin-acc-search').value.trim().toLowerCase();
  const countMap = new Map();
  adminNumbersCache.forEach(n => countMap.set(n.username, (countMap.get(n.username) || 0) + 1));

  const list = adminAccountsCache.filter(a => !q || a.username.toLowerCase().includes(q)).slice(0, 150);
  $('#admin-acc-table').innerHTML = list.map(a => {
    const used = countMap.get(a.username) || 0;
    return `
      <div class="acc-row">
        <code>${esc(a.username)}</code>
        <span>Pass: <b>${esc(a.password)}</b></span>
        <span>Lines: ${used} / 10</span>
        <button class="ghost-btn" type="button" onclick="navigator.clipboard.writeText('${a.username} | ${a.password}')">Copy</button>
      </div>
    `;
  }).join('');
}

$('#admin-save-btn').addEventListener('click', async () => {
  const timingMode = $('#admin-timing').value;
  const geminiVal = $('#admin-gemini').value.trim();
  const payload = { timingMode };
  if (geminiVal) payload.geminiApiKey = geminiVal;
  const data = await api('/admin/settings', 'POST', payload);
  $('#admin-gemini').value = '';
  $('#admin-save-msg').textContent = `Saved! Mode: ${data.settings.timingMode.toUpperCase()}`;
});

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

if (token) {
  bootWorkspace().catch(() => logout());
}
})();
