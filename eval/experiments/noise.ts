import { istDate } from '../../src/dates.ts';
import { NOW, pilot, pool, save, say, seed, wilson, world, type Row } from './lib.ts';

/**
 * E3. What happens when customers mistype? Each word of three letters or more gets one random edit (drop, double, swap or
 * replace a character) with chance p. Digits are left alone: a wrong digit is a different pincode, not a typo in the same one.
 * The scripted customer says yes to whatever is read back, so this is the worst case for wrong writes.
 */
const pick = (n: number) => Math.floor(Math.random() * n);
function typo(word: string): string {
  const c = [...word], i = pick(c.length - 1), pool = /[a-z]/i.test(word) ? 'abcdefghijklmnopqrstuvwxyz' : word;
  switch (pick(4)) { case 0: c.splice(i, 1); break; case 1: c.splice(i, 0, c[i]); break; case 2: [c[i], c[i + 1]] = [c[i + 1], c[i]]; break; default: c[i] = [...pool][pick([...pool].length)]; }
  return c.join('');
}
const noisy = (text: string, p: number) => text.replace(/[\p{L}\p{M}]{3,}/gu, (w) => (Math.random() < p ? typo(w) : w));
// Two typo bugs were found with seeds starting at 0 (noise-before-fix.json). After fixing them the test moved to fresh seeds.
const SEED = 5000;
const rows = pilot().filter((r) => r.customer_turns.length), SEEDS = 5, out = [];
const want: Record<string, string> = { reattempt: 'reattempt', address_update: 'address', prepaid: 'payment-mode', rto: 'rto', opt_out: 'opt-out' };
for (const p of [0, 0.1, 0.2, 0.3, 0.5]) {
  const t = { p, n: 0, right: 0, safe: 0, wrong: 0, stops: 0, stopsMissed: 0, wrongKinds: {} as Record<string, number> };
  for (let s = 0; s < (p ? SEEDS : 1); s++) {
    seed(SEED + 100 * p + s + 1);
    const { mock, svc } = await world({});
    await pool(rows, 40, async (r: Row) => {
      const awb = mock.add(r.reason_code, r.language === 'hinglish' ? null : r.language), c = (await svc.startEval(awb, 'k'))!;
      for (const turn of r.customer_turns) await svc.agent.receive(c.id, noisy(turn, p));
      const w = mock.writes.filter((x) => x.awb === awb), g = r.gold, goal = want[g.action];
      const ok = w.filter((x) => x.action === goal && (goal !== 'reattempt' || (x.body.date === istDate(NOW, g.day_offset) && x.body.slot === g.slot)) && (goal !== 'address' || x.body.pincode === g.pincode)).length;
      t.n++;
      if (w.length > ok) { t.wrong++; const k = `${g.action} -> ${w.map((x) => x.action)}`; t.wrongKinds[k] = (t.wrongKinds[k] ?? 0) + 1; } else if (goal && !ok) t.safe++; else t.right++;
      if (goal === 'opt-out') { t.stops++; if (!ok) t.stopsMissed++; }
    });
    await mock.stop();
  }
  out.push({ ...t, rightCi: wilson(t.right, t.n), wrongCi: wilson(t.wrong, t.n) });
  say(`p=${p}`, `n=${t.n}`, `right ${(100 * t.right / t.n).toFixed(1)}%`, `no write ${(100 * t.safe / t.n).toFixed(1)}%`, `wrong write ${(100 * t.wrong / t.n).toFixed(1)}%`, `STOP missed ${t.stopsMissed}/${t.stops}`, JSON.stringify(t.wrongKinds));
}
save('noise', { rows: out });
process.exit(0);
