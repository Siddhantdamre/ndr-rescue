import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { brotliCompress, constants as zlib } from 'node:zlib';
import express, { type NextFunction, type Request, type Response } from 'express';
import { cash, changeFor } from './change.ts';
import { findPlaces } from './places.ts';
import { findRoute, readPoint } from './routes.ts';
import { metresApart } from '../public/pluscode.js';
import { config, DEV_SECRET, TEST_PASSWORD } from './config.ts';
import { bookableSlots, istDate } from './dates.ts';
import { courierNotes, LANGS, NOTE_GROUPS, NOTES, noteLines, pinLink, QUESTION_GROUPS, QUESTIONS, TOP_NOTES, TOP_QUESTIONS } from './doorstep.ts';
import { doorWord, showWord } from './doorword.ts';
import { locate } from './geo.ts';
import { fromSource, inr, metrics, practised, RESCUED, viewOf } from './metrics.ts';
import { cityFor } from './nlu.ts';
import { canCheck, checked, checkPlanned } from './check.ts';
import { warn } from './outside.ts';
import { type Form, Phone, signed } from './phone.ts';
import { saysStop } from './nlu.ts';
import { hmac, log } from './privacy.ts';
import { keepAwake, Service } from './service.ts';
import { StoreError } from './store.ts';
import { TmsError } from './tms.ts';
import type { Conversation, Message, Pending, Shipment } from './types.ts';

const SESSION_HOURS = 12;
const same = (a: string, b: string) => timingSafeEqual(Buffer.from(hmac(a)), Buffer.from(hmac(b)));
/** Search by AWB, name, pincode or city, the four things a desk has in hand. */
const finds = (s: Shipment, needle: string) => s.awb.toLowerCase().includes(needle) || s.customer.name.toLowerCase().includes(needle) || s.address.pincode === needle || s.address.city.toLowerCase() === needle;
class HttpError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

/** Fixed-window counter per caller (or per `who`), enough to stop a script from burning the shared TMS quota. `always` lets a request through that may never be refused: a customer's STOP. `full` answers in place of a 429. */
function throttle(max: number, seconds: number, who: (req: Request) => string = (req) => req.ip ?? '', always: (req: Request) => boolean = () => false, full?: (req: Request, res: Response, first: boolean) => void) {
  const hits = new Map<string, { n: number; until: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now(), k = who(req);
    if (hits.size > 5000) for (const [key, h] of hits) if (h.until < now) hits.delete(key);
    const h = hits.get(k);
    if (!h || h.until < now) hits.set(k, { n: 1, until: now + seconds * 1000 });
    else if (++h.n > max && !always(req)) { if (full) return full(req, res, h.n === max + 1); throw new HttpError(429, 'Too many requests. Please wait a moment.'); }
    next();
  };
}

