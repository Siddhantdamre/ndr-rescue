import { istDate } from '../../src/dates.ts';
import { NOW, pilot, pool, save, say, seed, wilson, world } from './lib.ts';

/**
 * E4. What does reading the outcome back buy? With chance e the agent "hears" another customer's request, so it misreads the
 * day or the time. The customer notices a wrong summary with chance a, and says the original request again; else says yes.
 * Without a read-back the first complete reading is written at once.
 * Prediction: wrong writes = e without it, and e(1-a) / (1-ea) with it.
 */
const tasks = pilot().filter((r) => r.gold.action === 'reattempt'), REPS = 10, out = [];
const goal = (r: (typeof tasks)[number]) => `${istDate(NOW, r.gold.day_offset)} ${r.gold.slot}`;
const others = new Map(tasks.map((r) => [r, tasks.filter((o) => o.language === r.language && goal(o) !== goal(r)).map((o) => o.customer_turns[0])]));
const cells: [number, number | null][] = [0.05, 0.1, 0.2, 0.3].flatMap((e) => ([null, 0, 0.5, 0.9, 1] as (number | null)[]).map((a) => [e, a] as [number, number | null]));
for (const [i, [e, a]] of cells.entries()) {
  seed(500 + i);
  const { mock, svc } = await world({});
  const res = await pool(Array.from({ length: REPS }, () => tasks).flat(), 40, async (r) => {
    const awb = mock.add(r.reason_code, r.language === 'hinglish' ? null : r.language), c = (await svc.startEval(awb, 'k'))!, s = svc.agent.shipmentOf(c), alt = others.get(r)!;
    const hear = () => (Math.random() < e ? alt[Math.floor(Math.random() * alt.length)] : r.customer_turns[0]);
    await svc.agent.receive(c.id, hear());
    let turns = 1;
    if (a === null) { if (c.pending) await svc.agent.commit(c, s, c.pending, 'agent'); }
    else for (; c.pending && turns < 8; turns++) {
      const b = c.pending.booking, matches = !!b && `${b.date} ${b.slot}` === goal(r);
      await svc.agent.receive(c.id, matches || Math.random() >= a ? 'yes' : hear());
    }
    const n = mock.ships.get(awb)!.next;
    return { wrong: !!n && `${n.date} ${n.slot}` !== goal(r), none: !n, turns };
  });
  const n = res.length, wrong = res.filter((x) => x.wrong).length;
  const row = { misread: e, attention: a, n, wrong, wrongCi: wilson(wrong, n), predicted: a === null ? e : (e * (1 - a)) / (1 - e * a), unresolved: res.filter((x) => x.none).length, meanTurns: res.reduce((t, x) => t + x.turns, 0) / n };
  out.push(row);
  say(`misread ${e}`, a === null ? 'no read-back ' : `attention ${a}`.padEnd(13), `wrong ${(100 * wrong / n).toFixed(1)}% (predicted ${(100 * row.predicted).toFixed(1)}%)`, `unresolved ${row.unresolved}`, `turns ${row.meanTurns.toFixed(2)}`);
  await mock.stop();
}
save('readback', { tasks: tasks.length, reps: REPS, rows: out });
process.exit(0);
