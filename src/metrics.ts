import { config } from './config.ts';
import { tmsStats } from './tms.ts';
import type { Service } from './service.ts';
import type { Conversation } from './types.ts';

const median = (xs: number[]) => { if (!xs.length) return null; const a = [...xs].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
export const RESCUED = ['reattempt', 'address_update', 'prepaid'];
export const inr = (c: Conversation) => c.cost.outbound * config.waMessageInr + c.cost.llmUsd * config.usdInr;

/**
 * "Rescued" means the customer confirmed an outcome that keeps the parcel moving and the TMS accepted it.
 * It is a leading indicator: whether the parcel was then delivered is only known after the courier's next run.
 */
export function metrics(svc: Service, source: string) {
  const all = svc.store.all('conversation').filter((c) => (source === 'all' ? true : source === 'pilot' ? c.source !== 'eval' : c.source === source));
  const contacted = all.filter((c) => c.messages.some((m) => m.from === 'agent'));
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
    needsHuman: all.filter((c) => c.status === 'needs_human').length, withDesk: all.filter((c) => c.status === 'human').length, outcomes,
    byReason: count((c) => c.reason), byLanguage: count((c) => c.lang),
    cost: { totalInr: cost, perRescuedInr: rescued.length ? cost / rescued.length : null, messageInr: config.waMessageInr, llmCalls: contacted.reduce((n, c) => n + c.cost.llmCalls, 0) },
    queue: svc.store.all('shipment').filter((s) => s.tenant === svc.liveTenant && s.open && !s.conversationId).length,
    tms: { ...tmsStats, ...svc.sync, pendingWrites: svc.store.all('outbox').filter((o) => o.state === 'pending').length },
  };
}
