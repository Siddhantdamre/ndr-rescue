// A short guided tour that follows one real parcel: street, customer, desk, map. Each step points at the thing it talks about,
// and moves on by itself when the person has done it. Nothing is blocked while it runs.
import { el, mine, panel, rows, toast } from './tools.js';

const KEY = 'ndr:tour', saved = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) ?? {}; } catch { return {}; } }, keep = (x) => { try { sessionStorage.setItem(KEY, JSON.stringify({ ...saved(), ...x })); } catch { /* private window: the tour still runs on this page */ } };
const $ = (id) => document.getElementById(id), seen = (e) => !!e && !e.closest('[hidden]') && e.getClientRects().length > 0;

/** Steps: { at, title, text, enter, act: [label, fn], until, next: [label, url] }. `offer` invites first-time visitors once. */
export function tour({ steps, button, offer }) {
  let i = -1, timer = 0, busy = false; const ring = el('div', 'tour-ring'), card = el('section', 'tour-card'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Guided tour'); ring.hidden = card.hidden = true; document.body.append(ring, card);
  const target = () => { const at = steps[i]?.at, e = typeof at === 'function' ? at() : at && document.querySelector(at); return seen(e) ? e : null; };
  /** On a computer that draws slowly a glide would lag behind, so there the ring and the card jump. */
  const pace = () => { const asked = performance.now(); requestAnimationFrame(() => { ring.style.transition = card.style.transition = performance.now() - asked > 250 ? 'none' : ''; }); };
  function place() {
    pace();
    const e = target(), w = innerWidth, h = innerHeight, c = card.getBoundingClientRect(), gap = 16; ring.hidden = !e; let x = (w - c.width) / 2, y = h - c.height - 24;
    if (e) {
      const r = e.getBoundingClientRect(), a = { l: Math.max(4, r.left - 6), t: Math.max(4, r.top - 6), r: Math.min(w - 4, r.right + 6), b: Math.min(h - 4, r.bottom + 6) }, mid = (lo, size, max) => Math.max(12, Math.min(max - size - 12, lo));
      Object.assign(ring.style, { left: a.l + 'px', top: a.t + 'px', width: Math.max(0, a.r - a.l) + 'px', height: Math.max(0, a.b - a.t) + 'px' });
      if (a.l - gap - c.width > 8) { x = a.l - gap - c.width; y = mid((a.t + a.b - c.height) / 2, c.height, h); } else if (a.r + gap + c.width < w - 8) { x = a.r + gap; y = mid((a.t + a.b - c.height) / 2, c.height, h); }
      else { x = mid((a.l + a.r - c.width) / 2, c.width, w); y = a.b + gap + c.height < h - 8 ? a.b + gap : a.t - gap - c.height > 8 ? a.t - gap - c.height : (a.t + a.b) / 2 > h / 2 ? 10 : h - c.height - 10; }
    }
    // A longer step makes the card taller at once, but it glides. Start the glide from where the whole card, buttons included, fits.
    if (c.width && (c.bottom > h - 8 || c.right > w - 8 || c.top < 8 || c.left < 8)) {
      const glide = card.style.transition, fit = (at, size, max) => Math.max(10, Math.min(at, max - size - 10)); card.style.transition = 'none';
      card.style.transform = `translate(${Math.round(fit(c.left, c.width, w))}px,${Math.round(fit(c.top, c.height, h))}px)`; void card.offsetWidth; card.style.transition = glide;
    }
    card.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }
  function stop() { clearInterval(timer); i = -1; ring.hidden = card.hidden = true; keep({ on: false }); button?.focus({ preventScroll: true }); }
  async function show(n) {
    if (n < 0) return; if (n >= steps.length) return stop(); i = n; const s = steps[n], alive = () => i === n; keep({ on: true }); clearInterval(timer);
    const b = (label, cls, fn) => { const x = el('button', cls, label); x.type = 'button'; x.onclick = fn; return x; }, doing = async (x, fn) => { if (busy) return; busy = true; x.disabled = true; try { await fn(); } catch (e) { toast(e?.message || 'That did not work. You can do it yourself, or press Skip.'); } busy = false; x.disabled = false; };
    const act = s.act && b(s.act[0], 'primary', () => doing(act, s.act[1])), on = s.next ? b(s.next[0], 'primary', () => { keep({ on: true }); location.href = s.next[1]; }) : b(n === steps.length - 1 ? 'Finish' : s.until ? 'Skip' : 'Next', s.act ? '' : 'primary', () => show(n + 1)), shut = b('×', 'shut', stop); shut.setAttribute('aria-label', 'End the tour');
    card.replaceChildren(el('div', 'tour-top', el('small', '', `Step ${n + 1} of ${steps.length}`), shut), el('h2', '', s.title), el('p', '', s.text), el('div', 'tour-go', n ? b('Back', '', () => show(n - 1)) : null, act || null, on)); card.hidden = false; place(); (act || on).focus({ preventScroll: true });
    try { await s.enter?.(); } catch (e) { console.warn('Tour step:', e.message); } if (!alive()) return; place();
    timer = setInterval(() => { if (!alive()) return; if (s.until?.()) return show(n + 1); place(); }, 250);
  }
  addEventListener('resize', () => { if (i >= 0) place(); }); addEventListener('keydown', (e) => { if (e.key === 'Escape' && i >= 0 && !document.querySelector('dialog[open]')) stop(); });
  if (button) button.onclick = () => { mine.set('toured', true); document.querySelector('.tour-offer')?.remove(); show(0); };
  if (saved().on && !matchMedia('print').matches) show(0);
  else if (offer && !mine.get('toured')) {
    const box = el('section', 'tour-offer', el('b', '', 'New here?'), el('span', '', offer)), yes = el('button', 'primary', 'Show me'), no = el('button', '', 'Not now'); yes.type = no.type = 'button'; yes.onclick = () => button.click(); no.onclick = () => { mine.set('toured', true); box.remove(); }; box.append(yes, no); document.body.append(box);
  }
  return (window.ndrTour = { show, stop, at: () => i, steps });
}

// ---------------------------------------------------------------- the street and the customer's chat
// Nothing is delivered on a Sunday, so on a Saturday the example answer asks for Monday.
const saturday = new Date(Date.now() + 5.5 * 3_600_000).getUTCDay() === 6;
const WORDS = { en: [saturday ? 'Monday evening' : 'tomorrow evening', 'yes'], hinglish: [saturday ? 'somvaar shaam' : 'kal shaam', 'haan'], hi: [saturday ? 'सोमवार शाम' : 'कल शाम', 'हाँ'], ta: [saturday ? 'திங்கட்கிழமை மாலை' : 'நாளை மாலை', 'ஆம்'] };
export function street(go) {
  let status = ''; addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.ndr && e.source === $('chat').contentWindow) status = e.data.ndr.status; });
  const frame = () => $('chat').contentWindow, open = () => typeof frame()?.send === 'function' && !!$('chat').contentDocument.querySelector('.m'), say = async (n) => { for (let t = 0; t < 80 && !open(); t++) await new Promise((r) => setTimeout(r, 250)); if (!open()) throw new Error('The chat is still opening. Try again in a moment.'); await frame().send((WORDS[$('language').value] ?? WORDS.en)[n]); }, live = () => !$('chat').hidden, awb = () => $('chat').contentDocument?.querySelector('#order .what small')?.textContent;
  return tour({ button: $('tour'), offer: 'Follow one parcel from failed to booked. It takes about two minutes.', steps: [
    { at: '#caption', title: 'One parcel, start to finish', text: 'When a cash-on-delivery parcel fails, it may go back to the seller. You will fail one, save it as the customer, and see it at the desk.', enter: () => { if (!live()) go('town'); } },
    { at: '#panel', title: 'Start with a failed delivery', text: 'The courier came and left with the parcel. Press “Rescue a failed delivery” to open the customer’s chat.', enter: () => { if (live()) return; status = ''; $('reason').value = 'CUSTOMER_NOT_REACHABLE'; go('door'); }, act: ['Do it for me', async () => { if (!live()) { $('start').requestSubmit(); for (let t = 0; t < 120 && !live() && !$('err').textContent; t++) await new Promise((r) => setTimeout(r, 250)); if ($('err').textContent) throw new Error($('err').textContent); } }], until: live },
    { at: '#panel', title: 'You are the customer now', text: 'The agent says what went wrong and asks one thing. Tap a time, or write in your own words in English, Hindi, Hinglish or Tamil.', act: ['Answer for me', () => say(0)], until: () => ['confirming', 'resolved'].includes(status) },
    { at: '#panel', title: 'It reads the plan back', text: 'Nothing is booked until a clear yes. “Yes, but is it free?” or “let me check” is not a yes.', act: ['Say yes', () => say(1)], until: () => status === 'resolved' },
    { at: '#panel', title: 'Booked, with a door word', text: 'The courier has the same word in the delivery note and must say it first. So the customer knows who is asking for the cash.', enter: () => { const a = awb(); if (a) keep({ awb: a }); } },
    { at: '#panel', title: 'Ready on the day', text: 'Hours before the visit the agent asks once: is someone at home, and is the cash ready? The demo can skip ahead to that question.', act: ['Skip ahead and say yes', async () => { const d = $('chat').contentDocument; d.querySelector('.skip')?.click(); for (let t = 0; t < 40 && d.querySelector('.skip'); t++) await new Promise((r) => setTimeout(r, 250)); await say(1); }], until: () => $('chat').contentDocument?.querySelectorAll('#steps .done').length === 4 },
    { at: '#panel', title: 'Anything else for the courier?', text: 'The + button beside the message box holds 130 wishes, 51 questions and “Show my door on the map”.' },
    { at: '#tools', title: 'Tools on every page', text: 'Search them with Ctrl + K. The ones you use most move to the top by themselves.' },
    { title: 'Now see it from the desk', text: 'The same parcel is already there. Sign in with the test login from the README.', next: ['Open the desk', '/ops'] },
  ] });
}

