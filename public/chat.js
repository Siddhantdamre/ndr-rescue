const $ = (id) => document.getElementById(id);
const api = '/api/chat/' + location.pathname.split('/').pop();
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
let state = null, shown = '', sending = false, inCall = false, lost = null;

async function req(path = '', body) {
  const r = await fetch(api + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const d = await r.json().catch(() => ({ error: body ? 'We are back in a minute. Your message was not sent.' : 'Opening your chat. This can take a minute.' })); if (!r.ok) throw Object.assign(new Error(d.error), { status: r.status }); return d;
}
/** Framed by our own street, and not by a shop: only then is the page around us told how the delivery stands. */
const HOME = parent !== window && (() => { try { return parent.location.origin === location.origin; } catch { return false; } })();
let seen = 0; // messages already on screen
const LOCALE = { en: 'en-IN', hinglish: 'en-IN', hi: 'hi-IN', ta: 'ta-IN' }, FACT = /^(\p{Extended_Pictographic}\ufe0f?)\s*(.+)$/u;
/** The same words WhatsApp would show, laid out: lines that start with a picture become rows of facts, and links can be tapped. */
function body(m) {
  if (m.from === 'customer') return [m.text];
  const out = []; let facts = null;
  const words = (t) => t.split(/(https:\/\/\S+)/).filter(Boolean).map((x) => { if (!/^https:/.test(x)) return x; const a = el('a', '', x); a.href = x; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; });
  for (const line of m.text.split('\n')) {
    const f = FACT.exec(line);
    if (f) { if (!facts) out.push(facts = el('div', 'facts')); const row = el('div'), t = el('p'); t.append(...words(f[2])); row.append(el('span', '', f[1]), t); facts.append(row); }
    else if (line.trim()) { facts = null; const p = el('p'); p.append(...words(line)); out.push(p); }
  }
  return out;
}
function draw(extra) {
  const before = state.messages.length > seen && seen ? state.messages.at(-1) : null; if (before && before.from !== 'customer') { extras?.arrived(before); if (parent !== window) parent.postMessage({ deliveryChat: 'new' }, '*'); } // a shop's page learns that something arrived, not what
  const key = JSON.stringify([state.messages.length, state.optedOut, extra]); if (key === shown) return; shown = key;
  const log = $('log'); log.replaceChildren();
  let day = '';
  for (const m of state.messages) {
    const on = new Date(m.at).toDateString(); if (on !== day) { day = on; log.append(el('div', 'day', new Date(m.at).toLocaleDateString(LOCALE[state.lang], { weekday: 'long', day: 'numeric', month: 'long' }))); }
    const b = el('div', 'm' + (m.from === 'customer' ? ' me' : ''));
    if (m.from === 'human') b.append(el('div', 'who', 'Support team'));
    b.append(...body(m), el('time', '', ({ voice: 'voice · ', sms: 'SMS · ', call: 'phone · ' }[m.via] ?? '') + new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))); log.append(b);
  }
  if (log.lastElementChild && state.messages.length > seen && seen) log.lastElementChild.classList.add('new'); seen = state.messages.length;
  if (extra) { const t = el('div', 'm typing'); t.setAttribute('aria-label', 'typing'); t.append(el('i'), el('i'), el('i')); log.append(el('div', 'm me new', extra), t); }
  if (state.optedOut) log.append(el('div', 'note', OUT[state.lang]));
  settle();
}
/** Newest message in view. One longer than the window is shown from its first line, not its last. */
function settle() {
  const log = $('log'), last = log.lastElementChild; log.scrollTop = log.scrollHeight;
  if (['resolved', 'closed'].includes(state.status)) return; // the ticket shows the booking; the open question is at the end
  if (last?.matches('.m:not(.me):not(.typing)') && last.offsetHeight > log.clientHeight) log.scrollTop = last.offsetTop - log.offsetTop - 8;
}
/** What this chat is for, in four steps, and how far it has come. */
const STEPS = { en: ['Missed', 'Fix it here', 'Booked', 'Ready'], hinglish: ['Chhooti', 'Theek karein', 'Booked', 'Taiyaar'], hi: ['छूटी', 'ठीक कीजिए', 'तय हुई', 'तैयार'], ta: ['தவறியது', 'சரிசெய்க', 'உறுதி', 'தயார்'] };
const PRACTICE = { en: 'Practice delivery. Try anything: no real parcel, no real money.', hinglish: 'Practice delivery. Kuch bhi try kijiye: na asli parcel, na asli paise.', hi: 'अभ्यास डिलीवरी। कुछ भी आज़माइए: न असली पार्सल, न असली पैसे।', ta: 'பயிற்சி டெலிவரி. எதையும் முயற்சிக்கலாம்: உண்மையான பார்சலும் பணமும் இல்லை.' };
function drawSteps() {
  const box = $('steps'), at = !state.booking ? 1 : state.check?.answer === 'ready' ? 4 : 3, off = state.optedOut || (state.status === 'closed' && !state.booking), key = [state.lang, at, off].join(); if (box.dataset.key !== key) { box.dataset.key = key; box.hidden = off; box.replaceChildren(...STEPS[state.lang].map((x, i) => { const s = el('li', i < at ? 'done' : i === at ? 'now' : '', x); if (i === at) s.setAttribute('aria-current', 'step'); return s; })); }
  $('practice').hidden = !state.practice; $('practice').textContent = PRACTICE[state.lang];
}
/** One-tap replies for the open question. The server decides which ones make sense and reads a tap like typed text. */
function drawQuick() {
  const list = sending || !state.choices ? [] : state.choices, key = JSON.stringify([state.messages.length, list]); if ($('quick').dataset.key === key) return; $('quick').dataset.key = key;
  $('quick').replaceChildren(...list.map((x, i) => { const b = el('button', i === 0 && state.status === 'confirming' ? 'yes' : '', x.label); b.type = 'button'; b.lang = state.lang === 'hinglish' ? 'hi-Latn' : state.lang; b.onclick = () => { if (!sending) send(x.text); }; return b; })); $('quick').hidden = !list.length;
  settle();
}
function drawOrder() {
  const o = state.order, box = $('order'), key = JSON.stringify([o, state.booking, state.skip, state.checkAt, state.doorWord, state.change, state.notes, state.lang, state.weather, winKind()]); if (box.dataset.key === key) return; box.dataset.key = key; box.hidden = false;
  const w = CARD[state.lang], what = el('div', 'what'), left = el('div'), sum = el('div', 'sum'), line = (cls, k, v) => { const d = el('div', cls); d.append(el('small', '', k), el('b', '', v)); return d; };
  left.append(el('b', '', o.item), el('small', '', o.awb)); sum.append(el('b', '', '₹' + o.amount), el('small', '', w[o.cod ? 'cod' : 'paid'])); what.append(left, sum); box.replaceChildren(what);
  const sky = state.weather ? el('div', 'sky', state.weather) : null; if (sky) sky.setAttribute('role', 'status'); // also before they confirm, while choosing again is still easy
  const kind = winKind(), win = kind && el('p', 'win ' + kind, WIN[state.lang][kind]);
  if (!state.booking) { if (win) box.append(win); if (sky) box.append(sky); return; }
  // The ticket: everything somebody needs at the door, kept in view while the chat scrolls.
  const d = new Date(state.booking.date), part = (x) => d.toLocaleDateString(LOCALE[state.lang], { ...x, timeZone: 'UTC' }), t = el('div', 'ticket'), cal = el('div', 'cal'), lines = el('div', 'lines');
  cal.append(el('small', '', part({ weekday: 'short' })), el('b', '', String(d.getUTCDate())), el('small', '', part({ month: 'short' }))); lines.append(line('', w.coming, w[state.booking.slot] ?? state.booking.slot));
  if (state.doorWord) lines.append(line('word', w.door, state.doorWord));
  if (state.change) lines.append(line('', w.pay, `₹${state.change.pay} → ₹${state.change.back}`));
  t.append(cal, lines); box.append(t); if (win) box.append(win); const card = el('button', 'athome', HOME_CARD[state.lang]); card.type = 'button'; card.onclick = () => extras?.go('home_card'); const next = el('div', 'next'); next.append(card); box.append(next);
  // The question before the visit comes by the clock. In a demo nobody can wait for it, so there it can be asked now.
  if (state.checkAt) next.append(el('small', '', CHECK[state.lang][0].replace('{when}', new Date(state.checkAt).toLocaleString(LOCALE[state.lang], { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }))));
  if (state.skip) { const skip = el('button', 'skip', CHECK[state.lang][1]); skip.type = 'button'; skip.onclick = async () => { skip.disabled = true; try { await req('/check', {}); } catch (e) { $('err').textContent = e instanceof TypeError ? 'No connection. Please try again.' : e.message; } skip.disabled = false; await refresh(); }; next.append(skip); } if (sky) box.append(sky); if (state.notes) box.append(el('div', 'wishes', state.notes.split('\n').map((x) => x.replace('📝 ', '')).join(' · ')));
}
const CARD = {
  en: { cod: 'cash on delivery', paid: 'online', pay: 'You give, you get back', door: 'The courier says first', coming: 'Coming', morning: 'morning', afternoon: 'afternoon', evening: 'evening' },
  hinglish: { cod: 'cash on delivery', paid: 'online', pay: 'Aap denge, wapas milega', door: 'Courier pehle bolega', coming: 'Delivery', morning: 'subah', afternoon: 'dopahar', evening: 'shaam' },
  hi: { cod: 'कैश ऑन डिलीवरी', paid: 'ऑनलाइन', pay: 'आप देंगे, वापस मिलेगा', door: 'कूरियर पहले बोलेगा', coming: 'डिलीवरी', morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम' },
  ta: { cod: 'கேஷ் ஆன் டெலிவரி', paid: 'ஆன்லைன்', pay: 'நீங்கள் தருவது, மீதி', door: 'கூரியர் முதலில் சொல்வார்', coming: 'டெலிவரி', morning: 'காலை', afternoon: 'மதியம்', evening: 'மாலை' },
};
const CHECK = { en: ['🔔 We will ask if you are ready: {when}', '⏩ Demo: ask me now'], hinglish: ['🔔 Hum poochhenge ki aap ready hain ya nahi: {when}', '⏩ Demo: abhi poochhiye'], hi: ['🔔 हम पूछेंगे कि आप तैयार हैं या नहीं: {when}', '⏩ डेमो: अभी पूछिए'], ta: ['🔔 நீங்கள் தயாரா என்று கேட்போம்: {when}', '⏩ டெமோ: இப்போதே கேளுங்கள்'] };
/** What an answer wins and what silence may cost, said once and only when true. Never money, never a countdown, and no joke for somebody with a complaint. */
function winKind() {
  if (state.optedOut || state.withDesk || ['needs_human', 'syncing', 'closed'].includes(state.status)) return '';
  if (!state.booking) return state.messages.some((m) => m.from === 'customer') ? '' : 'ask';
  return state.status !== 'resolved' || state.disputed ? '' : state.check?.answer === 'ready' ? 'ready' : 'saved';
}
const WIN = {
  en: { ask: 'One reply keeps your parcel. With no reply, it may go back to the shop.', saved: '🎉 Parcel saved! It can unpack its bags: it is not going back.', ready: '🌟 Booked, checked, ready. The courier will love you.' },
  hinglish: { ask: 'Ek reply se parcel aapka rahega. Reply na mile to woh shop ko wapas ja sakta hai.', saved: '🎉 Parcel bach gaya! Ab woh wapas nahi ja raha.', ready: '🌟 Booked, checked, ready. Courier khush ho jayega!' },
  hi: { ask: 'एक जवाब से पार्सल आपका रहेगा। जवाब न मिलने पर वह दुकान को वापस जा सकता है।', saved: '🎉 पार्सल बच गया! अब वह वापस नहीं जा रहा।', ready: '🌟 समय तय, सब तैयार। कूरियर खुश हो जाएगा!' },
  ta: { ask: 'ஒரு பதில் போதும், பார்சல் உங்களுக்கே. பதில் இல்லையென்றால் அது கடைக்குத் திரும்பலாம்.', saved: '🎉 பார்சல் காப்பாற்றப்பட்டது! அது திரும்பிப் போகாது.', ready: '🌟 நேரம் உறுதி, எல்லாம் தயார். கூரியர் மகிழ்வார்!' },
};
const HOME_CARD = { en: '🏠 Someone else at home? Send them a card', hinglish: '🏠 Ghar par koi aur hoga? Unhe card bhejiye', hi: '🏠 घर पर कोई और होगा? उन्हें कार्ड भेजिए', ta: '🏠 வீட்டில் வேறு யாராவது இருப்பார்களா? அட்டை அனுப்புங்கள்' };
const OUT = { en: 'You opted out. No more messages will be sent.', hinglish: 'Aapne messages band kar diye hain. Ab koi message nahi aayega.', hi: 'आपने मैसेज बंद कर दिए हैं। अब कोई मैसेज नहीं आएगा।', ta: 'நீங்கள் செய்திகளை நிறுத்திவிட்டீர்கள். இனி செய்திகள் வராது.' };
const ROLE = { en: ['Delivery assistant', 'Support team member', 'Voice call'], hinglish: ['Delivery assistant', 'Support team', 'Voice call'], hi: ['डिलीवरी सहायक', 'सपोर्ट टीम', 'वॉइस कॉल'], ta: ['டெலிவரி உதவியாளர்', 'உதவிக் குழு', 'குரல் அழைப்பு'] };
const UI = { en: ['Type a message', 'Send'], hinglish: ['Message likhiye', 'Bhejiye'], hi: ['मैसेज लिखिए', 'भेजिए'], ta: ['செய்தியை எழுதுங்கள்', 'அனுப்பு'] };
function words() { const [hint, go] = UI[state.lang]; if ($('t').placeholder === hint) return; $('t').placeholder = hint; $('t').setAttribute('aria-label', hint); $('f').querySelector('.primary').textContent = go; }
async function refresh() {
  if (sending) return;
  try {
    const next = await req(); if (sending) return; settleLost(next); if (!state) { $('err').textContent = ''; $('f').hidden = false; } state = next;
    $('brand').textContent = state.brand + ' × Dellivery'; $('state').textContent = ROLE[state.lang][state.withDesk ? 1 : 0]; $('call').textContent = ROLE[state.lang][2]; $('call').hidden = $('more').hidden = state.optedOut; draw(); drawSteps(); drawOrder(); drawQuick(); words();
    // Inside the 3D page, tell the street what the server now holds.
    if (HOME) parent.postMessage({ ndr: { status: state.status, outcome: state.outcome, booking: state.booking, doorWord: state.doorWord, disputed: state.disputed } }, location.origin);
    if (state.voice === 'ringing' && !$('ring').open) incoming();
    if (state.voice !== 'ringing' && !inCall && $('ring').open) $('ring').close();
  } catch (e) { if (!state) { $('err').textContent = e instanceof TypeError ? 'No connection. Trying again…' : e.message; $('f').hidden = true; if ([404, 410].includes(e.status)) clearInterval(polling), line.close(); } }
}
/** The line can drop after our message arrived and before the answer did. Then it was sent after all, and must not be offered for sending again. */
function settleLost(next) {
  if (!lost || !next.messages.slice(lost.from).some((m) => m.from === 'customer' && m.text.trim() === lost.text)) return;
  if ($('t').value.trim() === lost.text) $('t').value = ''; $('err').textContent = ''; lost = null;
}
async function send(text, voice) {
  sending = true; lost = null; const from = state.messages.length; $('err').textContent = ''; draw(text); drawQuick();
  try { return (await req('', { text, voice })).replies; }
  catch (e) { $('err').textContent = e instanceof TypeError ? 'No connection. Your message was not sent; please try again.' : e.message; if (!voice) $('t').value = text; lost = { text: text.trim(), from }; return []; }
  finally { sending = false; shown = ''; await refresh(); }
}
$('f').addEventListener('submit', (e) => { e.preventDefault(); const t = $('t').value.trim(); if (!t || sending) return; $('t').value = ''; send(t); });
$('t').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('f').requestSubmit(); } });

