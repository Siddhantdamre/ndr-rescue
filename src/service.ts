import { readFileSync } from 'node:fs';
import { Agent } from './agent.ts';
import { brandConfig, config } from './config.ts';
import { bookableSlots, inHours, istDate, weekday } from './dates.ts';
import { locate } from './geo.ts';
import { anthropicClient, type LlmClient } from './llm.ts';
import { Hub } from './live.ts';
import { addEvent, Outbox, type WriteResult } from './outbox.ts';
import { viewOf } from './metrics.ts';
import { checkDue } from './check.ts';
import { Outside } from './outside.ts';
import { log, open, phoneHash, seal, sha } from './privacy.ts';
import { PRACTICE, PracticeTms } from './practice.ts';
import { Store, StoreError } from './store.ts';
import { createSandboxTenant, TmsClient, TmsError, type RawNdr, type TmsOptions } from './tms.ts';
import type { Conversation, Lang, Reason, Shipment } from './types.ts';

const REASONS: Reason[] = ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'FUTURE_DELIVERY_REQUESTED', 'CUSTOMER_REFUSED', 'COD_NOT_READY'];
const LANGS: Record<string, Lang> = { en: 'en', hi: 'hi', hinglish: 'hinglish', ta: 'ta', english: 'en', hindi: 'hi', tamil: 'ta' };
const SANDBOX_BATCH = 60, SANDBOX_TRICKLE = 3;
const minutesSince = (iso: string, now: number) => (now - Date.parse(iso)) / 60_000;

/** The scripted customers say "tomorrow". When that is a Sunday nothing is delivered, so they ask for Monday instead. */
const RELATIVE: [number, RegExp, string][] = [[2, /day after tomorrow/i, 'Monday'], [1, /(?<!day after )tomorrow/i, 'Monday'], [2, /\bparso\b/i, 'somvaar'], [1, /\bkal\b/i, 'somvaar'], [1, /कल/, 'सोमवार'], [1, /நாளை/, 'திங்கட்கிழமை']];
export const workingDay = (text: string, now: Date) => RELATIVE.reduce((t, [days, word, monday]) => weekday(istDate(now, days)) === 0 ? t.replace(word, monday) : t, text);

export interface ServiceOptions { store?: Store; tms?: TmsOptions; llm?: LlmClient | null; now?: () => Date; ask?: typeof fetch }

/** Made-up customers for the desk during an outage: [failure, language, what they write]. "SLOT" taps the last time on offer. */
const WAITING: [string, string, ...string[]][] = [
  ['CUSTOMER_NOT_REACHABLE', 'en', 'Nobody called me and I was home all day. I want to talk to a person'], ['ADDRESS_ISSUE', 'hinglish', 'mujhe kisi insaan se baat karni hai'], ['COD_NOT_READY', 'hi', 'मुझे किसी व्यक्ति से बात करनी है'],
  ['CUSTOMER_REFUSED', 'en', 'The box was damaged. Let me talk to a person'], ['FUTURE_DELIVERY_REQUESTED', 'ta', 'ஒருவரிடம் பேச வேண்டும்'],
];
const FINISHED: [string, string, ...string[]][] = [['CUSTOMER_NOT_REACHABLE', 'hi', 'SLOT', 'SLOT', 'हाँ'], ['FUTURE_DELIVERY_REQUESTED', 'hinglish', 'SLOT', 'SLOT', 'haan'], ['CUSTOMER_NOT_REACHABLE', 'ta', 'SLOT', 'SLOT', 'ஆம்']];

