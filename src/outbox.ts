import { checkDate } from './dates.ts';
import { log, sha } from './privacy.ts';
import type { Store } from './store.ts';
import { TmsError, type TmsClient, type TmsState } from './tms.ts';
import type { Action, Address, Booking, OutboxItem, Shipment, TimelineEvent } from './types.ts';

export type WriteResult = { state: 'done'; tms: TmsState | null } | { state: 'pending' } | { state: 'rejected'; code: string };

export function addEvent(store: Store, s: Shipment, type: string, detail: string, actor: TimelineEvent['actor'], at = new Date().toISOString()) {
  s.timeline.push({ at, type, detail, actor });
  store.save('shipment', s.key, s);
}

/** Seconds between read-backs after a replaced write: a request that timed out here can still be on its way. */
const RECHECK_AFTER = [30, 120, 600];
const later = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();

/**
 * The only path to a TMS write. Three layers stop a double booking:
 *  1. `applied` on the shipment: an outcome the TMS already holds is never sent again.
 *  2. the intent, with its idempotency key, is durable before the first request leaves.
 *  3. every retry, including after a restart, reuses that key, so a write whose response was lost is deduplicated by the TMS.
 * The key contains the payload hash because the TMS ignores a changed payload under a used key.
 */
export class Outbox {
  private store: Store; private client: (tenant: string) => TmsClient | null;
  private inFlight = new Set<string>();
  constructor(store: Store, client: (tenant: string) => TmsClient | null) { this.store = store; this.client = client; }

  static alreadyApplied(s: Shipment, action: Action, payload: Record<string, unknown>): boolean {
    const a = s.applied;
    if (action === 'reattempt') return a.booking?.date === payload.date && a.booking?.slot === payload.slot;
    if (action === 'address') return !!a.address && a.address.line1 === payload.line1 && (a.address.landmark ?? '') === (payload.landmark ?? '') && a.address.pincode === payload.pincode;
    if (action === 'payment-mode') return !!a.prepaid;
    if (action === 'rto') return !!a.rto;
    return !!a.optOut;
  }

  async write(s: Shipment, conversationId: string | null, action: Action, payload: Record<string, unknown>, actor: 'agent' | 'ops'): Promise<WriteResult> {
    if (Outbox.alreadyApplied(s, action, payload)) return { state: 'done', tms: null };
    const hash = sha(JSON.stringify(payload)).slice(0, 12);
    // An unfinished identical write is resumed under its own key instead of being issued twice.
    let item = this.store.all('outbox').find((o) => o.shipmentKey === s.key && o.action === action && o.state === 'pending' && sha(JSON.stringify(o.payload)).slice(0, 12) === hash);
    if (!item) {
      // A newer decision replaces an older one of the same kind that never got through.
      for (const o of this.store.all('outbox')) if (o.shipmentKey === s.key && o.state === 'pending' && (o.action === action || (action === 'rto' && o.action === 'reattempt') || (action === 'reattempt' && o.action === 'rto'))) { o.state = 'rejected'; o.error = 'SUPERSEDED'; if (o.attempts) o.recheck = { left: RECHECK_AFTER.length, at: later(RECHECK_AFTER[0]) }; this.store.save('outbox', o.id, o); }
      item = { id: `${s.awb}:${action}:${s.seq++}:${hash}`, shipmentKey: s.key, conversationId, action, payload, state: 'pending', attempts: 0, createdAt: new Date().toISOString(), actor };
      this.store.save('outbox', item.id, item);
      this.store.save('shipment', s.key, s);
    }
    return this.send(item, s);
  }

