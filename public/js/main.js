// Client side: connects to Socket.IO and keeps the page in sync with the server.
// All user text is inserted with textContent, never innerHTML.

const socket = io();
const $ = id => document.getElementById(id);

const state = { alerts: [], filter: 'ALL', severity: 'Medium', me: null };
const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];

// ---------- connection status ----------
socket.on('connect', () => {
  $('connStatus').textContent = '● Live';
  $('connStatus').className = 'conn online';
  // if the connection dropped and came back, rejoin with the same name
  if (state.me) socket.emit('user:join', state.me, () => {});
});
socket.on('disconnect', () => {
  $('connStatus').textContent = '● Reconnecting…';
  $('connStatus').className = 'conn offline';
});

// ---------- join ----------
$('joinForm').addEventListener('submit', e => {
  e.preventDefault();
  socket.emit('user:join', $('joinName').value, res => {
    if (!res.ok) { $('joinError').textContent = res.error; return; }
    state.me = res.name;
    $('me').textContent = res.name;
    $('joinOverlay').classList.add('hidden');
    $('title').focus();
  });
});

// ---------- severity picker ----------
$('sevPicker').addEventListener('click', e => {
  const btn = e.target.closest('.sev-btn');
  if (!btn) return;
  state.severity = btn.dataset.sev;
  document.querySelectorAll('.sev-btn').forEach(b => b.classList.toggle('active', b === btn));
});

// ---------- raise alert ----------
$('alertForm').addEventListener('submit', e => {
  e.preventDefault();
  const payload = { title: $('title').value, category: $('category').value, severity: state.severity };
  socket.emit('alert:new', payload, res => {
    const list = $('formErrors');
    list.replaceChildren();
    if (!res.ok) {
      res.errors.forEach(msg => { const li = document.createElement('li'); li.textContent = msg; list.appendChild(li); });
      return;
    }
    $('title').value = '';
    socket.emit('user:typing', false);
    toast('Alert broadcast to everyone online');
  });
});

// ---------- typing indicator ----------
let typingTimer;
$('title').addEventListener('input', () => {
  socket.emit('user:typing', true);
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => socket.emit('user:typing', false), 1500);
});
const typers = new Set();
socket.on('user:typing', ({ name, isTyping }) => {
  isTyping ? typers.add(name) : typers.delete(name);
  const names = [...typers];
  $('typing').textContent = names.length ? `${names.join(', ')} ${names.length > 1 ? 'are' : 'is'} writing an alert…` : '';
});

// ---------- board data from the server ----------
socket.on('alerts:init', ({ alerts, stats, threat }) => {
  state.alerts = alerts;
  renderFeed();
  renderStats(stats);
  renderThreat(threat);
});

socket.on('alert:created', alert => {
  state.alerts.unshift(alert);
  renderFeed(alert.id, 'new');
  if (alert.reporter !== state.me) toast(`${alert.severity} alert from ${alert.reporter}: ${alert.title}`, alert.severity);
});

socket.on('alert:updated', alert => {
  const i = state.alerts.findIndex(a => a.id === alert.id);
  if (i >= 0) state.alerts[i] = alert;
  renderFeed(alert.id, 'flash');
});

socket.on('stats:update', renderStats);
socket.on('threat:level', renderThreat);
socket.on('toast', msg => toast(msg));

socket.on('presence:update', names => {
  $('onlineCount').textContent = names.length;
  const list = $('onlineList');
  list.replaceChildren();
  names.forEach(n => {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'avatar';
    dot.textContent = n.charAt(0).toUpperCase();
    li.append(dot, document.createTextNode(n + (n === state.me ? ' (you)' : '')));
    list.appendChild(li);
  });
});

// ---------- filter tabs ----------
$('tabs').addEventListener('click', e => {
  const tab = e.target.closest('.tab');
  if (!tab) return;
  state.filter = tab.dataset.filter;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
  renderFeed();
});

// ---------- rendering ----------
function renderFeed(highlightId, effect) {
  const feed = $('feed');
  feed.replaceChildren();
  const shown = state.alerts.filter(a => state.filter === 'ALL' || a.status === state.filter);
  shown.forEach(a => feed.appendChild(alertCard(a, a.id === highlightId ? effect : null)));
  $('emptyFeed').style.display = shown.length ? 'none' : 'block';
}

function alertCard(a, effect) {
  const li = document.createElement('li');
  li.className = `alert-card sev-${a.severity.toLowerCase()} status-${a.status.toLowerCase()}` + (effect ? ` ${effect}` : '');

  const top = document.createElement('div');
  top.className = 'card-top';
  const sev = el('span', `badge sev ${a.severity.toLowerCase()}`, a.severity);
  const cat = el('span', 'badge cat', a.category);
  const status = el('span', `badge status ${a.status.toLowerCase()}`, a.status);
  const id = el('span', 'muted id', `#${a.id}`);
  top.append(sev, cat, status, id);

  const title = el('h3', 'card-title', a.title);

  const meta = el('p', 'card-meta', `Raised by ${a.reporter} · ${timeAgo(a.createdAt)}`);
  if (a.acknowledgedBy) meta.textContent += ` · acknowledged by ${a.acknowledgedBy}`;
  if (a.resolvedBy) meta.textContent += ` · resolved by ${a.resolvedBy}`;

  const actions = document.createElement('div');
  actions.className = 'card-actions';
  if (a.status === 'OPEN') actions.appendChild(actionBtn('Acknowledge', 'alert:ack', a.id, 'ghost'));
  if (a.status !== 'RESOLVED') actions.appendChild(actionBtn('Resolve', 'alert:resolve', a.id, 'success'));

  li.append(top, title, meta, actions);
  return li;
}

function actionBtn(label, event, id, style) {
  const b = el('button', `btn small ${style}`, label);
  b.addEventListener('click', () => socket.emit(event, id, res => { if (!res.ok) toast(res.error, 'High'); }));
  return b;
}

function renderStats(s) {
  $('statOpen').textContent = s.open - s.acknowledged;
  $('statAck').textContent = s.acknowledged;
  $('statResolved').textContent = s.resolved;
  const max = Math.max(1, ...Object.values(s.bySeverity));
  const bars = $('sevBars');
  bars.replaceChildren();
  SEVERITIES.forEach(sev => {
    const n = s.bySeverity[sev];
    const row = el('div', 'bar-row');
    const label = el('span', 'bar-label', sev);
    const track = el('div', 'bar-track');
    const fill = el('div', `bar-fill ${sev.toLowerCase()}`);
    fill.style.width = `${(n / max) * 100}%`;
    track.appendChild(fill);
    row.append(label, track, el('span', 'bar-num', String(n)));
    bars.appendChild(row);
  });
}

function renderThreat(t) {
  $('threat').className = `threat ${t.level.toLowerCase()}`;
  $('threatLevel').textContent = t.level;
  $('threatScore').textContent = `score ${t.score} · ${new Date(t.checkedAt).toLocaleTimeString()}`;
}

function toast(message, severity) {
  const t = el('div', `toast ${severity ? severity.toLowerCase() : ''}`, message);
  $('toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), 3500);
  setTimeout(() => t.remove(), 4000);
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function timeAgo(iso) {
  const s = Math.round((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return new Date(iso).toLocaleTimeString();
}

// refresh the "x min ago" labels every 30 s
setInterval(() => renderFeed(), 30000);