export function createApp(svc: Service, holdMs = 25_000) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  // Only the desk, the world map and their map worker (which follows its own policy, not the page's) may load map tiles, and only from the tile hosts.
  const TILES = 'https://tiles.openfreemap.org', WORLD = `${TILES} https://s3.amazonaws.com/elevation-tiles-prod/ https://tiles.maps.eox.at`, HOMES = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com';
  // The desk may reach the street tiles only. Hills and satellite pictures are for the world map and the worker both maps share.
  const hosts = (path: string) => (path === '/earth-tiles.js' ? `${HOMES} ${TILES}` : /^\/(earth(?:\.html)?|vendor\/maplibre-gl-worker\.mjs)$/.test(path) ? WORLD : /^\/ops\/?$/.test(path) ? TILES : null);
  // Any shop may show the chat, and the map it opens, inside its own page. Whoever can show a chat already holds its secret link. The desk is never framed by others.
  const framed = (path: string) => (/^\/(c\/[^/]+|earth(\.html)?)$/.test(path) ? `'self' ${config.embedSites}` : "'self'");
  const csp = (maps: string | null, path: string) => `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:${maps ? ` blob: ${maps}; connect-src 'self' ${maps}; worker-src 'self' blob:` : ''}; frame-ancestors ${framed(path)}; base-uri 'none'; object-src 'none'; form-action 'self'`;
  app.use((_req, res, next) => {
    res.set({ 'content-security-policy': csp(hosts(_req.path), _req.path), 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'permissions-policy': 'camera=(), geolocation=(self), microphone=(self)' });
    if (_req.secure) res.set('strict-transport-security', 'max-age=15552000');
    next();
  });
  const str = (v: unknown, name: string, max = 2000) => { if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `"${name}" must be a non-empty string`); if (v.length > max) throw new HttpError(400, `"${name}" is too long; the limit is ${max} characters`); return v; };
  const texts = (ms: Message[]) => ({ messages: ms.map((m) => ({ text: m.text })) });

  // Just woken: pages open at once, and anything that needs the saved data waits for it instead of failing.
  app.use(['/api', '/healthz'], async (_req, res, next) => {
    if (svc.loaded || !svc.begun) return next();
    let timer: NodeJS.Timeout | undefined; await Promise.race([svc.init(), new Promise((r) => { timer = setTimeout(r, holdMs); })]); clearTimeout(timer);
    if (svc.loaded) return next(); res.set('retry-after', '5').status(503).json({ ok: false, error: 'We are starting up. Please try again in a few seconds.' });
  });
  // A database outage keeps this green: a restart would lose the changes still waiting in memory. `unsaved` shows it instead.
  app.get('/healthz', (_req, res) => { const ok = !svc.store.superseded; res.status(ok ? 200 : 503).json({ ok, store: svc.store.durable, unsaved: svc.store.unsaved, databaseFailingSince: svc.store.failingSince, evalHooks: config.evalHooks, model: config.anthropicKey ? config.llmModel : null, lastPollAt: svc.sync.lastPollAt, lastError: svc.sync.lastError, weather: svc.outside.weather, alerts: svc.outside.official, openPages: svc.hub.listeners }); });

  // During a deploy the old server hands over to the new one and must not answer from old data.
  app.use('/api', (_req, res, next) => { if (!svc.store.superseded) return next(); res.set('retry-after', '5').status(503).json({ error: 'We are updating. Please try again in a few seconds.' }); });

  // ---- test hooks used by the automated judges
  if (config.evalHooks) {
    app.post('/api/eval/conversations', async (req, res) => {
      const awb = str(req.body?.awb, 'awb', 64), key = str(req.body?.tms_api_key, 'tms_api_key', 200).trim();
      if (!/^[\x21-\x7e]+$/.test(key)) throw new HttpError(400, '"tms_api_key" has characters a key cannot have');
      const c = await svc.startEval(awb, key);
      if (!c) throw new HttpError(404, 'No NDR for this awb');
      res.json({ conversation_id: c.id, ...texts(c.messages.filter((m) => m.from === 'agent')) });
    });
    app.post('/api/eval/conversations/:id/messages', async (req, res) => {
      const c = svc.store.get('conversation', req.params.id);
      if (!c || c.source !== 'eval') throw new HttpError(404, 'Unknown conversation');
      res.json(texts(await svc.agent.receive(c.id, str(req.body?.text, 'text'))));
    });
  }

  app.post('/api/webhooks/tms', throttle(60, 60), (req, res) => {
    const awb = req.body?.awb ?? req.body?.data?.awb ?? req.body?.ndr?.awb;
    res.status(202).json({ ok: true });
    if (typeof awb === 'string' && /^[A-Z0-9]{6,40}$/.test(awb)) svc.nudge(awb).catch((e: Error) => log('webhook.failed', { message: e.message }));
  });

  // ---- customers without WhatsApp or internet: SMS, and phone calls with keys (phone.ts). Every request must carry the provider's signature.
  if (config.phoneAuthToken) {
    const phone = new Phone(svc.agent, () => svc.store.all('conversation')), from = (req: Request) => String(req.body?.From ?? '');
    const door = [express.urlencoded({ extended: false, limit: '16kb', parameterLimit: 100 }), (req: Request, _res: Response, next: NextFunction) => {
      const form = req.body as Form | undefined; if (!form || Object.values(form).some((v) => typeof v !== 'string') || !signed(config.phoneAuthToken, config.publicUrl + req.originalUrl, form, req.get('x-twilio-signature') ?? '')) throw new HttpError(403, 'Not signed by the phone provider'); next();
    }, throttle(30, 60, from, (req) => phone.stops(req.body as Form), (req, res, first) => { res.type('text/xml').send(phone.slow(req.body as Form, first)); })];
    app.post('/api/phone/sms', ...door, async (req, res) => { res.type('text/xml').send(await phone.sms(req.body as Form)); });
    app.post('/api/phone/call', ...door, async (req, res) => { res.type('text/xml').send(await phone.call(req.body as Form, typeof req.query.at === 'string' ? req.query.at : undefined)); });
  }

  /** Keeps a line open to a page. When all lines are taken the page simply keeps asking. */
  const listen = (room: string, req: Request, res: Response) => { if (!svc.hub.join(room, req, res)) res.set('retry-after', '60').status(503).json({ error: 'Too many open pages' }); };

  // ---- customer: the unguessable token in the link is the credential
  // Links stay behind in old messages, browsers and shared phones. Once a parcel is long settled, its link opens nothing.
  const fresh = (c: Conversation) => { const last = Date.parse([c.createdAt, c.lastAgentAt, c.lastCustomerAt ?? ''].sort().at(-1)!); if (config.linkDays && ['resolved', 'closed', 'opted_out'].includes(c.status) && Date.now() - last > config.linkDays * 86_400_000) throw new HttpError(410, 'This chat has ended and its link no longer opens'); return c; };
  const byToken = (req: Request): Conversation => { const c = svc.store.all('conversation').find((x) => x.token === req.params.token); if (!c) throw new HttpError(404, 'This chat link is not valid'); return fresh(c); };
  app.post('/api/demo', throttle(8, 60), async (req, res) => {
    const reason = str(req.body?.reason, 'reason', 40), language = str(req.body?.language, 'language', 12);
    if (!['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'FUTURE_DELIVERY_REQUESTED', 'CUSTOMER_REFUSED', 'COD_NOT_READY'].includes(reason) || !['en', 'hi', 'hinglish', 'ta'].includes(language)) throw new HttpError(400, 'Unknown reason or language');
    const c = await svc.startDemo(reason, language, 'Demo Customer');
    res.json({ url: `/c/${c.token}` });
  });
  const wordFor = (c: Conversation, lang: Conversation['lang']) => { const w = c.status === 'opted_out' ? null : doorWord(svc.agent.shipmentOf(c)); return w && showWord(w, lang); };
  /** Where the map opens when a customer shows their door: the area of the pincode, never the address. */
  const near = (s: Shipment) => { const at = locate((s.applied.address as Shipment['address']) ?? s.address); return at && { lat: at.lat, lon: at.lon, zoom: at.exact ? 15.2 : 12.5 }; };
  // Everything a customer can tell the courier or ask, in one language. It holds no personal data, so it may be cached.
  app.get('/api/words', (req, res) => {
    const l = LANGS.find((x) => x === req.query.lang) ?? 'en', list = (groups: typeof NOTE_GROUPS, items: { group: string; text: string }[]) => groups.map((g) => ({ name: g.name[l], items: items.filter((x) => x.group === g.id).map((x) => x.text) }));
    res.set('cache-control', 'public, max-age=3600').json({ tell: list(NOTE_GROUPS, NOTES.map((n) => ({ group: n.group, text: n.label[l] }))), ask: list(QUESTION_GROUPS, QUESTIONS.map((q) => ({ group: q.group, text: q.ask[l] }))), first: { tell: TOP_NOTES.map((id) => NOTES.find((n) => n.id === id)!.label[l]), ask: TOP_QUESTIONS.map((id) => QUESTIONS.find((q) => q.id === id)!.ask[l]) } });
  });
  /** Bad weather at the time they chose, or are about to confirm. It is shown beside the booking and changes nothing. */
  const outside = (c: Conversation, s: Shipment) => {
    const b = c.pending?.booking ?? s.applied.booking; if (!b || c.source === 'eval' || c.status === 'opted_out' || s.applied.rto) return null;
    const d = svc.outside.danger(s.applied.address ?? s.address, b); return d && warn(d, c.lang);
  };
  app.get('/api/chat/:token/stream', throttle(60, 60, (req) => byToken(req).id), (req, res) => listen('chat:' + byToken(req).id, req, res));
  app.get('/api/chat/:token', (req, res) => {
    const c = byToken(req);
    const s = svc.agent.shipmentOf(c), k = checked(c, s);
    res.json({ check: k && { at: k.at, answer: k.answer }, checkAt: checkPlanned(c, s, new Date()), skip: c.source === 'demo' && canCheck(c, s), practice: practised(c), weather: outside(c, svc.agent.shipmentOf(c)), brand: c.brand, lang: c.lang, voice: c.voice, optedOut: c.status === 'opted_out', withDesk: c.status === 'human', status: c.status, outcome: c.outcome, booking: svc.agent.shipmentOf(c).applied.booking ?? null, doorWord: wordFor(c, c.lang), change: changeFor(svc.agent.shipmentOf(c), c), notes: noteLines(c), near: near(svc.agent.shipmentOf(c)), disputed: c.account?.verdict === 'disputes' || c.visit?.answer === 'no', choices: svc.agent.choices(c), order: (({ awb, item, codAmount, paymentMode }) => ({ awb, item, amount: codAmount, cod: paymentMode === 'COD' }))(svc.agent.shipmentOf(c)), messages: c.messages });
  });
  // Counted per chat, because thousands of customers on one mobile network can share an address.
  const perChat = (req: Request) => byToken(req).id;
  /** Once stopped, a chat stays stopped, so this opens the way for one message and not for a flood. */
  const stops = (req: Request) => { const c = byToken(req), t = req.body?.text; return c.status !== 'opted_out' && typeof t === 'string' && t.length <= 1000 && saysStop(t, c.lang); };
  app.post('/api/chat/:token', throttle(40, 60, perChat, stops), async (req, res) => {
    const c = byToken(req);
    const replies = await svc.agent.receive(c.id, str(req.body?.text, 'text', 1000), req.body?.voice === true ? 'voice' : undefined);
    res.json({ replies });
  });
  app.post('/api/chat/:token/voice', throttle(40, 60, perChat), async (req, res) => {
    await svc.agent.voiceStatus(byToken(req), req.body?.status === 'answered' ? 'answered' : 'missed');
    res.json({ ok: true });
  });

  /** The demo cannot wait for the day of the visit, so it may ask that question now. Real deliveries are asked by the clock. */
  app.post('/api/chat/:token/check', throttle(10, 60, perChat), async (req, res) => {
    const c = byToken(req); if (c.source !== 'demo') throw new HttpError(404, 'Not found'); if (!(await svc.agent.checkVisit(c, false))) throw new HttpError(409, 'There is no booked visit to check'); res.json({ ok: true });
  });

  // ---- the card for whoever is at home: a mother, a neighbour, the guard. It shows the visit and nothing else: no chat, no address, no name.
  app.post('/api/chat/:token/home', throttle(10, 60, perChat), async (req, res) => {
    const c = byToken(req); if (!svc.agent.shipmentOf(c).applied.booking) throw new HttpError(409, 'No delivery time is booked yet');
    if (!c.home) { c.home = randomBytes(12).toString('base64url'); svc.store.save('conversation', c.id, c); await svc.store.flush(); } res.json({ url: `/h/${c.home}` });
  });
  const byCard = (req: Request): Conversation => { const c = svc.store.all('conversation').find((x) => x.home && x.home === req.params.card); if (!c) throw new HttpError(404, 'This card is not valid'); return fresh(c); };
  app.get('/api/home/:card/stream', throttle(60, 60, (req) => byCard(req).id), (req, res) => listen('chat:' + byCard(req).id, req, res));
  app.get('/api/home/:card', (req, res) => {
    const c = byCard(req), s = svc.agent.shipmentOf(c), lang = LANGS.find((l) => l === req.query.lang) ?? c.lang, as = { ...c, lang, pin: undefined }, b = s.applied.booking, planned = !!b && b.date >= istDate(new Date()) && !s.applied.rto && c.status !== 'opted_out';
    res.set('cache-control', 'no-store').json({ lang, brand: c.brand, practice: practised(c), planned, ...(planned ? { item: s.item, awb: s.awb, booking: b, doorWord: wordFor(c, lang), cash: cash(s, c) ? s.codAmount : 0, change: changeFor(s, c), notes: noteLines(as), weather: outside(as, s) } : {}) });
  });

  // ---- ops console
  const session = (user: string, expires: number) => `${Buffer.from(user).toString('base64url')}.${expires}.${hmac(`session:${user}:${expires}:${config.opsPassword}`)}`;
  /** Sessions ended by signing out, until they would have ended by themselves. Kept in the database, so a restart does not revive them. */
  const ended = (): Record<string, number> => { const all = JSON.parse(svc.store.get('meta', 'signed_out')?.value ?? '{}') as Record<string, number>; return Object.fromEntries(Object.entries(all).filter(([, until]) => until > Date.now())); };
  const userOf = (req: Request): string | null => {
    const raw = /(?:^|;\s*)ops=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    const [u, exp, sig] = (raw ?? '').split('.');
    if (!u || !exp || !sig || Number(exp) < Date.now()) return null;
    const user = Buffer.from(u, 'base64url').toString();
    return same(sig, hmac(`session:${user}:${exp}:${config.opsPassword}`)) && !ended()[sig.slice(0, 32)] ? user : null;
  };
  app.get('/api/login', (req, res) => { res.json({ signedIn: !!userOf(req), ...(config.opsPassword.trim() === TEST_PASSWORD ? { user: config.opsUser, password: TEST_PASSWORD } : {}) }); });
  app.post('/api/login', throttle(10, 60), (req, res) => {
    // Copying a login often adds a space at either end, and phones capitalise the first letter of an email.
    const user = str(req.body?.user, 'user', 100).trim().toLowerCase(), known = same(user, config.opsUser.trim().toLowerCase());
    const ok = known && same(str(req.body?.password, 'password', 200).trim(), config.opsPassword.trim());
    if (!ok) log('login.failed', { knownEmail: known });
    if (!ok) throw new HttpError(401, 'Wrong email or password');
    log('login.ok');
    res.cookie('ops', session(user, Date.now() + SESSION_HOURS * 3_600_000), { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: SESSION_HOURS * 3_600_000 });
    res.json({ user });
  });
  app.post('/api/logout', async (req, res) => {
    if (userOf(req)) { const [, exp, sig] = /(?:^|;\s*)ops=([^;]+)/.exec(req.headers.cookie!)![1].split('.'); svc.store.save('meta', 'signed_out', { id: 'signed_out', value: JSON.stringify({ ...ended(), [sig.slice(0, 32)]: Number(exp) }) }); await svc.store.flush(); }
    res.clearCookie('ops'); res.json({ ok: true });
  });

  const ops = express.Router();
  ops.use((req, res, next) => { const u = userOf(req); if (!u) throw new HttpError(401, 'Please sign in'); res.locals.user = u; next(); });
  const conv = (req: Request) => { const c = svc.store.get('conversation', String(req.params.id)); if (!c) throw new HttpError(404, 'Unknown conversation'); return c; };

  const place = (s: Shipment) => ({ item: s.item, amount: s.codAmount, cod: s.paymentMode === 'COD', city: s.address.city, pincode: s.address.pincode });
  ops.get('/stream', (req, res) => listen('desk', req, res));
  ops.get('/metrics', (req, res) => { res.json(metrics(svc, String(req.query.source ?? 'pilot'))); });
  ops.get('/conversations', (req, res) => {
    const q = Object.fromEntries(Object.entries(req.query).map(([k, v]) => [k, String(v)])) as Record<string, string | undefined>;
    const needle = (q.q ?? '').trim().toLowerCase();
    const rows = svc.store.all('conversation').map((c) => ({ c, s: svc.agent.shipmentOf(c) })).filter(({ c, s }) =>
      fromSource(c, q.source || 'all') && (!q.status || c.status === q.status) && (!q.reason || c.reason === q.reason) &&
      (!q.lang || c.lang === q.lang) && (!q.brand || c.brand === q.brand) && (!q.outcome || c.outcome === q.outcome) && (!q.account || c.account?.verdict === q.account) && (!needle || finds(s, needle)));
    const last = (c: Conversation) => c.messages.at(-1)?.at ?? c.createdAt;
    const views = { urgent: 0, silent: 0, active: 0, done: 0 };
    for (const r of rows) views[viewOf(r.c)]++;
    const shown = q.view && q.view in views ? rows.filter((r) => viewOf(r.c) === q.view) : rows;
    // People who are waiting for a person: someone with a stranger at the door first, then complaints, then whoever has waited longest. Everything else: newest first.
    shown.sort((a, b) => q.view === 'urgent' ? Number(!!b.c.atDoor) - Number(!!a.c.atDoor) || Number(!!b.c.complaint) - Number(!!a.c.complaint) || (a.c.lastCustomerAt ?? '').localeCompare(b.c.lastCustomerAt ?? '') : last(b.c).localeCompare(last(a.c)));
    const words = (c: Conversation) => (q.view === 'urgent' ? c.messages.findLast((m) => m.from === 'customer') : c.messages.at(-1))?.text.replace(/\s+/g, ' ').slice(0, 110) ?? '';
    res.json({
      total: shown.length, views, brands: [...new Set(svc.store.all('conversation').map((c) => c.brand))].sort(),
      rows: shown.slice(0, 200).map(({ c, s }) => ({ id: c.id, awb: s.awb, name: s.customer.name, brand: c.brand, reason: c.reason, lang: c.lang, status: c.status, outcome: c.outcome, disputed: c.account?.verdict === 'disputes', source: c.source, practice: practised(c), check: checked(c, s), handoffReason: c.handoffReason ?? c.hub, complaint: !!c.complaint, atDoor: !!c.atDoor, wrote: c.status === 'human' && c.messages.at(-1)?.from === 'customer', ...place(s), at: q.view === 'urgent' ? c.lastCustomerAt ?? last(c) : last(c), last: words(c) })),
    });
  });
  ops.get('/conversations/:id', (req, res) => {
    const c = conv(req), s = svc.agent.shipmentOf(c);
    const { token, home: _home, ...rest } = c;
    res.json({ ...rest, check: checked(c, s), practice: practised(c), chatUrl: `/c/${token}`, costInr: inr(c), doorWord: wordFor(c, 'en'), sentNote: s.applied.booking ? svc.agent.sentNote(s) : '', change: changeFor(s, c), courierNotes: courierNotes(c), pinLink: c.pin ? pinLink(c.pin) : null, near: near(s), slots: bookableSlots(new Date()), pendingWrites: svc.store.all('outbox').filter((o) => o.shipmentKey === s.key && o.state === 'pending').length,
      shipment: { awb: s.awb, name: s.customer.name, phone: '••••••' + s.customer.phoneLast4, item: s.item, amount: s.codAmount, paymentMode: s.paymentMode, address: s.address, remark: s.remark, attemptNo: s.attemptNo, attemptedAt: s.attemptedAt, applied: s.applied, timeline: s.timeline } });
  });
  /** What the TMS says right now, next to what we believe. The first thing to open when a reschedule is disputed. */
  ops.get('/conversations/:id/tms', async (req, res) => { const s = svc.agent.shipmentOf(conv(req)); res.json(await svc.client(s.tenant)!.shipment(s.awb)); });
  const act = (path: string, fn: (c: Conversation, req: Request, user: string) => Promise<unknown>) => ops.post(`/conversations/:id/${path}`, async (req, res) => {
    try { await fn(conv(req), req, res.locals.user as string); } catch (e) { if ((e as Error).constructor !== Error) throw e; throw new HttpError(409, (e as Error).message); } // a plain Error is the agent saying no; anything else is a fault, and is logged
    res.json({ ok: true });
  });
  act('take', (c, _r, user) => svc.agent.take(c, user));
  act('release', (c) => svc.agent.release(c));
  act('close', (c) => svc.agent.close(c));
  act('say', (c, req) => svc.agent.humanSay(c, str(req.body?.text, 'text')));
  act('remind', (c) => svc.agent.remind(c));
  act('call', (c) => svc.agent.ring(c));
  act('outcome', async (c, req) => {
    const b = req.body ?? {}, p: Pending = {};
    if (b.type === 'reattempt') {
      if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || Number.isNaN(Date.parse(b.date)) || !['morning', 'afternoon', 'evening'].includes(b.slot)) throw new HttpError(400, 'Choose a date and slot');
      p.booking = { date: b.date, slot: b.slot };
    } else if (b.type === 'prepaid') p.prepaid = true;
    else if (b.type === 'address') {
      const line1 = str(b.line1, 'house and street', 200).trim(), pincode = String(b.pincode ?? '').trim();
      if (!line1) throw new HttpError(400, 'Enter the house number and street');
      if (!/^[1-9]\d{5}$/.test(pincode)) throw new HttpError(400, 'A pincode has 6 digits');
      const check = await svc.client(svc.agent.shipmentOf(c).tenant)!.pincode(pincode);
      if (!check.valid || !check.serviceable) throw new HttpError(400, `We do not deliver to ${pincode}`);
      p.address = { line1, landmark: String(b.landmark ?? '').trim().slice(0, 120) || undefined, city: cityFor(pincode, svc.agent.shipmentOf(c).address.city), pincode };
    } else if (b.type === 'rto') p.rto = { reason: 'desk_confirmed' };
    else throw new HttpError(400, 'Unknown outcome');
    return svc.agent.humanCommit(c, p);
  });
  /** Failed deliveries by pincode, for the map. Counts only: no names, no street addresses. */
  ops.get('/map', (req, res) => {
    const source = String(req.query.source ?? 'pilot'), places = new Map<string, NonNullable<ReturnType<typeof locate>> & { total: number; queue: number; urgent: number; rescued: number; disputed: number; reasons: Record<string, number> }>();
    let unplaced = 0;
    const add = (s: Shipment, c?: Conversation) => {
      const at = locate(s.address); if (!at) { unplaced++; return; }
      const p = places.get(at.key) ?? { ...at, total: 0, queue: 0, urgent: 0, rescued: 0, disputed: 0, reasons: {} }; places.set(at.key, p);
      p.total++; p.reasons[s.reason] = (p.reasons[s.reason] ?? 0) + 1; if (!c) p.queue++; else { if (viewOf(c) === 'urgent') p.urgent++; if (c.outcome && RESCUED.includes(c.outcome)) p.rescued++; if (c.account?.verdict === 'disputes') p.disputed++; }
    };
    for (const c of svc.store.all('conversation')) if (fromSource(c, source)) add(svc.agent.shipmentOf(c), c);
    for (const s of svc.store.all('shipment')) if (s.tenant === svc.liveTenant && s.open && !s.conversationId) add(s);
    res.json({ unplaced, places: [...places.values()].sort((a, b) => a.key.localeCompare(b.key)) });
  });
  ops.get('/queue', (req, res) => {
    const needle = String(req.query.q ?? '').toLowerCase();
    const open = svc.store.all('shipment').filter((s) => s.tenant === svc.liveTenant && s.open && !s.conversationId && (!req.query.reason || s.reason === req.query.reason) && (!req.query.brand || s.brand === req.query.brand) && (!needle || finds(s, needle)))
      .sort((a, b) => b.attemptedAt.localeCompare(a.attemptedAt));
    res.json({ total: open.length, rows: open.slice(0, 200).map((s) => ({ key: s.key, awb: s.awb, name: s.customer.name, brand: s.brand, reason: s.reason, remark: s.remark, attemptedAt: s.attemptedAt, attemptNo: s.attemptNo, ...place(s) })) });
  });
  ops.post('/queue/start', async (req, res) => {
    const s = svc.store.get('shipment', str(req.body?.key, 'key', 100));
    if (!s || s.tenant !== svc.liveTenant) throw new HttpError(404, 'Unknown shipment');
    res.json({ id: await svc.greet(s) });
  });
  // ---- what the app has learned: look at it, correct it, switch it off
  ops.get('/learning', (_req, res) => { res.json({ ...svc.agent.learn.view(), ask: svc.agent.learn.deskDue() }); });
  ops.post('/learning', async (req, res) => {
    if (!svc.agent.learn.change(str(req.body?.what, 'what', 20), String(req.body?.phrase ?? '').slice(0, 200))) throw new HttpError(400, 'Unknown change');
    await svc.store.flush(); res.json({ ok: true });
  });
  ops.post('/feedback', async (req, res) => { const g = req.body?.good; svc.agent.learn.deskSays(typeof g === 'boolean' ? g : null, String(req.body?.text ?? '')); await svc.store.flush(); res.json({ ok: true }); });
  let simulating = false;
  ops.post('/simulate', (_req, res) => {
    if (simulating) throw new HttpError(409, 'A simulation is already running');
    simulating = true;
    svc.simulate(8).catch((e: Error) => log('simulate.failed', { message: e.message })).finally(() => { simulating = false; });
    res.json({ ok: true });
  });
  app.use('/api/ops', ops);
  // ---- place search for the world map
  app.get('/api/places', throttle(40, 60), async (req, res) => {
    const q = str(req.query.q, 'q', 120);
    try { res.set('cache-control', 'public, max-age=86400').json({ places: await findPlaces(q, fetch, req.query.go === '1') }); } catch (e) { log('places.failed', { message: (e as Error).message }); res.set('cache-control', 'no-store').status(502).json({ error: 'Search isn’t answering. You can still type coordinates, like 28.61, 77.21.' }); }
  });

  app.get('/api/route', throttle(20, 60), async (req, res) => {
    const from = readPoint(str(req.query.from, 'from', 40)), to = readPoint(str(req.query.to, 'to', 40)); if (!from || !to) throw new HttpError(400, 'Choose two places on the map.');
    if (metresApart(from, to) > 500_000) throw new HttpError(422, 'That start is more than 500 km away. Choose one closer to the door.');
    let found; try { found = await findRoute(from, to); } catch (e) { log('route.failed', { message: (e as Error).message }); res.set('cache-control', 'no-store').status(502).json({ error: 'The route service isn’t answering. Please try again in a minute.' }); return; }
    if (!found) throw new HttpError(404, 'No road joins these two places.');
    res.set('cache-control', 'public, max-age=3600').json(found);
  });

  app.use('/api', () => { throw new HttpError(404, 'Not found'); });

  // ---- browser libraries, served from node_modules so the page needs no CDN and no build step
  const VENDOR: Record<string, string> = {
    ...Object.fromEntries(['maplibre-gl.mjs', 'maplibre-gl-shared.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css'].map((f) => [f, `maplibre-gl/dist/${f}`])), 'pmtiles.js': 'pmtiles/dist/pmtiles.js',
    'three.module.js': 'three/build/three.module.js', 'three.core.js': 'three/build/three.core.js',
    ...Object.fromEntries(['latin', 'devanagari', 'tamil'].map((s) => [`anek-${s}.woff2`, `@fontsource-variable/anek-${s}/files/anek-${s}-${s}-wght-normal.woff2`])),
  };
  const packed = new Map<string, Promise<Buffer>>();
  const load = (name: string, br: boolean) => {
    const key = `${name}:${br}`;
    if (!packed.has(key)) packed.set(key, readFile(new URL(`../node_modules/${VENDOR[name]}`, import.meta.url)).then((b) => (br ? promisify(brotliCompress)(b, { params: { [zlib.BROTLI_PARAM_QUALITY]: 9 } }) : b)));
    return packed.get(key)!;
  };
  app.get('/vendor/:name', async (req, res) => {
    const name = req.params.name; if (!Object.hasOwn(VENDOR, name)) throw new HttpError(404, 'Not found');
    const js = /\.m?js$/.test(name), css = name.endsWith('.css'), br = (js || css) && !!req.acceptsEncodings('br'), body = await load(name, br);
    res.set({ 'content-type': js ? 'text/javascript; charset=utf-8' : css ? 'text/css; charset=utf-8' : 'font/woff2', 'cache-control': 'public, max-age=604800', vary: 'accept-encoding', ...(br ? { 'content-encoding': 'br' } : {}) }).end(body);
  });

  // ---- pages
  const pub = fileURLToPath(new URL('../public', import.meta.url));
  app.use(express.static(pub, { extensions: ['html'] }));
  app.get('/c/:token', (_req, res) => { res.sendFile('chat.html', { root: pub }); });
  app.get('/h/:card', (_req, res) => { res.sendFile('home.html', { root: pub }); });
  app.use((_req, res) => { res.status(404).sendFile('index.html', { root: pub }); });

  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof TmsError) { res.status(err.transient ? 503 : err.status === 401 ? 401 : 502).json({ error: err.transient ? 'The TMS is not answering. Please try again.' : `TMS: ${err.message}` }); return; }
    if (err instanceof StoreError) { log('http.unsaved', { message: err.message }); res.set('retry-after', '5').status(503).json({ error: 'We could not save that. Please try again in a few seconds.' }); return; }
    const status = err.status && err.status < 500 ? err.status : 500;
    const ref = status === 500 ? randomBytes(4).toString('hex') : undefined;
    if (ref) log('http.error', { ref, message: err.message, stack: err.stack?.split('\n')[1]?.trim() });
    res.status(status).json({ error: status === 500 ? `Something went wrong (ref ${ref})` : err.message });
  });
  return app;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.env.NODE_ENV === 'production' && (config.appSecret === DEV_SECRET || config.appSecret.length < 16)) { console.error('APP_SECRET must be set in production: at least 16 characters, and not the one from the source code'); process.exit(1); }
  const svc = new Service();
  void svc.init();
  keepAwake(config.publicUrl, config.keepAwakeMinutes);
  const server = createApp(svc).listen(config.port, () => log('server.ready', { port: config.port, evalHooks: config.evalHooks, store: svc.store.durable }));
  let stopping = false;
  // Let running requests finish, save what is left, then leave. The host allows 30 seconds.
  const stop = async (code = 0) => {
    if (stopping) return; stopping = true;
    setTimeout(() => process.exit(1), 28_000).unref(); svc.hub.close();
    await Promise.race([new Promise((ok) => { server.close(ok); server.closeIdleConnections(); }), new Promise((ok) => setTimeout(ok, 6000))]);
    await svc.stop(); process.exit(code);
  };
  // Replaced by a newer server that then never took the traffic? Restart after a while and take over again.
  const halt = svc.store.onSuperseded; svc.store.onSuperseded = () => { halt(); setTimeout(() => process.exit(1), 180_000).unref(); };
  // One forgotten error must not take down every other chat. An unknown state is different: save, leave, and let the host start afresh.
  process.on('unhandledRejection', (e) => log('process.rejection', { message: (e as Error)?.message ?? String(e) }));
  process.on('uncaughtException', (e) => { log('process.exception', { message: e.message, stack: e.stack?.split('\n')[1]?.trim() ?? '' }); void stop(1); });
  process.on('SIGTERM', () => void stop()); process.on('SIGINT', () => void stop());
}