// ---------------------------------------------------------------- the desk. ops.js is a plain script, so its names can be used here.
export function deskTour() {
  const all = async (q) => { $('source').value = 'all'; view = ''; $('q').value = q; setTab('chats'); await refresh(); }, tidy = async () => { if ($('q').value) { $('q').value = ''; $('source').value = 'pilot'; view = 'urgent'; } };
  return tour({ button: $('tour'), steps: [
    { at: '#login', title: 'Sign in', text: 'Use the test login from the README. The tour goes on by itself.', until: () => !$('app').hidden },
    { at: '#detail', title: 'The same parcel, from the other side', text: 'The whole chat, what the customer chose, and every step with its time. A person can take over at any moment and the agent goes quiet.', enter: async () => { if (saved().awb) { await all(saved().awb); if (rowsNow[0]) return openRow(rowsNow[0]); } await tidy(); await refresh(); if (rowsNow[0]) await openRow(rowsNow[0]); } },
    { at: '#views', title: 'Who needs a person', text: '“Waiting” holds only customers the agent passed on. Someone with a stranger at the door comes first, then complaints, then whoever waited longest.', enter: async () => { await tidy(); home(); setTab('chats'); await refresh(); } },
    { at: '#metrics', title: 'Is it working?', text: 'Contacted, replied, rescued and the cost of each rescue. “Dispute the courier” counts customers who say the visit never happened.' },
    { at: () => document.querySelector('.learned-link'), title: 'It learns from choices', text: 'Which time to offer first, what returning customers like, and words it did not know. You can correct it or switch it off. It never books without a yes.', act: ['Show me', () => learned()] },
    { at: '[data-tab=map]', title: 'Where deliveries fail', text: 'The desk map counts failures by pincode, so a problem area stands out.', enter: () => { const d = $('tool-panel'); if (d?.open) d.close(); } },
    { title: 'Last stop: the door itself', text: 'A 3D map of anywhere on Earth, with a short code for one exact door.', next: ['Open the world map', '/earth'] },
  ] });
}

