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
  source: { pilot: 'Pilot (no test runs)', live: 'Live outreach', demo: 'Demo chats', simulated: 'Simulated', eval: 'Automated tests', all: 'Everything' },
};
const TONE = { needs_human: 'warn', awaiting_slot: 'warn', syncing: 'warn', human: 'info', resolved: 'good', opted_out: 'bad' };
const RESCUED = ['reattempt', 'address_update', 'prepaid'];
let tab = 'chats', current = null, detailKey = '';

async function api(path, body) {
  const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const d = await r.json(); if (r.status === 401 && path !== 'login') { showLogin(); }
  if (!r.ok) throw new Error(d.error); return d;
}
const showLogin = () => { $('login').hidden = false; $('app').hidden = true; };
$('login').onsubmit = async (e) => { e.preventDefault(); const f = e.target, err = f.querySelector('.error'); err.textContent = ''; try { await api('login', { user: f.user.value, password: f.password.value }); start(); } catch (x) { err.textContent = x.message; } };
$('out').onclick = async () => { await api('logout', {}); showLogin(); };

const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'now' : m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; };
const clock = (iso) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const mins = (m) => (m === null ? '–' : m < 1 ? '<1 min' : m < 90 ? Math.round(m) + ' min' : (m / 60).toFixed(1) + ' h');
const params = () => new URLSearchParams(['q', 'status', 'reason', 'lang', 'outcome', 'account', 'brand', 'source'].filter((k) => $(k).value).map((k) => [k, $(k).value]));

