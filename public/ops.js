const $ = (id) => document.getElementById(id);
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k !== null && k !== undefined)); return e; };
const btn = (label, fn, cls) => { const b = el('button', cls, label); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { fail(e); } b.disabled = false; }; return b; };
const fail = (e) => { $('err').textContent = e?.message ?? ''; };
const NAMES = {
  status: { needs_human: 'Needs a person', human: 'With desk', waiting: 'Waiting for customer', active: 'In conversation', confirming: 'Confirming', awaiting_slot: 'Slot missing', syncing: 'Saving to TMS', resolved: 'Resolved', closed: 'Closed', opted_out: 'Opted out' },
  reason: { CUSTOMER_NOT_REACHABLE: 'Not reachable', ADDRESS_ISSUE: 'Address issue', FUTURE_DELIVERY_REQUESTED: 'Later date', CUSTOMER_REFUSED: 'Refused', COD_NOT_READY: 'Cash not ready' },
  lang: { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', ta: 'Tamil' },
  outcome: { reattempt: 'Re-attempt booked', address_update: 'Address fixed', prepaid: 'Switched to prepaid', rto: 'Return confirmed', opt_out: 'Opted out', close_politely: 'Closed politely', no_reply: 'No reply' },
  account: { disputes: 'Disputes the courier', agrees: 'Agrees with the courier', unclear: 'Says both' },
  claim: { no_visit: 'nobody came', no_call: 'nobody called', was_home: 'was at home', not_refused: 'did not refuse', had_cash: 'had the cash', not_rescheduled: 'did not ask for later', not_what_happened: 'it did not happen that way' },
  source: { pilot: 'Pilot (no test runs)', live: 'Live outreach', demo: 'Demo chats', simulated: 'Simulated', practice: 'Practice deliveries', eval: 'Automated tests', all: 'Everything' },
};
const REQUESTS = { guard: 'leave with the security guard', neighbour: 'give to the neighbour', reception: 'leave at reception', family: 'someone else will receive it', call_first: 'call before coming' };
const TONE = { needs_human: 'warn', awaiting_slot: 'warn', syncing: 'warn', human: 'info', resolved: 'good', opted_out: 'bad' };
const RESCUED = ['reattempt', 'address_update', 'prepaid'];
const VIEWS = { urgent: 'Waiting', active: 'Agent', silent: 'No reply', done: 'Done', '': 'All' };
const FILTERS = ['status', 'reason', 'lang', 'outcome', 'account', 'brand', 'source'];
// desk-tools.js hangs its own steps in here: how to order the rows, what to mark on a row, and what to do with an opened chat.
const hooks = { order: null, row: null, chat: null, listed: null, paused: false };
let rowsNow = [], chatNow = null;
let tab = 'chats', view = 'urgent', current = null, detailKey = '', report = false, latest = null;

async function api(path, body) {
  const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const d = await r.json().catch(() => ({ error: `The server is waking up (${r.status}). Please try again in a minute.` })); if (r.status === 401 && path !== 'login') { showLogin(); }
  if (!r.ok) throw new Error(d.error); return d;
}
const showLogin = () => { line?.close(); $('login').hidden = false; $('app').hidden = true; offerTest(); };
/** The public demo says how to get in. A desk with its own password shows nothing here. */
async function offerTest() {
  const f = $('login'), t = await fetch('/api/login').then((r) => r.json()).catch(() => ({})); if (!t.password || f.querySelector('.test')) return;
  const b = el('button', 'test', 'Fill in the test login'); b.type = 'button'; b.onclick = () => { f.user.value = t.user; f.password.value = t.password; f.querySelector('button:not(.test)').focus(); }; f.append(b);
}
$('login').show.onchange = (e) => { $('login').password.type = e.target.checked ? 'text' : 'password'; };
$('login').onsubmit = async (e) => { e.preventDefault(); const f = e.target, err = f.querySelector('.error'), go = f.querySelector('button'); err.textContent = ''; go.disabled = true; go.textContent = 'Signing in…';
  try { await api('login', { user: f.user.value, password: f.password.value }); await start(true); } catch (x) { err.textContent = x instanceof TypeError ? 'Could not reach the server. Please try again in a minute.' : x.message; }
  go.disabled = false; go.textContent = 'Sign in'; };
$('out').onclick = async () => { await api('logout', {}); showLogin(); };

const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'now' : m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; };
const clock = (iso) => Number.isNaN(Date.parse(iso)) ? '' : new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const mins = (m) => (m === null ? '–' : m < 1 ? '<1 min' : m < 90 ? Math.round(m) + ' min' : (m / 60).toFixed(1) + ' h');
const params = () => { const p = new URLSearchParams(['q', ...FILTERS].filter((k) => $(k).value).map((k) => [k, $(k).value])); if (tab === 'chats' && view) p.set('view', view); return p; };
const home = () => { current = chatNow = null; report = false; detailKey = ''; $('detail').dataset.id = ''; document.body.classList.remove('reading'); overview(); };