  /**
   * A write that waited out an outage. If its slot is over by now, sending it would book a visit in the past, but it may
   * also have landed long ago with only the answer lost. So the TMS is asked first.
   */
  async resume(item: OutboxItem, s: Shipment, now: Date, once = false): Promise<WriteResult> {
    const b = item.payload as unknown as Booking, client = this.client(s.tenant);
    if (item.action !== 'reattempt' || !client || !checkDate(b.date, b.slot, now)) return this.send(item, s, once);
    if (this.inFlight.has(item.id)) return { state: 'pending' };
    let tms: TmsState;
    try { tms = await client.shipment(s.awb, once); } catch { return { state: 'pending' }; }
    if (tms?.next_attempt?.date === b.date && tms.next_attempt.slot === b.slot) { this.finish(item, s, tms); return { state: 'done', tms }; }
    item.state = 'rejected'; item.error = 'SLOT_PASSED';
    this.store.save('outbox', item.id, item);
    addEvent(this.store, s, 'WRITE_REJECTED', 'reattempt: the slot passed while the TMS was down', 'system');
    return { state: 'rejected', code: 'SLOT_PASSED' };
  }
  /** Does the TMS hold the replaced choice instead of the newer one? Anything else it holds was put there by somebody else, and is left alone. */
  private landedLast(old: OutboxItem, s: Shipment, tms: TmsState): Action | null {
    const p = old.payload as Record<string, string>, b = tms.next_attempt, returned = tms.status === 'RTO_CONFIRMED';
    if (old.action === 'reattempt' && b?.date === p.date && b.slot === p.slot && !returned) return s.applied.rto ? 'rto' : s.applied.booking && (s.applied.booking.date !== p.date || s.applied.booking.slot !== p.slot) ? 'reattempt' : null;
    if (old.action === 'rto' && returned && s.applied.booking && !s.applied.rto) return 'reattempt';
    const a = tms.address, now = s.applied.address, same = (x: Partial<Address>) => x.line1 === p.line1 && (x.landmark ?? '') === (p.landmark ?? '') && x.pincode === p.pincode;
    return old.action === 'address' && a && now && same(a) && !same(now) ? 'address' : null;
  }
  /** Reads the TMS after a write was replaced. If the old one landed last, the customer's latest choice is sent again under a new key. Throws when the TMS does not answer. */
  async readBack(old: OutboxItem, s: Shipment, now: Date): Promise<void> {
    const client = this.client(s.tenant), mine = this.store.all('outbox').filter((o) => o.shipmentKey === s.key); if (!old.recheck || !client) return;
    if (mine.some((o) => o.state === 'pending')) { old.recheck.at = later(RECHECK_AFTER[0]); return this.store.save('outbox', old.id, old); } // the newer one comes first
    const action = this.landedLast(old, s, await client.shipment(s.awb, true)), left = old.recheck.left - 1;
    old.recheck = left > 0 ? { left, at: later(RECHECK_AFTER[RECHECK_AFTER.length - left]) } : undefined; this.store.save('outbox', old.id, old);
    const right = action && mine.filter((o) => o.action === action && o.state === 'done').sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1); if (!right) return;
    addEvent(this.store, s, 'LATE_WRITE_CORRECTED', `${old.action}: an older choice reached the TMS last, so the latest one is sent again`, 'system');
    const item: OutboxItem = { id: `${s.awb}:${right.action}:${s.seq++}:${sha(JSON.stringify(right.payload)).slice(0, 12)}`, shipmentKey: s.key, conversationId: old.conversationId, action: right.action, payload: right.payload, state: 'pending', attempts: 0, createdAt: new Date().toISOString(), actor: right.actor, repair: true };
    this.store.save('outbox', item.id, item); this.store.save('shipment', s.key, s);
    await this.resume(item, s, now, true);
  }
  private finish(item: OutboxItem, s: Shipment, tms: TmsState) {
    this.apply(s, item, tms); // together with the next line in one save: a crash between them would book again
    item.state = 'done'; item.error = undefined;
    this.store.save('outbox', item.id, item);
  }

  async send(item: OutboxItem, s: Shipment, once = false): Promise<WriteResult> {
    const client = this.client(s.tenant);
    if (!client || this.inFlight.has(item.id)) return { state: 'pending' };
    this.inFlight.add(item.id);
    try {
      item.attempts++;
      this.store.save('outbox', item.id, item);
      await this.store.flush();
      const tms = await client.write(s.awb, item.action, item.payload, item.id, once);
      this.finish(item, s, tms);
      return { state: 'done', tms };
    } catch (e) {
      const err = e instanceof TmsError ? e : new TmsError(0, 'INTERNAL', (e as Error).message, true);
      const news = item.error !== err.code || !err.transient; // a long outage is one line in the timeline, not one per retry
      item.error = err.code;
      if (!err.transient) item.state = 'rejected';
      this.store.save('outbox', item.id, item);
      if (err.code === 'OPTED_OUT') s.applied.optOut = true;
      if (news) addEvent(this.store, s, err.transient ? 'WRITE_DELAYED' : 'WRITE_REJECTED', `${item.action}: ${err.code}`, 'system');
      log('outbox.' + item.state, { action: item.action, awb: s.awb, code: err.code, attempts: item.attempts });
      return err.transient ? { state: 'pending' } : { state: 'rejected', code: err.code };
    } finally { this.inFlight.delete(item.id); }
  }

  private apply(s: Shipment, item: OutboxItem, tms: TmsState) {
    const p = item.payload as Record<string, string>;
    const by = item.actor;
    if (item.action === 'reattempt') { s.applied.booking = { date: p.date, slot: p.slot as Booking['slot'] }; s.applied.rto = false; addEvent(this.store, s, 'REATTEMPT_SCHEDULED', `${p.date} ${p.slot}`, by); }
    if (item.action === 'address') { s.address = { line1: p.line1, landmark: p.landmark || undefined, city: p.city, pincode: p.pincode } as Address; s.applied.address = s.address; addEvent(this.store, s, 'ADDRESS_UPDATED', `${p.line1}, ${p.pincode}`, by); }
    if (item.action === 'payment-mode') { s.applied.prepaid = tms?.payment_link || 'requested'; s.paymentMode = tms?.payment_mode || 'PREPAID_PENDING'; addEvent(this.store, s, 'PAYMENT_LINK_SENT', 'Switched to online payment', by); }
    if (item.action === 'rto') { s.applied.rto = true; s.applied.booking = undefined; addEvent(this.store, s, 'RTO_CONFIRMED', p.reason, by); }
    if (item.action === 'opt-out') { s.applied.optOut = true; addEvent(this.store, s, 'CUSTOMER_OPTED_OUT', 'No further messages', by); }
    if (item.action === 'reattempt' || item.action === 'rto') s.open = false;
    this.store.save('shipment', s.key, s);
  }
}