const words = (v: unknown, other = '') => (typeof v === 'string' && v.trim() ? v : typeof v === 'number' ? String(v) : other);
/** Visits our own public address, so that the host counts a visitor. A failed visit is only logged; the next one comes soon. */
export function keepAwake(url: string, minutes: number, visit: typeof fetch = fetch): NodeJS.Timeout | null {
  if (!url.startsWith('http') || !(minutes > 0)) return null;
  return setInterval(() => { visit(url + '/healthz', { signal: AbortSignal.timeout(30_000) }).then(async (r) => { await r.arrayBuffer(); if (!r.ok) log('awake.refused', { status: r.status }); }).catch((e: Error) => log('awake.failed', { message: e.message })); }, minutes * 60_000).unref();
}
/** Owns the moving parts: tenants, NDR intake, outreach, reminders and the outbox worker. */
export class Service {
  readonly store: Store; readonly agent: Agent; readonly outbox: Outbox;
  readonly hub = new Hub(); readonly outside: Outside;
  liveTenant = ''; readonly practice: PracticeTms;
  sync = { lastPollAt: null as string | null, lastError: null as string | null, total: 0, lastWebhookAt: null as string | null };
  private clients = new Map<string, TmsClient>();
  private tmsOptions: TmsOptions;
  private timers: NodeJS.Timeout[] = [];
  private busy = new Set<string>();
  private nudging = new Set<string>();
  private starting = new Map<string, Promise<Conversation | null>>();
  private halted = false;
  private outboxRest = { until: 0, rounds: 0 };

  constructor(o: ServiceOptions = {}) {
    this.store = o.store ?? new Store({ databaseUrl: config.databaseUrl, sqlitePath: config.sqlitePath });
    this.tmsOptions = o.tms ?? {};
    this.practice = new PracticeTms(this.store, o.now);
    const client = (tenant: string) => this.client(tenant);
    this.outbox = new Outbox(this.store, client);
    this.agent = new Agent({ store: this.store, outbox: this.outbox, client, llm: o.llm === undefined ? anthropicClient() : o.llm, now: o.now });
    this.outside = new Outside(o.ask);
    this.store.onChange = (kind, id) => {
      const chat = kind === 'conversation' ? id : kind === 'shipment' ? this.store.get('shipment', id)?.conversationId : undefined;
      if (chat) this.hub.changed('chat:' + chat);
      if (kind !== 'meta' && kind !== 'tenant') this.hub.changed('desk');
    };
    this.outside.onNews = () => { this.hub.changed('desk'); for (const c of this.store.all('conversation')) this.hub.changed('chat:' + c.id); };
  }

  // ---------------------------------------------------------------- tenants
  /** One client, and so one rate limiter, per API key. */
  addTenant(key: string): string {
    const id = sha(key).slice(0, 12);
    if (!this.clients.has(id)) this.clients.set(id, new TmsClient(key, this.tmsOptions));
    if (!this.store.get('tenant', id)) this.store.save('tenant', id, { id, key: seal(key) });
    return id;
  }
  /** Judges and scripts that call the test hooks wait for the real result. Customers and the desk get an answer within seconds. */
  client(tenant: string): TmsClient | null { const c = this.clientOf(tenant); if (c) c.hurry = tenant === this.liveTenant; return c; }
  private clientOf(tenant: string): TmsClient | null {
    if (tenant === PRACTICE) return this.practice;
    const known = this.clients.get(tenant);
    if (known) return known;
    const saved = this.store.get('tenant', tenant);
    if (!saved) return null;
    try { this.addTenant(open(saved.key)); } catch { log('tenant.unreadable', { tenant }); return null; }
    return this.clients.get(tenant) ?? null;
  }