// Everything a customer can tell the courier or ask. A tap sends the same words they could have typed.
const SHEET = {
  en: { title: 'What would you like to do?', tell: 'Tell the courier', ask: 'Ask a question', find: 'Search', door: '📌 Show my door on the map', none: 'Nothing matches. You can also type it in the chat.', here: 'My door is at' },
  hinglish: { title: 'Aap kya karna chahte hain?', tell: 'Courier ko bataiye', ask: 'Sawaal poochiye', find: 'Dhoondhiye', door: '📌 Map par mera darwaza', none: 'Kuch nahi mila. Aap chat mein bhi likh sakte hain.', here: 'Mera darwaza yahan hai:' },
  hi: { title: 'आप क्या करना चाहते हैं?', tell: 'कूरियर को बताइए', ask: 'सवाल पूछिए', find: 'खोजिए', door: '📌 मैप पर मेरा दरवाज़ा', none: 'कुछ नहीं मिला। आप चैट में भी लिख सकते हैं।', here: 'मेरा दरवाज़ा यहाँ है:' },
  ta: { title: 'என்ன செய்ய வேண்டும்?', tell: 'கூரியரிடம் சொல்ல', ask: 'கேள்வி கேட்க', find: 'தேடுங்கள்', door: '📌 வரைபடத்தில் என் கதவு', none: 'எதுவும் கிடைக்கவில்லை. சாட்டிலும் எழுதலாம்.', here: 'என் கதவு இங்கே:' },
};
const ALL = { en: 'Show everything', hinglish: 'Sab dikhaiye', hi: 'सब दिखाइए', ta: 'அனைத்தையும் காட்டு' }; let whole = false; // the few things most people need come first
const lists = {}; let tab = 'tell', extras = null; // chat-tools.js puts a third list here: what the phone itself can do
async function openSheet() {
  if (!state || state.optedOut) return; const l = state.lang, w = SHEET[l]; whole = false; $('sheetTitle').textContent = w.title; $('find').placeholder = w.find; $('find').setAttribute('aria-label', w.find); $('find').value = '';
  $('tabs').replaceChildren(...['tell', 'ask', ...(extras ? ['tools'] : [])].map((k) => { const b = el('button', '', k === 'tools' ? extras.title(l) : w[k]); b.type = 'button'; b.setAttribute('aria-pressed', String(k === tab)); b.onclick = () => { tab = k; whole = false; for (const x of $('tabs').children) x.setAttribute('aria-pressed', String(x === b)); fill(); }; return b; }));
  $('list').replaceChildren(el('p', '', '…')); if (!$('sheet').open) $('sheet').showModal();
  try { lists[l] ??= await fetch('/api/words?lang=' + l).then((r) => { if (!r.ok) throw new Error(); return r.json(); }); fill(); } catch { $('list').replaceChildren(el('p', '', w.none)); }
}
function fill() {
  const l = state.lang, w = SHEET[l], q = $('find').value.trim().toLowerCase(), out = [];
  if (tab === 'tools') out.push(...extras.items(l, q, whole));
  if (tab === 'tell' && state.near && !q) { const b = el('button', 'door', w.door); b.type = 'button'; b.onclick = openMap; out.push(b); }
  const groups = !q && !whole && lists[l]?.first[tab] ? [{ name: '', items: lists[l].first[tab] }] : lists[l]?.[tab] ?? [];
  for (const g of groups) { const hits = g.items.filter((x) => !q || (x + ' ' + g.name).toLowerCase().includes(q)); if (!hits.length) continue; out.push(...(g.name ? [el('h3', '', g.name)] : []), ...hits.map((x) => { const b = el('button', '', x); b.type = 'button'; b.onclick = () => { if (sending) return; $('sheet').close(); send(x); }; return b; })); }
  if (!q && !whole && out.length) { const b = el('button', 'more', ALL[l]); b.type = 'button'; b.onclick = () => { whole = true; fill(); }; out.push(b); }
  $('list').replaceChildren(...(out.length ? out : [el('p', '', w.none)])); $('list').scrollTop = 0;
}
$('more').onclick = openSheet; $('shut').onclick = () => $('sheet').close(); $('find').oninput = fill;
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) $('sheet').close(); });
/** The map opens on the area of the pincode. The address itself is never sent to a map service; only the spot they choose comes back. */
function openMap() { const n = state.near, f = el('iframe'); f.title = SHEET[state.lang].door.slice(3); f.allow = 'geolocation'; f.src = `/earth?pick&lang=${state.lang}#${n.lat},${n.lon},${n.zoom}`; $('sheet').close(); $('map').append(f); $('map').showModal(); }
const shutMap = () => { $('map').querySelector('iframe')?.remove(); if ($('map').open) $('map').close(); };
$('mapShut').onclick = shutMap; $('map').addEventListener('close', shutMap);
addEventListener('message', (e) => { const d = e.origin === location.origin && e.source === $('map').querySelector('iframe')?.contentWindow && e.data?.door; if (!d || !Number.isFinite(d.lat) || !Number.isFinite(d.lon)) return; shutMap(); send(`${SHEET[state.lang].here} ${d.lat.toFixed(6)}, ${d.lon.toFixed(6)}`); });

