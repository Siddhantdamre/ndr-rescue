import { estimate, type GroupCount } from './audit.ts';
import { config } from './config.ts';
import { istDate, SLOTS } from './dates.ts';
import { tmsStats } from './tms.ts';
import { PRACTICE } from './practice.ts';
import type { Service } from './service.ts';
import type { Conversation, Slot } from './types.ts';
import { atLeast } from './witness.ts';

const median = (xs: number[]) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
export const RESCUED = ['reattempt', 'address_update', 'prepaid'];
export const inr = (c: Conversation) => c.cost.outbound * config.waMessageInr + c.cost.llmUsd * config.usdInr;

/** Four piles for the desk. "urgent" is a customer who wrote to us and waits for a person; "silent" never replied, so nobody is waiting. */
export const viewOf = (c: Conversation) => c.status === 'human' || c.atDoor || c.hub || (c.status === 'needs_human' && c.lastCustomerAt) ? 'urgent' : c.status === 'needs_human' ? 'silent' : ['resolved', 'closed', 'opted_out'].includes(c.status) ? 'done' : 'active';
const area = (svc: Service, c: Conversation) => { const s = svc.agent.shipmentOf(c); return s.visitArea ?? s.address.city; };
const MIN_ANSWERS = 20;
let last = { key: '', value: null as ReturnType<typeof estimate> | null };
/** Share of failed attempts that never happened, from the question asked after each rescue. Method: docs/research/attempt-audit.md. */
export function visitAudit(rows: { area: string; answer: 'yes' | 'no' | 'unsure' | null }[]) {
  // Everyone we asked. If one area answers far more often than the others, its share is less trustworthy.
  const asked = new Map<string, number>();
  for (const r of rows) asked.set(r.area, (asked.get(r.area) ?? 0) + 1);
  const m = new Map<string, GroupCount>();
  for (const r of rows) if (r.answer === 'yes' || r.answer === 'no') { const g = m.get(r.area) ?? { group: r.area, n: 0, no: 0 }; m.set(r.area, g); g.n++; if (r.answer === 'no') g.no++; }
  const counts = [...m.values()], answers = counts.reduce((n, g) => n + g.n, 0), base = { answers, unsure: rows.filter((r) => r.answer === 'unsure').length, minAnswers: MIN_ANSWERS };
  if (answers < MIN_ANSWERS) return { ...base, ready: false as const };
  const key = JSON.stringify(counts); // the console asks every 3 seconds; the answers change far less often
  if (last.key !== key) last = { key, value: estimate(counts) };
  const { groups, pooled, tau } = last.value!;
  return { ...base, ready: true as const, tau, pooled, groups: [...groups].sort((a, b) => b.pBad - a.pBad).slice(0, 30).map((g) => ({ ...g, asked: asked.get(g.group)! })) };
}
const MIN_REPLIES = 5;
/**
 * How often customers contradict the courier's reason. Couriers can be penalised, so this stays careful: it counts everyone
 * who replied, not just those who mentioned the visit, hides areas with few replies, and ranks by the lower end of a 95%
 * interval so that one angry customer cannot put an area on top.
 */
export function courierReports(rows: { reason: string; area: string; verdict?: string }[]) {
  const group = (key: 'reason' | 'area') => {
    const m = new Map<string, { name: string; replied: number; disputed: number; atLeastPct: number }>();
    for (const r of rows) { const g = m.get(r[key]) ?? { name: r[key], replied: 0, disputed: 0, atLeastPct: 0 }; m.set(r[key], g); g.replied++; if (r.verdict === 'disputes') g.disputed++; }
    const all = [...m.values()].map((g) => ({ ...g, atLeastPct: 100 * atLeast(g.disputed, g.replied) }));
    return { shown: all.filter((g) => g.replied >= MIN_REPLIES).sort((a, b) => b.atLeastPct - a.atLeastPct || b.replied - a.replied), hidden: all.filter((g) => g.replied < MIN_REPLIES).length };
  };
  const count = (v: string) => rows.filter((r) => r.verdict === v).length;
  return { replied: rows.length, disputed: count('disputes'), agreed: count('agrees'), unclear: count('unclear'), minReplies: MIN_REPLIES, byReason: group('reason'), byArea: group('area') };
}

/**
 * "Rescued" means the customer confirmed an outcome that keeps the parcel moving and the TMS accepted it.
 * It is a leading indicator: whether the parcel was then delivered is only known after the courier's next run.
 */