  // ---------------------------------------------------------------- intake
  /** Feeds from real systems have holes. Only the AWB is essential; everything else gets a plain value the chat can live with. */
  upsert(tenant: string, n: RawNdr): Shipment {
    if (typeof n?.awb !== 'string' || !n.awb) throw new Error('A delivery without an AWB');
    const key = `${tenant}:${n.awb}`;
    const old = this.store.get('shipment', key);
    // A shipment already being handled keeps its state; the feed only opens new ones.
    // One that comes back with a higher attempt number has failed again: the customer needs a new conversation.
    if (old && !(n.status !== 'closed' && Number(n.attempt_no) > old.attemptNo)) return old;
    if (old) {
      old.ndrId = words(n.ndr_id, old.ndrId); old.reason = REASONS.includes(n.reason_code as Reason) ? (n.reason_code as Reason) : 'CUSTOMER_NOT_REACHABLE'; old.remark = words(n.courier_remark); old.attemptNo = Number(n.attempt_no);
      old.attemptedAt = Number.isNaN(Date.parse(words(n.attempted_at))) ? new Date().toISOString() : n.attempted_at; old.paymentMode = words(n.payment_mode, old.paymentMode);
      old.open = true; old.conversationId = undefined; old.applied.booking = undefined; old.applied.rto = false;
      addEvent(this.store, old, 'DELIVERY_FAILED', `Attempt ${old.attemptNo}, ${old.reason}: ${old.remark}`, 'tms', old.attemptedAt);
      return old;
    }
    const phone = words(n.customer?.phone), city = words(n.address?.city), pincode = words(n.address?.pincode), attemptedAt = Number.isNaN(Date.parse(words(n.attempted_at))) ? new Date().toISOString() : n.attempted_at;
    const s: Shipment = {
      key, tenant, awb: n.awb, ndrId: words(n.ndr_id), brand: words(n.brand, 'the seller'), reason: REASONS.includes(n.reason_code as Reason) ? (n.reason_code as Reason) : 'CUSTOMER_NOT_REACHABLE',
      remark: words(n.courier_remark), attemptNo: Number(n.attempt_no) || 1, attemptedAt, paymentMode: words(n.payment_mode, 'COD'), codAmount: Number(n.cod_amount) || 0,
      item: words(n.items?.[0]?.name, 'order'),
      customer: { name: words(n.customer?.name, 'Customer'), phoneLast4: phone.slice(-4), phoneHash: phoneHash(phone || key), lang: LANGS[words(n.customer?.preferred_language).toLowerCase()] ?? null },
      address: { line1: words(n.address?.line1), landmark: words(n.address?.landmark) || undefined, city, pincode },
      visitArea: `${city} ${pincode.slice(0, 3)}`.trim(), open: n.status !== 'closed', applied: {}, seq: 0, timeline: [],
    };
    addEvent(this.store, s, 'DELIVERY_FAILED', `${words(n.reason_code, 'NO_REASON')}: ${words(n.courier_remark)}`, 'tms', attemptedAt);
    return s;
  }
  /**
   * Another tool, or the call centre, may have booked this parcel, sent it back or heard STOP, so its history is read before the first
   * message. The feed closes a booked or returned one, but goes on calling an opted-out one open.
   */
  private async hydrate(s: Shipment, settled: boolean, within?: number) {
    const t = await this.client(s.tenant)!.shipment(s.awb, false, within);
    if (settled) {
      if (t.next_attempt) s.applied.booking = { date: t.next_attempt.date, slot: t.next_attempt.slot as 'morning' };
      s.applied.rto = t.status === 'RTO_CONFIRMED';
    }
    if (t.opted_out) s.applied.optOut = true; // never the other way round: our own STOP may still be on its way there
    this.store.save('shipment', s.key, s);
  }

  /** The same start sent twice at once (a retry, a double click) is one start. */
  startEval(awb: string, key: string): Promise<Conversation | null> {
    const id = sha(`${key}:${awb}`), running = this.starting.get(id); if (running) return running;
    const job = this.startOnce(awb, key).finally(() => this.starting.delete(id));
    this.starting.set(id, job);
    return job;
  }
  private async startOnce(awb: string, key: string): Promise<Conversation | null> {
    const tenant = this.addTenant(key);
    const existing = this.store.get('shipment', `${tenant}:${awb}`);
    const previous = existing?.conversationId ? this.store.get('conversation', existing.conversationId) : undefined;
    // A retried start (nobody has spoken yet) returns the same conversation instead of messaging the customer twice.
    if (previous && !previous.lastCustomerAt) return previous;
    const raw = await this.client(tenant)!.ndrByAwb(awb);
    if (!raw) return null;
    const s = this.upsert(tenant, raw);
    // Only a start that got as far as a chat has read the history; one that failed half-way has not.
    if (!existing?.conversationId) {
      if (raw.status === 'closed') await this.hydrate(s, true);
      else await this.hydrate(s, false, 3000).catch((e: Error) => { if (!(e instanceof TmsError)) throw e; log('history.unread', { awb, message: e.message }); }); // a refused write would still tell us of a STOP
    }
    const c = this.agent.start(s, 'eval');
    await this.store.flush();
    return c;
  }