/** What to do next, shown while no conversation is open. */
function overview() {
  if (current || report || !latest) return;
  const m = latest; drawLive(m.live); const key = JSON.stringify([m.contacted, m.replied, m.resolved, m.rescued, m.urgent, m.silent, m.queue, m.handoffs, m.byReason]);
  if (detailKey === key) return; detailKey = key;
  const go = (label, n, note, fn, cls) => { const b = el('button', 'todo ' + (n ? cls ?? '' : ''), el('b', '', String(n)), el('span', '', label), el('small', '', note)); b.type = 'button'; b.onclick = fn; return b; };
  const pick = (v) => () => { view = v; setTab('chats'); list().catch(fail); };
  const bar = (label, n, of) => { const track = el('div', 'track'), fill = el('i'); fill.style.width = (of ? (100 * n) / of : 0) + '%'; track.append(fill); return el('div', 'bar', el('span', '', label), track, el('b', '', String(n)), el('small', '', of ? Math.round((100 * n) / of) + '%' : '')); };
  const reasons = Object.entries(m.byReason).sort((a, b) => b[1].contacted - a[1].contacted);
  $('detail').replaceChildren(el('div', 'home',
    el('h2', '', m.urgent ? (m.urgent === 1 ? '1 customer is waiting for a person' : m.urgent + ' customers are waiting for a person') : 'Nobody is waiting for a person'),
    el('div', 'todos', go('Waiting for us', m.urgent, 'They wrote. The agent passed them on.', pick('urgent'), 'hot'), go('No reply', m.silent, 'Reminded once. Try a phone call.', pick('silent')), go('Not contacted', m.queue, 'New failed deliveries.', () => { setTab('queue'); list().catch(fail); })), LIVE,
    m.handoffs.length ? el('section', '', el('h3', '', 'Why they are waiting'), el('ul', 'why', ...m.handoffs.map(([why, n]) => el('li', '', el('b', '', String(n)), why)))) : null,
    el('section', '', el('h3', '', 'From first message to rescue'), bar('Contacted', m.contacted, m.contacted), bar('Replied', m.replied, m.contacted), bar('Resolved', m.resolved, m.contacted), bar('Rescued', m.rescued, m.contacted)),
    reasons.length ? el('section', '', el('h3', '', 'Rescued, by failure reason'), ...reasons.map(([k, x]) => bar(NAMES.reason[k], x.rescued, x.contacted))) : null,
    hooks.learned ? (() => { const b = el('button', 'learned-link', 'What it has learned'); b.type = 'button'; b.onclick = () => hooks.learned(); return b; })() : null));
}