// Voice call in the page: the browser speaks and listens, the same agent decides.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const locale = () => ({ en: 'en-IN', hinglish: 'hi-IN', hi: 'hi-IN', ta: 'ta-IN' })[state.lang];
const spoken = (t) => t.replace(/https?:\S+/g, '').replace(/[^\p{L}\p{M}\p{N}\p{P}\s₹]/gu, '');
const speak = (t) => new Promise((ok) => { if (!window.speechSynthesis) return ok(); const u = new SpeechSynthesisUtterance(spoken(t)); u.lang = locale(); const v = speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-') === u.lang); if (v) u.voice = v; const limit = setTimeout(ok, 30000); u.onend = u.onerror = () => { clearTimeout(limit); ok(); }; speechSynthesis.cancel(); speechSynthesis.speak(u); });
const listen = () => new Promise((ok, no) => { const r = new Recognition(); r.lang = locale(); r.onresult = (e) => ok(e.results[0][0].transcript); r.onerror = (e) => (e.error === 'no-speech' ? ok('') : no(new Error(e.error === 'not-allowed' ? 'Please allow the microphone to talk.' : 'Voice is not available right now.'))); r.onend = () => ok(''); r.start(); });
const RING = {
  en: ['Incoming call', 'delivery assistant is calling about your order.', 'Answer', 'Decline', 'Hang up', 'On call', 'Listening…', 'Close'],
  hinglish: ['Call aa rahi hai', 'delivery assistant aapke order ke baare mein call kar raha hai.', 'Uthaiye', 'Kaatiye', 'Call band kijiye', 'Call chalu hai', 'Sun rahe hain…', 'Band kijiye'],
  hi: ['कॉल आ रही है', 'डिलीवरी सहायक आपके ऑर्डर के बारे में कॉल कर रहा है।', 'उठाइए', 'काटिए', 'कॉल बंद कीजिए', 'कॉल चालू है', 'सुन रहे हैं…', 'बंद कीजिए'],
  ta: ['அழைப்பு வருகிறது', 'டெலிவரி உதவியாளர் உங்கள் ஆர்டர் பற்றி அழைக்கிறார்.', 'எடுக்கவும்', 'நிராகரி', 'அழைப்பை முடி', 'அழைப்பில்', 'கேட்கிறோம்…', 'மூடு'],
};
function incoming() { const w = RING[state.lang]; $('ringTitle').textContent = w[0]; $('ringText').textContent = state.brand + ' ' + w[1]; $('answer').hidden = false; $('answer').textContent = w[2]; $('hang').textContent = w[3]; $('ring').showModal(); }
async function talk() {
  inCall = true; $('answer').hidden = true; $('hang').textContent = RING[state.lang][4]; $('ringTitle').textContent = RING[state.lang][5];
  try {
    if (!Recognition) throw new Error('This browser cannot listen. Please use Chrome, or reply in the chat.');
    let line = [...state.messages].reverse().find((m) => m.from !== 'customer')?.text ?? '', silent = 0;
    while (inCall && line) {
      $('ringText').textContent = line; await speak(line); if (!inCall || state.optedOut) break;
      $('ringText').textContent = RING[state.lang][6]; const heard = await listen(); if (!inCall) break;
      if (!heard) { if (++silent > 1) break; continue; }
      silent = 0; $('ringText').textContent = '“' + heard + '”';
      line = (await send(heard, true)).map((m) => m.text).join('\n');
    }
    hang();
  } catch (e) { inCall = false; $('ringText').textContent = e.message; $('hang').textContent = RING[state.lang][7]; }
}
function hang() { const answered = inCall || state.voice !== 'ringing'; inCall = false; window.speechSynthesis?.cancel(); if ($('ring').open) $('ring').close(); if (!answered) { state.voice = 'missed'; req('/voice', { status: 'missed' }).catch(() => {}); } }
$('answer').onclick = async () => { state.voice = 'answered'; inCall = true; await req('/voice', { status: 'answered' }).catch(() => {}); talk(); };
$('hang').onclick = hang; $('ring').addEventListener('cancel', (e) => { e.preventDefault(); hang(); });
$('call').onclick = () => { $('ring').showModal(); talk(); };
// Quick while somebody is here. A page left open for ten minutes asks once every half minute, to spare their battery and data.
let touched = Date.now(), ticks = 0; for (const x of ['pointerdown', 'keydown', 'focus']) addEventListener(x, () => { touched = Date.now(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { touched = Date.now(); refresh(); } });
// The server says when something is new. These questions are the safety net for when that line is down.
const line = live(api + '/stream', () => refresh());
const polling = setInterval(() => { const often = !line.on && (Date.now() - touched < 600_000 || inCall); ticks++; if (!document.hidden && (often || ticks % 15 === 0)) refresh(); }, 2000);
refresh();