  /** Can a booking be finished in the client's system right now? */
  private saves() { const c = this.client(this.liveTenant); return !!c && !c.brokenSince; }
  /** Since when their system saves nothing, for the desk. */
  outage() { const since = this.liveTenant ? this.client(this.liveTenant)?.brokenSince : null; return since ? { since } : null; }
  private trial: string | null = null; private tried = false;
  /**
   * Finds out by itself whether their sandbox saves, with one made-up delivery, so that no visitor has to. Once at the start, then only
   * while something is wrong. Never with a key somebody gave us: that system may hold real parcels.
   */
  async probe() {
    if (config.tmsKey || !this.liveTenant) return;
    const live = this.client(this.liveTenant)!;
    if (!this.tried || live.brokenSince) try {
      if (!this.trial || live.failing('create')) this.trial = (await live.sandboxNdr({ reason_code: 'CUSTOMER_NOT_REACHABLE', language: 'en', customer_name: 'Connection Check' })).awb;
      await live.write(this.trial, 'reattempt', bookableSlots(new Date()).at(-1), 'check-' + this.trial, true); this.trial = null;
    } catch (e) { if (!(e instanceof TmsError)) throw e; log('sandbox.not_saving', { message: e.message }); }
    this.tried = true; if (this.outage()) await this.stock();
  }
  /** While nothing can be saved there, the desk still needs customers it can help to the end: practice ones, never counted as results. */
  private async stock() {
    const mine = this.store.all('conversation').filter((c) => c.shipmentKey.startsWith(PRACTICE + ':')), waiting = mine.filter((c) => viewOf(c) === 'urgent').length, todo = [...WAITING.slice(0, Math.max(0, WAITING.length - waiting)), ...(mine.some((c) => c.source === 'simulated' && c.status === 'resolved') ? [] : FINISHED)];
    for (const [reason_code, language, ...turns] of todo) {
      const c = this.agent.start(this.upsert(PRACTICE, await this.practice.sandboxNdr({ reason_code, language })), 'simulated');
      for (const t of turns) await this.agent.receive(c.id, t === 'SLOT' ? this.agent.choices(c).at(-1)!.text : t);
    }
    await this.store.flush();
  }
  async startDemo(reason: string, language: string, name: string): Promise<Conversation> {
    const wish = { reason_code: reason, language, customer_name: name }, live = this.saves() ? this.client(this.liveTenant) : null; let raw: RawNdr | null = null;
    if (live) try { raw = await live.sandboxNdr(wish); } catch (e) { if (!(e instanceof TmsError)) throw e; log('demo.practice', { message: e.message }); }
    const s = raw ? this.upsert(this.liveTenant, raw) : this.upsert(PRACTICE, await this.practice.sandboxNdr(wish));
    const c = this.agent.start(s, 'demo');
    await this.store.flush();
    return c;
  }

