import { fork } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { istDate } from '../../src/dates.ts';
import { Store } from '../../src/store.ts';
import { NOW, pool, save, say, seed, wilson, world } from './lib.ts';

/**
 * E5. Kill the process while 20 customers are confirming, just after the TMS has applied a random number of their bookings,
 * and start it again. Three things could save us, so each is removed in turn:
 *   store  on disk, or in memory (a restart remembers nothing)
 *   key    derived from the shipment, the change number and the choice (as shipped), or random for each process
 *   reread  on starting again, ask the TMS what it already holds (as shipped), or do not
 * and two things can happen next: the customers come back and repeat themselves, or they said yes and are gone.
 */
const SHIPS = 20, TRIALS = 20, here = fileURLToPath(import.meta.url);
if (process.send) {
  const [db, base, list, key, back, reread] = process.argv.slice(2), awbs = back === 'gone' ? [] : list.split(',');
  if (key === 'random') { const { TmsClient } = await import('../../src/tms.ts'), real = TmsClient.prototype.write, salt = String(process.pid) + Date.now(); TmsClient.prototype.write = function (awb, action, body, k) { return real.call(this, awb, action, body, k + salt); }; }
  const { Service } = await import('../../src/service.ts');
  if (reread === 'no') (Service.prototype as unknown as { hydrate: () => Promise<void> }).hydrate = async () => {};
  const svc = new Service({ store: new Store(db === ':memory:' ? {} : { sqlitePath: db }), tms: { base, limit: 1e9, backoffMs: 15, maxAttempts: 12 }, now: () => NOW, llm: null });
  await svc.store.init();
  const pending = svc.store.all('outbox').filter((o) => o.state === 'pending');
  process.send({ ready: true, pending: pending.length });
  for (const o of pending) o.createdAt = '2026-01-01T00:00:00Z'; // the worker normally waits 10 seconds before resuming a write
  await svc.drainOutbox();
  await Promise.all(awbs.map(async (awb) => {
    const c = (await svc.startEval(awb, 'k'))!;
    for (let i = 0; i < 3 && c.status !== 'resolved' && !svc.agent.shipmentOf(c).applied.booking; i++) for (const t of ['tomorrow evening', 'yes']) { const out = await svc.agent.receive(c.id, t); if (t === 'yes' && out.length) process.send!({ answered: awb }); }
  }));
  await svc.store.flush();
  process.send({ done: true, intents: svc.store.all('outbox').map((o) => o.shipmentKey.split(':').pop()) });
  setInterval(() => {}, 1000);
} else {
  const out: unknown[] = [], dir = mkdtempSync(join(tmpdir(), 'ndr-crash-'));
  seed(11);
  await Promise.all(([['disk', 'derived', 'yes', 'return'], ['memory', 'derived', 'yes', 'return'], ['memory', 'random', 'yes', 'return'], ['memory', 'derived', 'no', 'return'], ['memory', 'random', 'no', 'return'], ['disk', 'derived', 'yes', 'gone'], ['memory', 'derived', 'yes', 'gone']] as const).map(async ([store, key, reread, customers], v) => {
    const { mock } = await world({ error500: 0.1, loseResponse: 0.3 });
    const trials = await pool(Array.from({ length: TRIALS }), 1, async (_, i) => {
      const awbs = Array.from({ length: SHIPS }, () => mock.add('CUSTOMER_NOT_REACHABLE')), db = store === 'disk' ? join(dir, `${v}-${i}.db`) : ':memory:';
      const landed = () => mock.writes.filter((w) => awbs.includes(w.awb)).length;
      const run = (killAtLanded: number | null) => new Promise<{ pending: number; finished: boolean; answered: string[]; intents: string[] }>((resolve) => {
        const child = fork(here, [db, mock.base, awbs.join(), key, killAtLanded === null ? customers : 'return', reread], { execArgv: ['--disable-warning=ExperimentalWarning'] });
        const answered: string[] = []; let intents: string[] = [], pending = 0, finished = false, watch: NodeJS.Timeout | undefined;
        child.on('message', (m: { ready?: boolean; pending?: number; done?: boolean; answered?: string; intents?: string[] }) => {
          if (m.ready) { pending = m.pending!; if (killAtLanded !== null) watch = setInterval(() => { if (landed() >= killAtLanded) { clearInterval(watch); child.kill('SIGKILL'); } }, 1); }
          if (m.answered) answered.push(m.answered);
          if (m.done) { finished = true; intents = m.intents!; child.kill('SIGKILL'); }
        });
        child.on('exit', () => { clearInterval(watch); resolve({ pending, finished, answered, intents }); });
      });
      const first = await run(1 + Math.floor(Math.random() * (SHIPS - 1))), atKill = landed(), second = await run(null);
      const per = awbs.map((a) => mock.writes.filter((w) => w.awb === a).length);
      return { interrupted: !first.finished, atKill, resumed: second.pending, doubled: per.filter((n) => n > 1).length, missing: per.filter((n) => n === 0).length, missingAnswered: awbs.filter((a, j) => !per[j] && first.answered.includes(a)).length, missingWithIntent: awbs.filter((a, j) => !per[j] && second.intents.includes(a)).length, wrong: awbs.filter((a) => { const n = mock.ships.get(a)!.next; return n && (n.date !== istDate(NOW, 1) || n.slot !== 'evening'); }).length };
    });
    const sum = (f: (t: (typeof trials)[number]) => number) => trials.reduce((a, t) => a + f(t), 0), n = TRIALS * SHIPS;
    const row = { store, key, reread, customers, trials: TRIALS, shipments: n, killedMidway: sum((t) => Number(t.interrupted)), landedBeforeKill: sum((t) => t.atKill), intentsResumed: sum((t) => t.resumed), doubled: sum((t) => t.doubled), doubledCi: wilson(sum((t) => t.doubled), n), missing: sum((t) => t.missing), missingCi: wilson(sum((t) => t.missing), n), missingAnswered: sum((t) => t.missingAnswered), missingWithIntent: sum((t) => t.missingWithIntent), wrong: sum((t) => t.wrong) };
    out.push(row); say(JSON.stringify(row));
    await mock.stop();
  }));
  rmSync(dir, { recursive: true, force: true });
  save('crash', { shipsPerTrial: SHIPS, rows: out });
  process.exit(0);
}
