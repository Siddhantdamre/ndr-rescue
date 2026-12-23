const $ = (id) => document.getElementById(id);
const api = '/api/chat/' + location.pathname.split('/').pop();
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
let state = null, shown = '', sending = false, inCall = false;

async function req(path = '', body) {
  const r = await fetch(api + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
function draw(extra) {
  const key = JSON.stringify([state.messages.length, state.optedOut, extra]); if (key === shown) return; shown = key;
  const log = $('log'); log.replaceChildren();
  for (const m of state.messages) {
    const b = el('div', 'm' + (m.from === 'customer' ? ' me' : ''));
    if (m.from === 'human') b.append(el('div', 'who', 'Support team'));
    b.append(m.text, el('time', '', (m.via === 'voice' ? 'voice · ' : '') + new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))); log.append(b);
  }
  if (extra) { log.append(el('div', 'm me', extra), el('div', 'm typing', 'typing…')); }
  if (state.optedOut) log.append(el('div', 'note', 'You opted out. No more messages will be sent.'));
  log.scrollTop = log.scrollHeight;
}
async function refresh() {
  if (sending) return;
  try {
    const next = await req(); if (sending) return; state = next;
    $('brand').textContent = state.brand + ' × Dellivery'; $('state').textContent = state.withDesk ? 'Support team member' : 'Delivery assistant'; $('call').hidden = state.optedOut; draw();
    // Inside the 3D page, tell the street what the server now holds.
    if (parent !== window) parent.postMessage({ ndr: { status: state.status, outcome: state.outcome, booking: state.booking, disputed: state.disputed } }, location.origin);
    if (state.voice === 'ringing' && !$('ring').open) incoming();
    if (state.voice !== 'ringing' && !inCall && $('ring').open) $('ring').close();
  } catch (e) { if (!state) { $('err').textContent = e.message; $('f').hidden = true; } }
}
async function send(text, voice) {
  sending = true; $('err').textContent = ''; draw(text);
  try { return (await req('', { text, voice })).replies; }
  catch (e) { $('err').textContent = e.message || 'Not sent. Please try again.'; if (!voice) $('t').value = text; return []; }
  finally { sending = false; shown = ''; await refresh(); }
}
$('f').addEventListener('submit', (e) => { e.preventDefault(); const t = $('t').value.trim(); if (!t || sending) return; $('t').value = ''; send(t); });
$('t').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('f').requestSubmit(); } });

// Voice call in the page: the browser speaks and listens, the same agent decides.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const locale = () => ({ en: 'en-IN', hinglish: 'hi-IN', hi: 'hi-IN', ta: 'ta-IN' })[state.lang];
const spoken = (t) => t.replace(/https?:\S+/g, '').replace(/[^\p{L}\p{M}\p{N}\p{P}\s₹]/gu, '');
const speak = (t) => new Promise((ok) => { if (!window.speechSynthesis) return ok(); const u = new SpeechSynthesisUtterance(spoken(t)); u.lang = locale(); const v = speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-') === u.lang); if (v) u.voice = v; const limit = setTimeout(ok, 30000); u.onend = u.onerror = () => { clearTimeout(limit); ok(); }; speechSynthesis.cancel(); speechSynthesis.speak(u); });
const listen = () => new Promise((ok, no) => { const r = new Recognition(); r.lang = locale(); r.onresult = (e) => ok(e.results[0][0].transcript); r.onerror = (e) => (e.error === 'no-speech' ? ok('') : no(new Error(e.error === 'not-allowed' ? 'Please allow the microphone to talk.' : 'Voice is not available right now.'))); r.onend = () => ok(''); r.start(); });
function incoming() { $('ringTitle').textContent = 'Incoming call'; $('ringText').textContent = state.brand + ' delivery assistant is calling about your order.'; $('answer').hidden = false; $('hang').textContent = 'Decline'; $('ring').showModal(); }
async function talk() {
  inCall = true; $('answer').hidden = true; $('hang').textContent = 'Hang up'; $('ringTitle').textContent = 'On call';
  try {
    if (!Recognition) throw new Error('This browser cannot listen. Please use Chrome, or reply in the chat.');
    let line = [...state.messages].reverse().find((m) => m.from !== 'customer')?.text ?? '', silent = 0;
    while (inCall && line) {
      $('ringText').textContent = line; await speak(line); if (!inCall || state.optedOut) break;
      $('ringText').textContent = 'Listening…'; const heard = await listen(); if (!inCall) break;
      if (!heard) { if (++silent > 1) break; continue; }
      silent = 0; $('ringText').textContent = '“' + heard + '”';
      line = (await send(heard, true)).map((m) => m.text).join('\n');
    }
    hang();
  } catch (e) { inCall = false; $('ringText').textContent = e.message; $('hang').textContent = 'Close'; }
}
function hang() { const answered = inCall || state.voice !== 'ringing'; inCall = false; window.speechSynthesis?.cancel(); if ($('ring').open) $('ring').close(); if (!answered) { state.voice = 'missed'; req('/voice', { status: 'missed' }).catch(() => {}); } }
$('answer').onclick = async () => { state.voice = 'answered'; inCall = true; await req('/voice', { status: 'answered' }).catch(() => {}); talk(); };
$('hang').onclick = hang; $('ring').addEventListener('cancel', (e) => { e.preventDefault(); hang(); });
$('call').onclick = () => { $('ring').showModal(); talk(); };
refresh(); setInterval(() => { if (!document.hidden) refresh(); }, 2000);