  // ---------------------------------------------------------------- background work
  /** False until the saved data is in memory. */
  loaded = false;
  get begun() { return !!this.loading; }
  private loading: Promise<void> | null = null;
  /** The database may be asleep, or restarting, when we start. Crashing would show every visitor an error, so we keep asking. */
  init(): Promise<void> { return (this.loading ??= this.load()); }
  private async load() {
    this.store.onSuperseded = () => this.halt();
    for (let tries = 0; !this.halted; tries++) {
      try { await this.store.init(); break; } catch (e) { log('db.not_ready', { message: (e as Error).message, tries: tries + 1 }); await new Promise((r) => setTimeout(r, Math.min(5000, 250 * 2 ** tries))); }
    }
    if (this.halted) return;
    this.loaded = true;
    if (!config.worker) return;
    void this.boot();
  }
  private async boot() {
    try {
      const saved = this.store.get('meta', 'live_tenant')?.value;
      if (config.tmsKey) this.liveTenant = this.addTenant(config.tmsKey);
      else if (saved && this.client(saved)) this.liveTenant = saved;
      else this.liveTenant = this.addTenant(await createSandboxTenant('ndr-rescue-pilot'));
      this.store.save('meta', 'live_tenant', { id: 'live_tenant', value: this.liveTenant });
      if (config.publicUrl.startsWith('https://')) this.client(this.liveTenant)!.registerWebhook(config.publicUrl + '/api/webhooks/tms').catch((e: Error) => log('webhook.register_failed', { message: e.message }));
    } catch (e) {
      this.sync.lastError = (e as Error).message;
      log('boot.retry', { message: (e as Error).message });
      this.timers.push(setTimeout(() => void this.boot(), 15_000));
      return;
    }
    if (this.halted) return;
    const every = (name: string, seconds: number, job: () => Promise<void>) => {
      const run = async () => {
        if (this.halted || this.busy.has(name)) return;
        this.busy.add(name);
        try { await job(); } catch (e) { log('worker.failed', { name, message: (e as Error).message }); if (name.startsWith('poll')) this.sync.lastError = (e as Error).message; }
        finally { this.busy.delete(name); }
      };
      void run();
      this.timers.push(setInterval(() => void run(), seconds * 1000));
    };
    every('poll', config.pollSeconds, async () => { try { await this.poll(false); } catch (e) { if (!(await this.renewSandbox(e))) throw e; } });
    every('outreach', 20, () => this.outreach());
    every('silence', 10, () => this.silence());
    every('checks', 60, () => this.checkVisits());
    every('probe', 300, () => this.probe());
    every('outbox', 15, () => this.drainOutbox(true));
    every('readback', 15, () => this.readBack());
    if (config.outside) {
      every('weather', 30, async () => { this.watchAreas(); await this.outside.readWeather(); });
      every('alerts', 300, () => this.outside.readAlerts([...new Set(this.expected().map((s) => locate(s.address)?.city).filter((c) => c !== undefined))]));
    }
    // The kick-off call warned that webhooks drop events and pages shift as NDRs close, so everything is re-read now and then.
    this.timers.push(setInterval(() => void this.poll(true).catch(() => {}), 45 * 60_000));
  }
  /** The sandbox was reset, so the key we made for ourselves is gone. Make a new one. A key somebody gave us is theirs to replace. */
  async renewSandbox(e: unknown, make = () => createSandboxTenant('ndr-rescue-pilot')): Promise<boolean> {
    if (config.tmsKey || !(e instanceof TmsError) || e.status !== 401) return false;
    this.liveTenant = this.addTenant(await make()); this.sync.total = 0;
    this.store.save('meta', 'live_tenant', { id: 'live_tenant', value: this.liveTenant });
    log('sandbox.renewed'); await this.poll(true); return true;
  }
  /** Parcels that a courier will still carry to a door: those with a chat that is not a judge's test. */
  expected(): Shipment[] {
    const today = istDate(new Date());
    return this.store.all('conversation').filter((c) => c.source !== 'eval' && c.status !== 'opted_out').map((c) => this.store.get('shipment', c.shipmentKey)!)
      .filter((s) => s && !s.applied.rto && !s.applied.optOut && (s.applied.booking ? s.applied.booking.date >= today : s.open));
  }
  /** The nearest bookings come first, because the number of areas is limited. */
  private watchAreas() { for (const s of this.expected().sort((a, b) => (a.applied.booking?.date ?? '9').localeCompare(b.applied.booking?.date ?? '9'))) this.outside.watch(s.address); }
  private halt() { this.halted = true; this.hub.close(); for (const t of this.timers) clearInterval(t); }
  async stop() { this.halt(); await this.store.close(); }

  /** New NDRs are appended to the last page, so routine polls read only the tail. The first poll reads everything. */
  async poll(full: boolean) {
    const page = full || !this.sync.total ? 1 : Math.max(1, Math.floor((this.sync.total - 1) / 50));
    for await (const p of this.client(this.liveTenant)!.openNdrs(page)) {
      // One unreadable delivery must not hide the ones after it.
      for (const n of p.data) try { this.upsert(this.liveTenant, n); } catch (e) { log('poll.skipped', { message: (e as Error).message }); }
      this.sync.total = p.total;
      this.sync.lastPollAt = new Date().toISOString();
      this.sync.lastError = null;
    }
  }
  /** The webhook carries no signature, so its body is only a hint: the NDR itself is read back from the TMS. */
  async nudge(awb: string) {
    this.sync.lastWebhookAt = new Date().toISOString();
    if (this.store.get('shipment', `${this.liveTenant}:${awb}`)?.open) return; // a closed one may have failed again
    // Anyone can call the webhook. It may not use the calls kept for customers, nor queue up ahead of the poll, which finds whatever is dropped here.
    if (this.nudging.has(awb) || this.nudging.size >= 3) return;
    this.nudging.add(awb);
    try { const raw = await this.client(this.liveTenant)?.ndrByAwb(awb, true); if (raw) this.upsert(this.liveTenant, raw); } finally { this.nudging.delete(awb); }
  }

