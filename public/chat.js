const $ = (id) => document.getElementById(id);
const api = '/api/chat/' + location.pathname.split('/').pop();
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
let state = null, shown = '', sending = false, inCall = false;

async function req(path = '', body) {
  const r = await fetch(api + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const d = await r.json().catch(() => ({ error: body ? 'We are back in a minute. Your message was not sent.' : 'Opening your chat. This can take a minute.' })); if (!r.ok) throw Object.assign(new Error(d.error), { status: r.status }); return d;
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
  if (state.optedOut) log.append(el('div', 'note', OUT[state.lang]));
  log.scrollTop = log.scrollHeight;
}
/** One-tap replies for the open question. The server decides which ones make sense and reads a tap like typed text. */
function drawQuick() {
  const list = sending || !state.choices ? [] : state.choices, key = JSON.stringify([state.messages.length, list]); if ($('quick').dataset.key === key) return; $('quick').dataset.key = key;
  $('quick').replaceChildren(...list.map((x) => { const b = el('button', '', x.label); b.type = 'button'; b.lang = state.lang === 'hinglish' ? 'hi-Latn' : state.lang; b.onclick = () => { if (!sending) send(x.text); }; return b; })); $('quick').hidden = !list.length;
  $('log').scrollTop = $('log').scrollHeight;
}
function drawOrder() {
  const o = state.order, box = $('order'), key = JSON.stringify([o, state.booking, state.doorWord, state.lang]); if (box.dataset.key === key) return; box.dataset.key = key; box.hidden = false;
  const what = el('div'); what.append(el('b', '', o.item), el('small', '', `${o.awb} · ₹${o.amount}${' ' + CARD[state.lang][o.cod ? 'cod' : 'paid']}`)); box.replaceChildren(what);
  if (state.booking) { const w = el('div', 'when'); w.append(el('small', '', CARD[state.lang].coming), el('b', '', new Date(state.booking.date).toLocaleDateString({ hi: 'hi-IN', ta: 'ta-IN' }[state.lang] ?? 'en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) + ', ' + (CARD[state.lang][state.booking.slot] ?? state.booking.slot))); box.append(w); }
  // The word the courier must say first. It stays in view, because it is needed at the door and not in the chat.
  if (state.booking && state.doorWord) { const d = el('div', 'door'); d.append(el('small', '', CARD[state.lang].door), el('b', '', state.doorWord)); box.append(d); }
}
const CARD = {
  en: { cod: 'cash on delivery', paid: 'online', door: 'The courier says this first', coming: 'Coming', morning: 'morning', afternoon: 'afternoon', evening: 'evening' },
  hinglish: { cod: 'cash on delivery', paid: 'online', door: 'Courier pehle ye bolega', coming: 'Delivery', morning: 'subah', afternoon: 'dopahar', evening: 'shaam' },
  hi: { cod: 'कैश ऑन डिलीवरी', paid: 'ऑनलाइन', door: 'कूरियर पहले यह बोलेगा', coming: 'डिलीवरी', morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम' },
  ta: { cod: 'கேஷ் ஆன் டெலிவரி', paid: 'ஆன்லைன்', door: 'கூரியர் முதலில் இதைச் சொல்வார்', coming: 'டெலிவரி', morning: 'காலை', afternoon: 'மதியம்', evening: 'மாலை' },
};
const OUT = { en: 'You opted out. No more messages will be sent.', hinglish: 'Aapne messages band kar diye hain. Ab koi message nahi aayega.', hi: 'आपने मैसेज बंद कर दिए हैं। अब कोई मैसेज नहीं आएगा।', ta: 'நீங்கள் செய்திகளை நிறுத்திவிட்டீர்கள். இனி செய்திகள் வராது.' };
const ROLE = { en: ['Delivery assistant', 'Support team member', 'Voice call'], hinglish: ['Delivery assistant', 'Support team', 'Voice call'], hi: ['डिलीवरी सहायक', 'सपोर्ट टीम', 'वॉइस कॉल'], ta: ['டெலிவரி உதவியாளர்', 'உதவிக் குழு', 'குரல் அழைப்பு'] };
const UI = { en: ['Type a message', 'Send'], hinglish: ['Message likhiye', 'Bhejiye'], hi: ['मैसेज लिखिए', 'भेजिए'], ta: ['செய்தியை எழுதுங்கள்', 'அனுப்பு'] };
function words() { const [hint, go] = UI[state.lang]; if ($('t').placeholder === hint) return; $('t').placeholder = hint; $('t').setAttribute('aria-label', hint); $('f').querySelector('button').textContent = go; }
async function refresh() {
  if (sending) return;
  try {
    const next = await req(); if (sending) return; if (!state) { $('err').textContent = ''; $('f').hidden = false; } state = next;
    $('brand').textContent = state.brand + ' × Dellivery'; $('state').textContent = ROLE[state.lang][state.withDesk ? 1 : 0]; $('call').textContent = ROLE[state.lang][2]; $('call').hidden = state.optedOut; draw(); drawOrder(); drawQuick(); words();
    // Inside the 3D page, tell the street what the server now holds.
    if (parent !== window) parent.postMessage({ ndr: { status: state.status, outcome: state.outcome, booking: state.booking, doorWord: state.doorWord, disputed: state.disputed } }, location.origin);
    if (state.voice === 'ringing' && !$('ring').open) incoming();
    if (state.voice !== 'ringing' && !inCall && $('ring').open) $('ring').close();
  } catch (e) { if (!state) { $('err').textContent = e instanceof TypeError ? 'No connection. Trying again…' : e.message; $('f').hidden = true; if (e.status === 404) clearInterval(polling); } }
}
async function send(text, voice) {
  sending = true; $('err').textContent = ''; draw(text); drawQuick();
  try { return (await req('', { text, voice })).replies; }
  catch (e) { $('err').textContent = e instanceof TypeError ? 'No connection. Your message was not sent; please try again.' : e.message; if (!voice) $('t').value = text; return []; }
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
const polling = setInterval(() => { if (!document.hidden) refresh(); }, 2000);
refresh();