export const practised = (c: Conversation) => c.shipmentKey.startsWith(PRACTICE + ':');
/** Which conversations a choice of the desk's "Source" filter shows. */
export const fromSource = (c: Conversation, source: string) => source === 'all' || (source === 'pilot' ? c.source !== 'eval' : source === 'practice' ? practised(c) : c.source === source);
export function metrics(svc: Service, source: string) {
  const all = svc.store.all('conversation').filter((c) => fromSource(c, source));
  // Practice deliveries never reached the client's system, so they do not count as results.
  const contacted = all.filter((c) => c.messages.some((m) => m.from === 'agent') && (source === 'practice' || !practised(c)));
  const rescued = contacted.filter((c) => c.outcome && RESCUED.includes(c.outcome));
  const resolved = contacted.filter((c) => c.resolvedAt || ['closed', 'opted_out'].includes(c.status));
  const cost = contacted.reduce((n, c) => n + inr(c), 0);
  const count = (key: (c: Conversation) => string) => contacted.reduce<Record<string, { contacted: number; rescued: number }>>((acc, c) => {
    const row = (acc[key(c)] ??= { contacted: 0, rescued: 0 }); row.contacted++; if (c.outcome && RESCUED.includes(c.outcome)) row.rescued++; return acc;
  }, {});
  const outcomes: Record<string, number> = {};
  for (const c of contacted) if (c.outcome) outcomes[c.outcome] = (outcomes[c.outcome] ?? 0) + 1;
  return {
    contacted: contacted.length, replied: contacted.filter((c) => c.lastCustomerAt).length, resolved: resolved.length, rescued: rescued.length, slotMissing: rescued.filter((c) => !svc.agent.shipmentOf(c).applied.booking).length,
    rescuedPct: contacted.length ? (100 * rescued.length) / contacted.length : null,
    medianResolveMinutes: median(resolved.filter((c) => c.resolvedAt).map((c) => (Date.parse(c.resolvedAt!) - Date.parse(c.createdAt)) / 60_000)),
    needsHuman: all.filter((c) => c.status === 'needs_human').length, urgent: all.filter((c) => viewOf(c) === 'urgent').length, silent: all.filter((c) => viewOf(c) === 'silent').length,
    handoffs: Object.entries(all.filter((c) => viewOf(c) === 'urgent').reduce<Record<string, number>>((n, c) => { const k = (c.handoffReason ?? c.hub ?? 'With the desk').split(/[:,]/)[0]; n[k] = (n[k] ?? 0) + 1; return n; }, {})).sort((a, b) => b[1] - a[1]), withDesk: all.filter((c) => c.status === 'human').length, outcomes,
    byReason: count((c) => c.reason), byLanguage: count((c) => c.lang),
    cost: { totalInr: cost, perRescuedInr: rescued.length ? cost / rescued.length : null, messageInr: config.waMessageInr, llmCalls: contacted.reduce((n, c) => n + c.cost.llmCalls, 0) },
    reports: courierReports(contacted.filter((c) => c.lastCustomerAt).map((c) => ({ reason: c.reason, area: area(svc, c), verdict: c.account?.verdict }))),
    audit: visitAudit(contacted.filter((c) => c.visit).map((c) => ({ area: area(svc, c), answer: c.visit!.answer }))),
    queue: svc.store.all('shipment').filter((s) => s.tenant === svc.liveTenant && s.open && !s.conversationId).length,
    live: liveView(svc, all),
    outage: svc.outage(),
    tms: { ...tmsStats, ...svc.sync, pendingWrites: svc.store.all('outbox').filter((o) => o.state === 'pending').length },
  };
}

/** What just happened, and what outside the building may get in the way of the next visits. */
function liveView(svc: Service, all: Conversation[]) {
  const now = new Date(), today = istDate(now), events: { at: string; type: string; actor: string; awb: string; id: string }[] = [], risks = new Map<string, { danger: string; date: string; slot: string; city: string; pincode: string; n: number; id: string }>();
  for (const c of all) {
    const s = svc.agent.shipmentOf(c), e = s.timeline.at(-1), b = s.applied.booking, at = s.applied.address ?? s.address;
    if (e) events.push({ at: e.at, type: e.type, actor: e.actor, awb: s.awb, id: c.id });
    if (!b || b.date < today || s.applied.rto || s.applied.optOut || c.source === 'eval') continue;
    const danger = svc.outside.danger(at, b); if (!danger) continue;
    const key = [danger, b.date, b.slot, at.pincode].join(), r = risks.get(key); if (r) r.n++; else risks.set(key, { danger, ...b, city: at.city, pincode: at.pincode, n: 1, id: c.id });
  }
  return {
    events: events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6), risks: [...risks.values()].sort((a, b) => a.date.localeCompare(b.date) || SLOTS.indexOf(a.slot as Slot) - SLOTS.indexOf(b.slot as Slot) || b.n - a.n).slice(0, 8),
    alerts: svc.outside.current(), weather: { ...svc.outside.weather, areas: svc.outside.watching }, official: svc.outside.official,
  };
}