  /** Newest failures first, pilot brands only, under a daily cap. */
  async outreach(now = new Date()) {
    if (inHours(config.quietHours, now)) return;
    const today = istDate(now);
    const all = this.store.all('conversation').filter((c) => c.source === 'live'), live = all.filter((c) => istDate(new Date(c.createdAt)) === today).length;
    // Nobody lives in our own sandbox, so after the first batch only a trickle goes out. Weeks of messages nobody can answer would bury the real chats on the desk.
    const cap = !config.tmsKey && all.length >= SANDBOX_BATCH ? Math.min(SANDBOX_TRICKLE, config.outreachDailyCap) : config.outreachDailyCap;
    const room = Math.min(20, cap - live, !config.tmsKey && all.length < SANDBOX_BATCH ? SANDBOX_BATCH - all.length : Infinity);
    if (room <= 0) return;
    const queue = this.store.all('shipment').filter((s) => s.tenant === this.liveTenant && s.open && !s.conversationId && brandConfig(s.brand).pilot)
      .sort((a, b) => b.attemptedAt.localeCompare(a.attemptedAt)).slice(0, room);
    for (const s of queue) try { await this.greet(s); } catch (e) {
      if (!(e instanceof TmsError)) throw e;
      log('outreach.waits', { awb: s.awb, code: e.code }); if (e.transient) return; // no message until we know they never said STOP; the next round asks again
      if (e.status === 404) { s.open = false; this.store.save('shipment', s.key, s); } // they no longer know this parcel
    }
  }
  /** The first message to a real customer: only after their history is read, and only one, however many ask for it at once. */
  async greet(s: Shipment): Promise<string> {
    if (!s.conversationId) await this.hydrate(s, !s.open, 10_000);
    return s.conversationId ?? this.contact(s).id;
  }
  contact(s: Shipment, source: Conversation['source'] = 'live'): Conversation {
    if (this.store.get('optout', s.customer.phoneHash)) s.applied.optOut = true;
    return this.agent.start(s, source);
  }

  /** Before each booked visit: is somebody at home, and is the cash ready? */
  async checkVisits(now = this.agent.now()) {
    if (inHours(config.quietHours, now)) return;
    for (const c of this.store.all('conversation')) try { if (c.status === 'resolved' && checkDue(c, this.agent.shipmentOf(c), now)) await this.agent.checkVisit(c); }
    catch (e) { if (e instanceof StoreError) throw e; log('check.skipped', { conversation: c.id, message: (e as Error).message }); }
  }
  /** Reminder, then a voice call on the customer page, then the desk. */
  async silence(now = Date.now()) {
    if (inHours(config.quietHours, new Date(now))) return;
    for (const c of this.store.all('conversation')) try {
      const quiet = minutesSince(c.lastAgentAt, now);
      if (c.status === 'needs_human' && c.voice === 'ringing' && quiet * 60 >= config.voiceRingSeconds) await this.agent.voiceStatus(c, 'missed'); // a call the desk placed
      if (!['waiting', 'active', 'confirming', 'awaiting_slot'].includes(c.status)) continue;
      if (c.lastCustomerAt && c.lastCustomerAt > c.lastAgentAt) continue;
      if (!c.reminderSent) { if (quiet >= config.reminderMinutes) await this.agent.remind(c); }
      else if (c.voice === 'none' && !c.noCalls) { if (quiet >= config.handoffMinutes) await this.agent.ring(c); }
      else if (c.voice === 'ringing' ? quiet * 60 >= config.voiceRingSeconds : quiet >= config.handoffMinutes) await this.agent.noReply(c);
    } catch (e) { if (e instanceof StoreError) throw e; log('silence.skipped', { conversation: c.id, message: (e as Error).message }); }
  }
  /**
   * `patient` is how the worker calls it. In a long outage every waiting write tried six times every 15 seconds would eat the
   * whole request limit, and then nothing else gets through: no new deliveries, no waiting customer. So each gets one try, three
   * failures in a row end the round, and the rounds move apart, up to two minutes. The first success brings them back together.
   */
  async drainOutbox(patient = false) {
    if (patient && Date.now() < this.outboxRest.until) return;
    // Least tried first, so that one write the TMS never likes cannot hold up the others.
    const pending = this.store.all('outbox').filter((o) => o.state === 'pending').sort((a, b) => (patient ? a.attempts - b.attempts : 0) || a.createdAt.localeCompare(b.createdAt));
    let failed = 0;
    for (const item of pending) try {
      const s = this.store.get('shipment', item.shipmentKey);
      if (!s || Date.now() - Date.parse(item.createdAt) < 10_000) continue; // the request that created it may still be trying
      const c = item.conversationId ? this.store.get('conversation', item.conversationId) : undefined;
      // In the conversation's own queue: a late retry of an old choice must never land after, or be written over, a newer one.
      const retry = async (): Promise<WriteResult | null> => { if (item.state !== 'pending') return null; const r = await this.outbox.resume(item, s, this.agent.now(), patient); if (c && !(item.repair && r.state === 'done')) await this.agent.settle(c, item.action, r); return r; };
      const result = await (c ? this.agent.exclusive(c.id, retry) : retry()); if (!result) continue; // replaced or finished while it waited its turn
      if (result.state !== 'pending') { failed = 0; this.outboxRest = { until: 0, rounds: 0 }; }
      else if (patient && ++failed >= 3) { const rounds = this.outboxRest.rounds + 1; this.outboxRest = { until: Date.now() + Math.min(120_000, 15_000 * 2 ** rounds), rounds }; log('outbox.resting', { waiting: pending.length, rounds }); break; }
    } catch (e) { if (e instanceof StoreError) throw e; log('outbox.skipped', { action: item.action, message: (e as Error).message }); } // one bad item must not hold up the bookings behind it
  }