// ---------------------------------------------------------------- the world map
export function mapTour() {
  return tour({ button: $('tour'), steps: [
    { at: '#find', title: 'Find the exact door', text: 'Search for a city, street or landmark, or type coordinates.', act: ['Take me to one', () => { document.querySelector('#picks button').click(); window.ndrTour.show(1); }] },
    { at: '#card', title: 'One exact door', text: 'Tap a building to set the door. The code works in Google Maps, and the links open Google’s own pictures of the spot. The card says which heights are only estimated.' },
    { at: () => $('start'), title: 'The way there', text: 'Choose a start and press “Drive there” to see the roads and every turn.' },
    { title: 'That is the whole journey', text: 'Failed, understood, confirmed, booked, checked. Press Tour on any page to see its part again.', next: ['Back to the street', '/#town'] },
  ].map((s, n, l) => (n === l.length - 1 ? { ...s, next: undefined } : s)) });
}

// ---------------------------------------------------------------- what the app has learned
const REASON = { CUSTOMER_NOT_REACHABLE: 'Not reachable', ADDRESS_ISSUE: 'Address issue', COD_NOT_READY: 'Cash not ready', CUSTOMER_REFUSED: 'Refused', FUTURE_DELIVERY_REQUESTED: 'Asked for later' }, pct = (x) => Math.round(100 * x) + '%';
export async function learned() {
  const d = await api('ops/learning'), tell = async (what, phrase) => { await api('ops/learning', { what, phrase }); await learned(); }, b = (label, fn, cls = '') => { const x = el('button', cls, label); x.type = 'button'; x.onclick = () => fn().catch((e) => toast(e.message)); return x; };
  const parts = [el('p', '', d.on ? 'It learns from what customers choose. It never books, cancels or stops anything by itself: every plan is still read back and needs a yes.' : 'Learning is off. The agent works as it did on its first day.')];
  parts.push(el('h3', '', 'Times customers choose'), d.times.length ? rows([['Why it failed', 'Morning', 'Afternoon', 'Evening', 'Bookings'], ...d.times.map((t) => [REASON[t.reason] ?? t.reason, pct(t.share.morning), pct(t.share.afternoon), pct(t.share.evening), t.bookings])]) : el('p', '', 'Nothing yet. The first bookings teach it.'));
  if (d.shown) parts.push(el('p', '', `The time it offered first was the one they booked: ${d.taken} of ${d.shown} (${pct(d.taken / d.shown)}).`));
  parts.push(el('h3', '', 'Words it did not know'), ...(d.phrases.length ? d.phrases.map((p) => el('div', 'phrase', el('span', '', el('b', '', `“${p.phrase}”`), ` means ${p.means}. `, el('small', '', p.on ? (p.by === 'desk' ? 'In use, approved here' : `In use, ${p.customers} customers agreed`) : p.by === 'desk' ? 'Ignored' : `Not used yet, ${p.customers} said so`)), p.on ? b('Stop using', () => tell('ignore', p.phrase)) : b('Use it', () => tell('use', p.phrase)))) : [el('p', '', `None yet. When ${d.agree} different customers mean the same thing by a new word, it starts to understand it.`)]));
  if (d.feedback.length) parts.push(el('h3', '', 'What the desk said'), rows(d.feedback.map((f) => [new Date(f.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), `${f.good ? 'Going well' : 'Needs work'}${f.text ? ': ' + f.text : ''}`])));
  parts.push(el('div', 'learn-go', b(d.on ? 'Switch learning off' : 'Switch learning on', () => tell(d.on ? 'off' : 'on')), d.times.length ? b('Forget the times', () => tell('forget_times')) : null, b('Give feedback', async () => ask()))); panel('What it has learned', ...parts); return '';
}
/** The one question to the desk. The server allows it once in 30 days; "Not now" also counts. */
function ask() {
  const text = el('textarea', 'wide'); text.maxLength = 500; text.placeholder = 'What should change? (optional)'; text.setAttribute('aria-label', 'What should change?'); let sent = false; const send = (good) => async () => { sent = true; await api('ops/feedback', { good, text: text.value }).catch((e) => toast(e.message)); d.close(); if (good !== null) toast('Thank you. It is saved with what the agent has learned.'); }, b = (l, g, c) => { const x = el('button', c, l); x.type = 'button'; x.onclick = send(g); return x; };
  const d = panel('Is the agent helping you?', el('p', '', 'We ask this at most once a month.'), text, el('div', 'learn-go', b('Yes, going well', true, 'primary'), b('Needs work', false, ''), b('Not now', null, ''))); d.addEventListener('close', () => { if (!sent) send(null)(); }, { once: true });
}
export async function monthly() { const d = await api('ops/learning'); if (d.ask && !document.querySelector('dialog[open]') && window.ndrTour?.at() < 0) ask(); }