const LIVE = el('section', 'live'), DANGER = { storm: '⛈️ Thunderstorm', rain: '🌧️ Heavy rain', fog: '🌫️ Thick fog', wind: '💨 Strong wind', heat: '🌡️ Extreme heat' }, WHO = { tms: 'TMS', agent: 'Agent', customer: 'Customer', ops: 'Desk', system: 'System' };
const EVENT = { READ_BACK: 'Asked for a yes', REATTEMPT_SCHEDULED: 'New delivery booked', CONVERSATION_STARTED: 'First message sent', HANDED_TO_OPS: 'Passed to the desk', RTO_CONFIRMED: 'Return confirmed', VISIT_CHECK_SENT: 'Asked if ready for the visit', VISIT_CHECK_ANSWERED: 'Answered the check before the visit', CUSTOMER_REPLIED: 'Wrote' };
let liveKey = '';
/** What is happening this minute, and what outside may get in the way. Drawn apart from the rest, so that news does not move the page under somebody's finger. */
function drawLive(v) {
  const past = (iso) => (ago(iso) === 'now' ? 'just now' : ago(iso) + ' ago'), day = (d) => new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }), t = latest.tms;
  const source = (name, x, what) => el('li', x.error && !x.at ? 'bad' : '', el('b', '', name), x.at ? `${what}, read ${past(x.at)}${x.error ? '. The last try failed; trying again' : ''}` : x.error ? 'Not answering. Trying again' : 'Not read yet');
  const parts = [
    v.risks.length || v.alerts.length ? el('div', '', el('h3', '', 'Outside: may get in the way'), el('ul', 'sky', ...v.risks.map((r) => { const b = el('button', '', el('b', '', DANGER[r.danger]), el('span', '', `${day(r.date)}, ${r.slot} · ${r.city} ${r.pincode}`), el('small', '', r.n === 1 ? '1 delivery booked then' : r.n + ' deliveries booked then')); b.type = 'button'; b.onclick = () => { view = ''; setTab('chats'); $('q').value = r.pincode; if (r.n === 1) openRow({ id: r.id }); else list().catch(fail); }; return el('li', '', b); }),
      ...v.alerts.map((a) => { const l = el('a', '', el('b', '', `⚠️ ${a.event}`), el('span', '', `${a.city}, until ${clock(a.until)}`), el('small', '', `${a.severity ? a.severity + ', ' : ''}${a.by}. ${a.text}`)); l.href = a.url; l.target = '_blank'; l.rel = 'noopener noreferrer'; return el('li', '', l); }))) : null,
    v.events.length ? el('div', '', el('h3', '', 'Happening now'), el('ul', 'now', ...v.events.map((e) => { const b = el('button', '', el('b', '', WHO[e.actor] ?? e.actor), el('span', '', EVENT[e.type] ?? e.type.replaceAll('_', ' ').toLowerCase().replace(/^./, (x) => x.toUpperCase())), el('small', '', `${e.awb} · ${past(e.at)}`)); b.type = 'button'; b.onclick = () => openRow({ id: e.id }); return el('li', '', b); }))) : null,
    el('div', '', el('h3', '', 'Live sources'), el('ul', 'sources', source('Dellivery TMS', { at: t.lastPollAt, error: t.lastError }, `${t.total} open failed deliveries${t.lastWebhookAt ? `, last webhook ${past(t.lastWebhookAt)}` : ''}`), source('Weather', v.weather, `${v.weather.areas} areas, every slot of the next days${v.weather.by ? `, from ${v.weather.by}` : ''}`), source('Official alerts', v.official, `${v.official.read} alerts across India`)),
      (() => { const p = el('p', 'credit', 'Weather by '), a = el('a', '', 'Open-Meteo.com'), m = el('a', '', 'MET Norway'), n = el('a', '', 'NDMA Sachet'); a.href = 'https://open-meteo.com/'; m.href = 'https://api.met.no/'; n.href = 'https://sachet.ndma.gov.in/'; for (const x of [a, m, n]) { x.target = '_blank'; x.rel = 'noopener noreferrer'; } p.append(a, ' or ', m, ', alerts by ', n, '. They get no customer data, and nothing here changes a booking by itself.'); return p; })()),
  ].filter(Boolean), key = parts.map((p) => p.textContent).join('|');
  if (key === liveKey || LIVE.contains(document.activeElement)) return; liveKey = key; LIVE.replaceChildren(...parts);
}

