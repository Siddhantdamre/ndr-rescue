import { TmsClient } from '../../src/tms.ts';
import { NOW, pool, save, say, seed, wilson, world } from './lib.ts';
import { istDate } from '../../src/dates.ts';

/**
 * E1. Which parts of the write path matter? Each variant removes one part. Every trial is a customer who asks for tomorrow
 * evening and says yes, against a TMS that loses a share q of the responses to writes that succeeded, plus 10% plain errors.
 *   full      the system as shipped
 *   no-key    retries carry no idempotency key
 *   no-retry  one attempt, and no background worker
 * E2. A -> B -> A: is a key made only of the payload enough?
 */
const real = TmsClient.prototype.write;
const VARIANTS = ['full', 'no-key', 'no-retry'] as const, Q = [0, 0.1, 0.2, 0.3, 0.4, 0.5], N = 1000, E = 0.1, K = 10;
const rows = [];
for (const [vi, variant] of VARIANTS.entries()) for (const [qi, q] of Q.entries()) {
  seed(1000 * vi + qi + 1);
  const { mock, svc } = await world({ error500: E, loseResponse: q }, { maxAttempts: variant === 'no-retry' ? 1 : K });
  // Only the write is under test, so reads are not made to fail in the one-attempt variant.
  TmsClient.prototype.write = variant === 'no-key' ? function (this: TmsClient, awb, action, body) { return real.call(this, awb, action, body, ''); } : real;
  const trials = await pool(Array.from({ length: N }), 40, async () => {
    const awb = mock.add('CUSTOMER_NOT_REACHABLE'), s = svc.upsert(svc.addTenant('k'), mock.ships.get(awb)!.ndr as never), c = svc.agent.start(s, 'eval');
    await svc.agent.receive(c.id, 'tomorrow evening');
    await svc.agent.receive(c.id, 'yes');
    const effects = mock.writes.filter((w) => w.awb === awb).length;
    return { effects, told: c.status === 'resolved', held: mock.ships.get(awb)!.next !== null };
  });
  TmsClient.prototype.write = real;
  const n = (f: (t: (typeof trials)[number]) => boolean) => trials.filter(f).length;
  const doubled = n((t) => t.effects > 1);
  // Without a key each attempt lands with chance (1-e) and is heard with chance (1-e)(1-q), up to K attempts.
  const heard = (1 - E) * (1 - q), attempts = (1 - (1 - heard) ** K) / heard, theoryExtra = (1 - E) * attempts - (1 - E ** K);
  rows.push({ variant, q, n: N, doubled, doubledCi: wilson(doubled, N), extraPerWrite: trials.reduce((a, t) => a + Math.max(0, t.effects - 1), 0) / N, theoryExtraNoKey: theoryExtra, neverLanded: n((t) => !t.held), falseDone: n((t) => t.told && !t.held), landedNotTold: n((t) => t.held && !t.told) });
  await mock.stop();
}
const aba = [];
for (const variant of ['sequence and payload', 'payload only']) {
  seed(7);
  const { mock, svc } = await world({ error500: E, loseResponse: 0.2 });
  TmsClient.prototype.write = variant === 'payload only' ? function (this: TmsClient, awb, action, body, key) { const p = key.split(':'); return real.call(this, awb, action, body, `${p[0]}:${p[1]}:${p[3]}`); } : real;
  const right = await pool(Array.from({ length: 200 }), 40, async () => {
    const awb = mock.add('CUSTOMER_NOT_REACHABLE'), c = (await svc.startEval(awb, 'k'))!;
    for (const t of ['tomorrow evening', 'yes', 'tomorrow morning', 'yes', 'tomorrow evening', 'yes']) await svc.agent.receive(c.id, t);
    const next = mock.ships.get(awb)!.next!; return next.slot === 'evening' && next.date === istDate(NOW, 1);
  });
  TmsClient.prototype.write = real; await mock.stop();
  aba.push({ key: variant, n: 200, finalSlotRight: right.filter(Boolean).length });
}
save('writes', { errors: E, maxAttempts: K, rows, aba });
for (const r of rows) say(r.variant.padEnd(9), `q=${r.q}`, `doubled ${r.doubled}/${r.n}`, `extra/write ${r.extraPerWrite.toFixed(3)} (no-key theory ${r.theoryExtraNoKey.toFixed(3)})`, `never landed ${r.neverLanded}`, `false done ${r.falseDone}`, `landed but not told ${r.landedNotTold}`);
for (const r of aba) say('A-B-A, key from', r.key, `${r.finalSlotRight}/${r.n} end on the slot the customer chose`);
process.exit(0);