/** Opens the disputed conversations, with the places and reasons they cluster in beside them. */
function disputeTile(r, a) {
  const b = el('button', r.disputed ? 'hot' : '', el('b', '', r.replied ? `${r.disputed} of ${r.replied}` : '–'), el('span', '', 'Dispute the courier'));
  b.type = 'button'; b.title = 'Customers who replied and contradicted the failure reason. Click to see where.';
  b.onclick = async () => { try { fail(); setTab('chats'); $('account').value = 'disputes'; current = null; detailKey = ''; $('detail').dataset.id = ''; $('detail').replaceChildren(reportView(r, a)); await list(); } catch (e) { fail(e); } };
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
  return el('div', 'reports', el('h2', '', 'Is the failure reason true?'),
    el('p', '', `${r.disputed} of ${r.replied} customers who replied say the failed visit did not happen as the courier recorded it. ${r.agreed} say it did${r.unclear ? `, and ${r.unclear} say both` : ''}. The rest did not mention it.`),
    auditView(a), el('h3', '', 'What customers bring up themselves'),
    table('Area', r.byArea, (x) => x), table('Reason', r.byReason, (x) => NAMES.reason[x]),
    el('p', '', '"At least" is the lower end of a 95% range, so a few replies cannot put an area on top. This is what customers say, not proof. Check call and location records before acting on a courier.'));
}
async function metrics() {
  const m = await api('ops/metrics?source=' + ($('source').value || 'pilot'));
  const tile = (v, label, title, cls) => { const d = el('div', cls, el('b', '', String(v)), el('span', '', label)); if (title) d.title = title; return d; };
  $('metrics').replaceChildren(
    tile(m.contacted, 'Contacted'), tile(m.replied, 'Replied'), tile(m.resolved, 'Resolved'), tile(m.rescued, m.slotMissing ? `Rescued, ${m.slotMissing} need a slot` : 'Rescued', 'Customer confirmed a new slot, address or online payment, and the TMS accepted it'),
    tile(m.rescuedPct === null ? '–' : m.rescuedPct.toFixed(0) + '%', 'Rescued of contacted'), tile(mins(m.medianResolveMinutes), 'Median time to resolve', 'From first message to the outcome saved in the TMS'),
    tile(m.needsHuman, 'Need a person', '', m.needsHuman ? 'hot' : ''), tile(m.cost.perRescuedInr === null ? '–' : '₹' + m.cost.perRescuedInr.toFixed(2), 'Cost per rescue', `₹${m.cost.messageInr} per outbound message plus ${m.cost.llmCalls} model calls. Estimated rates.`),
    disputeTile(m.reports, m.audit));
  $('queueN').textContent = m.queue || '';
  const t = m.tms, h = $('health'); h.className = t.lastError ? 'bad' : '';
  h.textContent = t.lastError ? 'TMS: ' + t.lastError : t.lastPollAt ? `TMS synced ${ago(t.lastPollAt)}${t.lastPollAt && ago(t.lastPollAt) !== 'now' ? ' ago' : ''}${t.pendingWrites ? ` · ${t.pendingWrites} writes pending` : ''}` : 'Connecting to TMS…';
  h.title = `${t.requests} requests, ${t.retries} retries, ${t.serverErrors} server errors, ${t.rateLimited} rate limits, ${t.networkErrors} lost responses`;
}
async function list() {
  const q = params(), d = await api(`ops/${tab === 'chats' ? 'conversations' : 'queue'}?${q}`);
  $('count').textContent = d.total > d.rows.length ? `Showing ${d.rows.length} of ${d.total}` : `${d.total} ${tab === 'chats' ? 'conversations' : 'failed deliveries'}`;
  if (d.brands) { const b = $('brand'), v = b.value; if (b.options.length !== d.brands.length + 1) { b.replaceChildren(new Option('All brands', ''), ...d.brands.map((x) => new Option(x, x))); b.value = v; } }
  const top = $('rows').scrollTop;
  $('rows').replaceChildren(...d.rows.map((r) => {
    const tags = tab === 'chats' ? [el('span', 'tag ' + (TONE[r.status] ?? ''), NAMES.status[r.status]), r.outcome ? el('span', 'tag ' + (RESCUED.includes(r.outcome) ? 'good' : ''), NAMES.outcome[r.outcome]) : null, r.disputed ? el('span', 'tag warn', 'Disputes the courier') : null, r.source !== 'live' ? el('span', 'tag', NAMES.source[r.source]) : null] : [el('span', 'tag', NAMES.reason[r.reason])];
    const b = el('button', 'row', el('div', 'top', el('b', '', r.name), el('time', '', ago(r.at ?? r.attemptedAt))), el('small', '', `${r.awb} · ${r.brand}${r.lang ? ' · ' + NAMES.lang[r.lang] : ''}`), el('small', '', r.last ?? r.remark), ...tags);
    b.type = 'button'; if (r.id && r.id === current) b.setAttribute('aria-current', 'true');
    b.onclick = async () => { try { fail(); if (r.key) { r.id = (await api('ops/queue/start', { key: r.key })).id; setTab('chats'); } current = r.id; detailKey = ''; await Promise.all([detail(), list()]); } catch (e) { fail(e); } };
    return b;
  }));
  if (!d.rows.length) $('rows').append(el('p', 'empty', tab === 'chats' ? 'No conversations match these filters.' : 'No failed deliveries are waiting.'));
  $('rows').scrollTop = top;
}
async function detail() {
  if (!current) return;
  const c = await api('ops/conversations/' + current), key = JSON.stringify([c.id, c.status, c.messages.length, c.shipment.timeline.length, c.voice, c.pendingWrites, c.account]);
  if (key === detailKey) return; detailKey = key;
  const s = c.shipment, act = (name, body = {}) => async () => { fail(); await api(`ops/conversations/${c.id}/${name}`, body); detailKey = ''; await refresh(); };
  const chat = el('a', '', 'Customer view'); chat.href = c.chatUrl; chat.target = '_blank';
  const live = ['waiting', 'active', 'confirming', 'awaiting_slot'].includes(c.status);
  const acts = el('div', 'acts', chat, live && !c.reminderSent ? btn('Send reminder', act('remind')) : null, live || c.status === 'needs_human' ? btn('Call', act('call')) : null,
    c.status === 'human' ? btn('Return to agent', act('release')) : c.status !== 'opted_out' ? btn('Take over', act('take'), 'primary') : null);
  const head = el('div', 'head', el('h2', '', s.name), el('span', 'tag ' + (TONE[c.status] ?? ''), NAMES.status[c.status]), c.outcome ? el('span', 'tag ' + (RESCUED.includes(c.outcome) ? 'good' : ''), NAMES.outcome[c.outcome]) : null, c.handoffReason && c.status === 'needs_human' ? el('span', '', c.handoffReason) : null, acts);
  const thread = el('div', 'thread', ...c.messages.map((m) => el('div', 'msg ' + m.from, m.text, el('small', '', `${{ customer: s.name, agent: 'Agent', human: 'Desk' }[m.from]}${m.via ? ' (voice)' : ''} · ${clock(m.at)}`))));
  const dl = el('dl'); const row = (k, v) => v && dl.append(el('dt', '', k), el('dd', '', v));
  row('AWB', s.awb); row('Brand', c.brand); row('Item', `${s.item}, ₹${s.amount}`); row('Payment', s.paymentMode); row('Phone', s.phone); row('Address', [s.address.line1, s.address.landmark, s.address.city, s.address.pincode].filter(Boolean).join(', '));
  row('Failure', `${NAMES.reason[c.reason]}: ${s.remark}`); row('Customer says', c.account && `${NAMES.account[c.account.verdict]}${c.account.claims.length ? ': ' + c.account.claims.map((x) => NAMES.claim[x]).join(', ') : ''}`); row('Courier called or came', c.visit && { yes: 'Yes', no: 'No', unsure: 'Not sure' }[c.visit.answer]); row('Attempt', `${s.attemptNo}, ${clock(s.attemptedAt)}`); row('Language', NAMES.lang[c.lang]); row('Next slot', s.applied.booking && `${s.applied.booking.date}, ${s.applied.booking.slot}`); row('Cost', '₹' + c.costInr.toFixed(2)); row('Voice call', c.voice !== 'none' && c.voice);
  const tms = el('div');
  const check = btn('Compare with TMS', async () => { const t = await api(`ops/conversations/${c.id}/tms`); const l = el('ol'); for (const e of t.timeline ?? []) l.append(el('li', 'tms', el('b', '', e.event), e.detail, el('div', '', el('small', '', clock(e.at))))); tms.replaceChildren(el('p', '', `TMS status: ${t.status}${t.next_attempt ? `, next attempt ${t.next_attempt.date} ${t.next_attempt.slot}` : ''}`), l); });
  const ol = el('ol'); for (const e of [...s.timeline].reverse()) ol.append(el('li', e.actor === 'tms' || /SCHEDULED|UPDATED|LINK_SENT|RTO_|OPTED/.test(e.type) ? 'tms' : '', el('b', '', e.type.replaceAll('_', ' ').toLowerCase().replace(/^./, (x) => x.toUpperCase())), e.detail, el('div', '', el('small', '', `${clock(e.at)} · ${e.actor}`))));
  const side = el('aside', 'side', el('h3', '', 'Shipment'), dl, el('h3', '', 'Timeline'), ol, check, tms);
  const compose = el('div', 'compose');
  if (c.status === 'human') {
    const input = el('input'); input.placeholder = 'Reply as the support team'; input.setAttribute('aria-label', 'Reply'); input.maxLength = 2000;
    const f = el('form', '', input, el('button', 'primary', 'Send')); f.onsubmit = async (e) => { e.preventDefault(); if (!input.value.trim()) return; try { await act('say', { text: input.value })(); } catch (x) { fail(x); } };
    const when = el('select', '', ...c.slots.map((x, i) => new Option(new Date(x.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) + ', ' + x.slot, i)));
    when.setAttribute('aria-label', 'Delivery slot');
    compose.append(f, el('form', '', when, btn('Book re-attempt', () => act('outcome', { type: 'reattempt', ...c.slots[when.value] })()), btn('Switch to prepaid', act('outcome', { type: 'prepaid' })), btn('Confirm return', async () => { if (confirm('Return this order to the brand?')) await act('outcome', { type: 'rto' })(); }, 'danger')));
  } else compose.append(el('p', '', c.status === 'opted_out' ? 'This customer opted out. Nobody can message them.' : 'The agent is handling this. Take over to reply yourself.'));
  const same = $('detail').dataset.id === c.id, draft = same ? $('detail').querySelector('.compose input')?.value : '';
  $('detail').replaceChildren(head, thread, side, compose); $('detail').dataset.id = c.id; thread.scrollTop = thread.scrollHeight;
  const box = compose.querySelector('input'); if (box && draft && c.messages.at(-1)?.text !== draft) box.value = draft;
}
function setTab(t) { tab = t; document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === t))); for (const k of ['status', 'lang', 'outcome', 'account', 'source']) $(k).hidden = t !== 'chats'; }
document.querySelectorAll('nav button').forEach((b) => { b.onclick = () => { setTab(b.dataset.tab); list().catch(fail); }; });
for (const [k, label] of [['status', 'Any status'], ['reason', 'Any reason'], ['lang', 'Any language'], ['outcome', 'Any outcome'], ['account', 'Any account']]) $(k).append(new Option(label, ''), ...Object.entries(NAMES[k]).map(([v, t]) => new Option(t, v)));
$('brand').append(new Option('All brands', '')); $('source').append(...Object.entries(NAMES.source).map(([v, t]) => new Option(t, v)));
let typing; $('filters').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => refresh().catch(fail), 200); });
$('sim').onclick = async () => { try { fail(); await api('ops/simulate', {}); } catch (e) { fail(e); } };
const refresh = () => Promise.all([metrics(), list(), detail()]);
let timer;
async function start() {
  try { await metrics(); } catch { return; }
  $('login').hidden = true; $('app').hidden = false; clearInterval(timer); await refresh().catch(fail);
  timer = setInterval(() => { if (!document.hidden && !$('app').hidden) refresh().catch(fail); }, 3000);
}
start();