/** Opens the disputed conversations, with the places and reasons they cluster in beside them. */
function disputeTile(r, a) {
  const b = el('button', r.disputed ? 'hot' : '', el('b', '', r.replied ? `${r.disputed} of ${r.replied}` : '–'), el('span', '', 'Dispute the courier'));
  b.type = 'button'; b.title = 'Customers who replied and contradicted the failure reason. Click to see where.';
  b.onclick = async () => { try { fail(); setTab('chats'); $('account').value = 'disputes'; view = ''; current = null; report = true; detailKey = ''; document.body.classList.add('reading'); $('detail').dataset.id = ''; $('detail').replaceChildren(reportView(r, a)); await list(); } catch (e) { fail(e); } };
  return b;
}
function auditView(a) {
  const pc = (x) => (100 * x).toFixed(0) + '%', head = el('h3', '', 'How many failed attempts never happened?');
  if (!a.ready) return el('div', '', head, el('p', '', `After each rescue the agent asks if the courier called or came. ${a.answers} of the ${a.minAnswers} clear answers needed for an estimate are in.`));
  const t = el('table', '', el('thead', '', el('tr', '', ...['Area', 'Answered', 'Said no', 'Likely share', 'Range', ''].map((x) => el('th', '', x)))));
  t.append(el('tbody', '', ...a.groups.map((g) => el('tr', '', el('td', '', g.group), el('td', '', `${g.n} of ${g.asked}`), el('td', '', String(g.no)), el('td', '', pc(g.mean)), el('td', '', `${pc(g.lo)} to ${pc(g.hi)}`), el('td', '', g.flagged ? el('span', 'tag warn', 'Check GPS and call logs') : '')))));
  return el('div', '', head, el('p', '', `About ${pc(a.pooled.corrected)} (range ${pc(a.pooled.lo)} to ${pc(a.pooled.hi)}), from ${a.answers} answers. ${pc(a.pooled.naive)} said no, but some people say no after a real visit, so the estimate allows for that using assumed error rates.`), t);
}
function reportView(r, a) {
  const table = (title, g, name) => {
    const t = el('table', '', el('thead', '', el('tr', '', el('th', '', title), el('th', '', 'Replied'), el('th', '', 'Disputed'), el('th', '', 'At least'))));
    t.append(el('tbody', '', ...g.shown.map((x) => el('tr', '', el('td', '', name(x.name)), el('td', '', String(x.replied)), el('td', '', String(x.disputed)), el('td', '', x.atLeastPct.toFixed(0) + '%')))));
    return el('div', '', t, g.hidden ? el('p', '', `${g.hidden} more with fewer than ${r.minReplies} replies are not shown.`) : null);
  };
  return el('div', 'reports', btn('Back to overview', home, 'back'), el('h2', '', 'Is the failure reason true?'),
    el('p', '', `${r.disputed} of ${r.replied} customers who replied say the failed visit did not happen as the courier recorded it. ${r.agreed} say it did${r.unclear ? `, and ${r.unclear} say both` : ''}. The rest did not mention it.`),
    auditView(a), el('h3', '', 'What customers bring up themselves'),
    table('Area', r.byArea, (x) => x), table('Reason', r.byReason, (x) => NAMES.reason[x]),
    el('p', '', '"At least" is the lower end of a 95% range, so a few replies cannot put an area on top. This is what customers say, not proof. Check call and location records before acting on a courier.'));
}
/** Their system saves nothing: say so, and open the desk on deliveries that can be finished. True when the list on screen has just been switched. */
let told = null;
function drawOutage(o) {
  const box = $('outage'), show = (v) => { $('source').value = v; view = 'urgent'; setTab('chats'); home(); refresh().catch(fail); }; box.hidden = !o;
  if (!o) { const was = told; told = null; if (was && $('source').value === 'practice') { $('source').value = 'pilot'; list().catch(fail); return true; } return false; }
  const practice = $('source').value === 'practice';
  if (!told && $('source').value === 'pilot') { told = o.since; $('source').value = 'practice'; list().catch(fail); return true; } told = o.since;
  box.replaceChildren(el('p', '', el('b', '', 'Dellivery’s test system is not saving anything right now. '), practice ? 'These are practice deliveries, so everything here works to the end. Real ones wait safely and are sent by themselves when it is back.' : 'What you book on a real delivery is kept here and sent by itself when it is back. Until then it shows “Saving to TMS”.'), btn(practice ? 'Show real deliveries' : 'Use practice deliveries', () => show(practice ? 'live' : 'practice'))); return false;
}
async function metrics() {
  const m = await api('ops/metrics?source=' + ($('source').value || 'pilot'));
  latest = m; overview(); if (drawOutage(m.outage)) return metrics();
  const tile = (v, label, title, cls) => { const d = el('div', cls, el('b', '', String(v)), el('span', '', label)); if (title) d.title = title; return d; };
  $('metrics').replaceChildren(
    tile(m.contacted, 'Contacted'), tile(m.replied, 'Replied'), tile(m.resolved, 'Resolved'), tile(m.rescued, m.slotMissing ? `Rescued, ${m.slotMissing} need a slot` : 'Rescued', 'Customer confirmed a new slot, address or online payment, and the TMS accepted it'),
    tile(m.rescuedPct === null ? '–' : m.rescuedPct.toFixed(0) + '%', 'Rescued of contacted'), tile(mins(m.medianResolveMinutes), 'Median time to resolve', 'From first message to the outcome saved in the TMS'),
    tile(m.urgent, 'Waiting for a person', `${m.silent} more never replied`, m.urgent ? 'hot' : ''), tile(m.cost.perRescuedInr === null ? '–' : '₹' + m.cost.perRescuedInr.toFixed(2), 'Cost per rescue', `₹${m.cost.messageInr} per outbound message plus ${m.cost.llmCalls} model calls. Estimated rates.`),
    disputeTile(m.reports, m.audit));
  $('queueN').textContent = m.queue || '';
  const t = m.tms, h = $('health'); h.className = t.lastError ? 'bad' : '';
  h.textContent = t.lastError ? 'TMS: ' + t.lastError : t.lastPollAt ? `TMS synced ${ago(t.lastPollAt)}${t.lastPollAt && ago(t.lastPollAt) !== 'now' ? ' ago' : ''}${t.pendingWrites ? ` · ${t.pendingWrites} writes pending` : ''}` : 'Connecting to TMS…';
  h.title = `${t.requests} requests, ${t.retries} retries, ${t.serverErrors} server errors, ${t.rateLimited} rate limits, ${t.networkErrors} lost responses`;
}
let map = null, mapping = null;
/** The map library is large, so it loads the first time someone opens the map. */
async function drawMap() {
  if (tab !== 'map') return;
  const d = await api('ops/map?source=' + ($('source').value || 'pilot'));
  if (!mapping) { $('map').textContent = 'Loading the map…'; mapping = import('/map.js').then((m) => m.createMap($('map'), { reasons: NAMES.reason, open: (p, to) => { view = ''; setTab(to); $('q').value = p.exact ? p.label : p.city; home(); list().catch(fail); } })).then((m) => (map = m)); }
  try { await mapping; } catch (e) { mapping = null; const again = btn('Try again', drawMap); $('map').replaceChildren(el('div', 'mapfail', el('p', '', 'The map could not load. The lists still work.'), again)); console.warn(e); return; }
  if (tab === 'map') { map.resize(); map.set(d); }
}
async function list() {
  if (tab === 'map') return drawMap();
  const q = params(), d = await api(`ops/${tab === 'chats' ? 'conversations' : 'queue'}?${q}`);
  $('count').textContent = d.total > d.rows.length ? `Showing ${d.rows.length} of ${d.total}` : `${d.total} ${tab === 'chats' ? 'conversation' + (d.total === 1 ? '' : 's') : 'failed deliver' + (d.total === 1 ? 'y' : 'ies')}`;
  if (d.brands) { const b = $('brand'), v = b.value; if (b.options.length !== d.brands.length + 1) { b.replaceChildren(new Option('All brands', ''), ...d.brands.map((x) => new Option(x, x))); b.value = v; } }
  if (d.views) $('views').replaceChildren(...Object.entries(VIEWS).map(([v, label]) => { const n = v ? d.views[v] : Object.values(d.views).reduce((a, b) => a + b, 0), b = el('button', '', label, el('span', '', String(n))); b.type = 'button'; b.setAttribute('aria-pressed', String(v === view)); b.onclick = () => { view = v; $('rows').scrollTop = 0; list().catch(fail); }; return b; }));
  $('views').hidden = tab !== 'chats';
  const on = FILTERS.filter((k) => !$(k).hidden && $(k).value && $(k).value !== 'pilot').length; $('more').textContent = on ? `Filters (${on})` : 'Filters';
  const top = $('rows').scrollTop; rowsNow = hooks.order ? hooks.order(d.rows) : d.rows;
  $('rows').replaceChildren(...rowsNow.map((r) => {
    const tags = tab === 'chats' ? [view === 'urgent' ? el('span', 'tag ' + (r.status === 'human' ? 'info' : 'warn'), r.status === 'human' ? 'With desk' : r.handoffReason ?? 'Needs a person') : el('span', 'tag ' + (TONE[r.status] ?? ''), NAMES.status[r.status]), r.wrote ? el('span', 'tag warn', 'New message') : null, r.complaint ? el('span', 'tag bad', 'Complaint') : null, r.outcome ? el('span', 'tag ' + (RESCUED.includes(r.outcome) ? 'good' : ''), NAMES.outcome[r.outcome]) : null, r.disputed ? el('span', 'tag warn', 'Disputes the courier') : null, checkTag(r.check), r.practice ? practiceTag() : r.source !== 'live' ? el('span', 'tag', NAMES.source[r.source]) : null] : [el('span', 'tag', NAMES.reason[r.reason])];
    const b = el('button', 'row', el('div', 'top', el('b', '', r.name), el('time', '', ago(r.at ?? r.attemptedAt))), el('small', '', `${r.awb} · ${r.brand}${r.lang ? ' · ' + NAMES.lang[r.lang] : ''}`), el('small', 'last', view === 'urgent' && r.last ? '“' + r.last + '”' : r.last ?? r.remark), ...tags);
    b.type = 'button'; if (r.id && r.id === current) b.setAttribute('aria-current', 'true');
    b.onclick = () => openRow(r); hooks.row?.(b, r);
    return b;
  }));
  if (!d.rows.length) $('rows').append(el('p', 'empty', tab === 'chats' ? view === 'urgent' ? 'Nobody is waiting. The agent is handling everyone.' : 'No conversations match these filters.' : 'No failed deliveries are waiting.'));
  $('rows').scrollTop = top; hooks.listed?.(d);
}
/** A made-up delivery in our own practice system, because the client's was not saving anything. It is left out of the results above. */
/** What they said when asked before the booked visit. No answer is worth a call, so it is shown too. */
const checkTag = (k) => k && el('span', 'tag ' + (k.answer === 'ready' ? 'good' : 'warn'), { ready: 'Ready for the visit', change: 'Visit time no longer works', no_cash: 'Cash not ready' }[k.answer] ?? 'Asked if ready, no answer yet');
const practiceTag = () => { const t = el('span', 'tag warn', 'Practice'); t.title = 'A made-up delivery in the built-in practice system. It is not in the client’s TMS and does not count in the results.'; return t; };
/** Opens a row. One that nobody has contacted yet is started first. */
async function openRow(r) { try { fail(); if (r.key) { r.id = (await api('ops/queue/start', { key: r.key })).id; setTab('chats'); } current = r.id; report = false; detailKey = ''; document.body.classList.add('reading'); await Promise.all([detail(), list()]); } catch (e) { fail(e); } }
async function detail() {
  if (!current) return;
  const c = await api('ops/conversations/' + current), key = JSON.stringify([c.id, c.status, c.messages.length, c.shipment.timeline.length, c.voice, c.pendingWrites, c.account]);
  if (c.id !== current) return; // another one was opened while this was loading
  chatNow = c; if (key === detailKey) return; detailKey = key;
  const s = c.shipment, act = (name, body = {}) => async () => { fail(); await api(`ops/conversations/${c.id}/${name}`, body); detailKey = ''; await refresh(); };
  const chat = el('a', '', 'Customer view'); chat.href = c.chatUrl; chat.target = '_blank';
  const live = ['waiting', 'active', 'confirming', 'awaiting_slot'].includes(c.status);
  const acts = el('div', 'acts', chat, live && !c.reminderSent ? btn('Send reminder', act('remind')) : null, (live || c.status === 'needs_human') && !c.noCalls ? (c.voice === 'ringing' ? el('span', 'tag info', 'Ringing…') : btn(c.voice === 'missed' ? 'Call again' : 'Call', act('call'))) : null,
    c.status === 'human' ? btn('Close chat', async () => { if (confirm('Close this chat? Nothing changes in the TMS. It opens again if the customer writes.')) await act('close')(); }) : null,
    c.status === 'human' ? btn('Return to agent', act('release')) : c.status !== 'opted_out' ? btn('Take over', act('take'), 'primary') : null);
  const back = btn('Back', home, 'back');
  const head = el('div', 'head', back, el('h2', '', s.name), el('span', 'tag ' + (TONE[c.status] ?? ''), NAMES.status[c.status]), c.outcome ? el('span', 'tag ' + (RESCUED.includes(c.outcome) ? 'good' : ''), NAMES.outcome[c.outcome]) : null, checkTag(c.check), c.practice ? practiceTag() : null, acts);
  const why = ((c.atDoor || ['needs_human', 'human'].includes(c.status)) && c.handoffReason) || c.hub ? el('div', 'why-now', el('b', '', [c.handoffReason, c.hub].filter(Boolean).join('. ')), [c.wanted && `Asked for ${new Date(c.wanted).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}.`, c.noCalls && 'Does not want phone calls.', c.request && `Request: ${REQUESTS[c.request]}.`].filter(Boolean).join(' ')) : null;
  const thread = el('div', 'thread', ...c.messages.map((m) => el('div', 'msg ' + m.from, m.text, el('small', '', `${{ customer: s.name, agent: 'Agent', human: 'Desk' }[m.from]}${m.via ? ` (${{ voice: 'voice', sms: 'SMS', call: 'phone keys' }[m.via]})` : ''} · ${clock(m.at)}`))));
  const dl = el('dl'); const row = (k, v) => { if (!v) return; const d = el('dd', '', v instanceof Node ? '' : v); if (v instanceof Node) d.append(v); dl.append(el('dt', '', k), d); };
  row('AWB', s.awb); row('Brand', c.brand); row('Item', `${s.item}, ₹${s.amount}`); row('Payment', s.paymentMode); row('Phone', s.phone); row('Address', [s.address.line1, s.address.landmark, s.address.city, s.address.pincode].filter(Boolean).join(', '));
  row('Failure', `${NAMES.reason[c.reason]}: ${s.remark}`); row('Customer says', c.account && `${NAMES.account[c.account.verdict]}${c.account.claims.length ? ': ' + c.account.claims.map((x) => NAMES.claim[x]).join(', ') : ''}`); row('Courier called or came', c.visit && { yes: 'Yes', no: 'No', unsure: 'Not sure' }[c.visit.answer]); row('Attempt', `${s.attemptNo}, ${clock(s.attemptedAt)}`); row('Request', c.request && REQUESTS[c.request]); row('Phone calls', c.noCalls && 'Asked us not to call'); row('Language', NAMES.lang[c.lang]); row('Door word', c.doorWord); row('Courier\u2019s note', c.sentNote); if (!c.sentNote) row('For the courier', c.courierNotes?.join('; ')); row('Door on the map', c.pinLink && Object.assign(document.createElement('a'), { href: c.pinLink, textContent: c.pin.code, target: '_blank', rel: 'noopener noreferrer' })); row('Change', c.change && `Bring ₹${c.change.back}, customer pays with ₹${c.change.pay}`); row('Next slot', s.applied.booking && `${s.applied.booking.date}, ${s.applied.booking.slot}`); row('Cost', '₹' + c.costInr.toFixed(2)); row('Voice call', c.voice !== 'none' && c.voice);
  const tms = el('div');
  const check = btn('Compare with TMS', async () => { const t = await api(`ops/conversations/${c.id}/tms`); const l = el('ol'); for (const e of t.timeline ?? []) l.append(el('li', 'tms', el('b', '', e.event), e.detail, el('div', '', el('small', '', clock(e.at))))); tms.replaceChildren(el('p', '', `${c.practice ? 'Practice system' : 'TMS'} status: ${t.status}${t.next_attempt ? `, next attempt ${t.next_attempt.date} ${t.next_attempt.slot}` : ''}`), l); });
  const ol = el('ol'); for (const e of [...s.timeline].reverse()) ol.append(el('li', e.actor === 'tms' || /SCHEDULED|UPDATED|LINK_SENT|RTO_|OPTED/.test(e.type) ? 'tms' : '', el('b', '', e.type.replaceAll('_', ' ').toLowerCase().replace(/^./, (x) => x.toUpperCase())), e.detail, el('div', '', el('small', '', `${clock(e.at)} · ${e.actor}`))));
  const side = el('aside', 'side', el('h3', '', 'Shipment'), dl, el('h3', '', 'Timeline'), ol, check, tms);
  const compose = el('div', 'compose'); if (latest?.outage && !c.practice && ['human', 'needs_human'].includes(c.status)) compose.append(el('p', 'later', 'Dellivery’s test system is not saving right now. What you book here is kept and sent by itself when it is back.'));
  if (c.status === 'human') {
    const input = el('input'); input.placeholder = 'Reply as the support team'; input.setAttribute('aria-label', 'Reply'); input.maxLength = 2000;
    const f = el('form', '', input, el('button', 'primary', 'Send')); f.onsubmit = async (e) => { e.preventDefault(); if (!input.value.trim()) return; try { await act('say', { text: input.value })(); } catch (x) { fail(x); } };
    const when = el('select', '', new Option('Choose a day and time', ''), ...c.slots.map((x, i) => new Option(new Date(x.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) + ', ' + x.slot, `${x.date} ${x.slot}`)));
    when.setAttribute('aria-label', 'Delivery slot');
    compose.append(f, el('form', '', when, btn('Book re-attempt', () => { const [date, slot] = when.value.split(' '); if (!slot) throw new Error('Choose a day and time first.'); if (s.applied.rto && !confirm('This order is being returned. Book a delivery instead?')) return; return act('outcome', { type: 'reattempt', date, slot })(); }), s.paymentMode === 'COD' ? btn('Switch to prepaid', act('outcome', { type: 'prepaid' })) : null, s.applied.rto ? null : btn('Confirm return', async () => { if (confirm('Return this order to the brand?')) await act('outcome', { type: 'rto' })(); }, 'danger')));
    const field = (name, label, value, size) => { const i = el('input'); i.name = name; i.value = value ?? ''; i.placeholder = label; i.setAttribute('aria-label', label); if (size) i.style.flex = size; return i; };
    const a = el('form', '', field('line1', 'House number and street', s.address.line1, '3 1 180px'), field('landmark', 'Landmark', s.address.landmark, '1 1 110px'), field('pincode', 'Pincode', s.address.pincode, '0 1 90px'), el('button', '', 'Save address'));
    a.onsubmit = async (e) => { e.preventDefault(); try { await act('outcome', { type: 'address', line1: a.line1.value, landmark: a.landmark.value, pincode: a.pincode.value })(); } catch (x) { fail(x); } };
    compose.append(el('details', '', el('summary', '', 'Correct the address'), a));
  } else compose.append(el('p', '', c.status === 'opted_out' ? 'This customer opted out. Nobody can message them.' : c.status === 'needs_human' ? 'The agent has stopped here. Take over to reply.' : c.atDoor ? 'A delivery is booked, but somebody was at the door. Take over, check that the customer is safe, then return or close it.' : c.hub ? 'The delivery is booked. Call the hub about the note, then take over and close it.' : c.status === 'syncing' ? 'The TMS is not answering. This is saved here and will be sent again by itself. Do not book it a second time.' : ['resolved', 'closed'].includes(c.status) ? 'This one is settled. Take over if something still needs changing.' : 'The agent is handling this. Take over to reply yourself.'));
  const same = $('detail').dataset.id === c.id, moved = !same || $('detail').dataset.status !== c.status, draft = same ? $('detail').querySelector('.compose input')?.value : '';
  // The customer may write while someone is choosing a slot or typing an address. Redrawing must not undo that, or the wrong thing gets saved.
  const kept = same ? [...$('detail').querySelectorAll('.compose select, .compose details input')].filter((x) => x.dataset.touched).map((x) => [x.getAttribute('aria-label'), x.value]) : [];
  for (const x of compose.querySelectorAll('select, details input')) { const was = kept.find(([label]) => label === x.getAttribute('aria-label')); if (was) { x.value = was[1]; x.dataset.touched = '1'; } x.addEventListener('input', () => { x.dataset.touched = '1'; }); }
  const open = same && $('detail').querySelector('details')?.open;
  $('detail').replaceChildren(...[head, why, thread, side, compose].filter(Boolean)); if (open && compose.querySelector('details')) compose.querySelector('details').open = true; $('detail').dataset.id = c.id; $('detail').dataset.status = c.status; thread.scrollTop = thread.scrollHeight; if (moved && matchMedia('(max-width:760px)').matches) thread.lastChild?.scrollIntoView({ block: 'end' });
  const box = compose.querySelector('input'); if (box && draft && c.messages.at(-1)?.text !== draft) box.value = draft;
  hooks.chat?.(c);
}
function setTab(t) { tab = t; document.body.classList.toggle('mapping', t === 'map'); $('map').hidden = t !== 'map'; document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === t))); for (const k of ['status', 'lang', 'outcome', 'account', 'source']) $(k).hidden = t !== 'chats'; }
document.querySelectorAll('nav button').forEach((b) => { b.onclick = () => { setTab(b.dataset.tab); home(); list().catch(fail); }; });
for (const [k, label] of [['status', 'Any status'], ['reason', 'Any reason'], ['lang', 'Any language'], ['outcome', 'Any outcome'], ['account', 'Any account']]) $(k).append(new Option(label, ''), ...Object.entries(NAMES[k]).map(([v, t]) => new Option(t, v)));
$('brand').append(new Option('All brands', '')); $('source').append(...Object.entries(NAMES.source).map(([v, t]) => new Option(t, v)));
$('more').onclick = () => { const f = $('filters'); f.hidden = !f.hidden; $('more').setAttribute('aria-expanded', String(!f.hidden)); };
let typing; $('list').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => refresh().catch(fail), 200); });
$('sim').onclick = async () => { try { fail(); await api('ops/simulate', {}); } catch (e) { fail(e); } };
const refresh = async () => { if (!$('app').hidden) await Promise.all([metrics(), list(), detail()]); };
let timer, line;
/** After a sign-in, a failure here must be shown: the login was accepted, so silence would look like a wrong password. */
async function start(signedIn = false) {
  // Ask first, so a visitor who has not signed in causes no refused requests.
  if (!signedIn && (await fetch('/api/login').then((r) => r.json()).catch(() => ({}))).signedIn === false) return showLogin();
  try { await metrics(); } catch (e) {
    if (!signedIn) return;
    throw new Error(e.message === 'Please sign in' ? 'The password is right, but this browser did not keep the sign-in cookie. Allow cookies for this site, or use another browser window.' : `Signed in, but the desk did not load: ${e.message}`);
  }
  $('login').hidden = true; $('app').hidden = false; clearInterval(timer); await refresh().catch(fail);
  const again = () => (!document.hidden && !hooks.paused && !$('app').hidden ? refresh().catch(fail) : undefined); let ticks = 0;
  line?.close(); line = live('/api/ops/stream', again, 700); // at most one redraw in 0.7 s, however much happens
  timer = setInterval(() => { if (!line.on || ++ticks % 5 === 0) again(); }, 3000);
}
start();