  /** Closes the last gap a queue cannot: a request that timed out here, but reaches the TMS after the choice that replaced it. */
  async readBack() {
    for (const old of this.store.all('outbox')) if (old.recheck && Date.parse(old.recheck.at) <= Date.now()) try {
      const s = this.store.get('shipment', old.shipmentKey); if (!s) continue;
      const check = () => this.outbox.readBack(old, s, this.agent.now());
      await (old.conversationId ? this.agent.exclusive(old.conversationId, check) : check());
    } catch (e) { if (e instanceof StoreError) throw e; log('readback.later', { awb: this.store.get('shipment', old.shipmentKey)?.awb, message: (e as Error).message }); return; } // the TMS is not answering: the rest can wait too
  }

  // ---------------------------------------------------------------- demo traffic
  private samples: { reason_code: string; customer_turns: string[] }[] | null = null;
  /** Plays customers we wrote ourselves (the client's pilot conversations stay private) against open NDRs of our own sandbox, so the console has something to show. Always labelled "simulated". With a key somebody gave us the parcels may be real, so then only practice ones are used. */
  async simulate(count: number) {
    this.samples ??= JSON.parse(readFileSync(new URL('../eval/data/demo.json', import.meta.url), 'utf8'));
    const some = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)], free = !config.tmsKey && this.saves() ? this.store.all('shipment').filter((s) => s.tenant === this.liveTenant && s.open && !s.conversationId) : [];
    const picked = Array.from({ length: Math.min(count, free.length) }, () => free.splice(Math.floor(Math.random() * free.length), 1)[0]);
    // Nothing to play with, or nothing can be saved: the same customers, on practice deliveries.
    const one = async () => this.upsert(PRACTICE, await this.practice.sandboxNdr({ reason_code: some(this.samples!).reason_code, language: some(['en', 'hinglish', 'hi', 'ta']) }));
    if (!picked.length) for (let i = 0; i < count; i++) picked.push(await one());
    for (const waiting of picked) {
      if (waiting.conversationId) continue; // the agent wrote to them while the earlier ones were playing
      const s = waiting.tenant === PRACTICE || this.saves() ? waiting : await one(); // it may have broken while the earlier ones were playing
      const options = this.samples!.filter((x) => x.reason_code === s.reason && x.customer_turns.length); if (!options.length) continue;
      const turns = options[Math.floor(Math.random() * options.length)].customer_turns;
      const c = this.agent.start(s, 'simulated');
      for (const t of turns) { await new Promise((r) => setTimeout(r, 1200 + Math.random() * 1500)); await this.agent.receive(c.id, workingDay(t, this.agent.now())); }
    }
  }
}
