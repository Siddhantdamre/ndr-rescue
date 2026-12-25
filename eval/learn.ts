// Does the app get better with use? Made-up customers with hidden habits book through the real agent; halfway, their habits change.
// Usage: npm run eval:learn. It shows that the method learns. It says nothing about how real customers behave.
import { bookableSlots } from '../src/dates.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Slot } from '../src/types.ts';
import { MockTms } from '../tests/mock-tms.ts';

const seeded = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const HABIT: Record<string, [number, number, number]>[] = [{ CUSTOMER_NOT_REACHABLE: [0.1, 0.1, 0.8], COD_NOT_READY: [0.75, 0.15, 0.1] }, { CUSTOMER_NOT_REACHABLE: [0.8, 0.1, 0.1], COD_NOT_READY: [0.1, 0.1, 0.8] }], DAYS = [0.1, 0.7, 0.15, 0.05];
export async function learning(n = 1200) {
  const NOW = new Date('2026-12-21T04:00:00Z'), tms = await new MockTms().start(); tms.now = () => NOW; const random = seeded(7), pick = (w: number[]) => { let r = random() * w.reduce((a, b) => a + b, 0); return w.findIndex((x) => (r -= x) < 0); };
  const store = new Store({}), svc = new Service({ store, tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => NOW, llm: null }); await store.init(); Object.assign(svc.agent.learn, { random });
  const took: number[] = [], first: number[] = []; let wrong = 0;
  for (let i = 0; i < n; i++) {
    const reason = i % 2 ? 'COD_NOT_READY' : 'CUSTOMER_NOT_REACHABLE', slot = (['morning', 'afternoon', 'evening'] as Slot[])[pick(HABIT[i < n / 2 ? 0 : 1][reason])], date = bookableSlots(NOW).filter((b) => b.slot === slot)[pick(DAYS)]?.date ?? bookableSlots(NOW).at(-1)!.date;
    const awb = tms.add(reason, 'en'), s = svc.agent.shipmentOf((await svc.startEval(awb, 'k'))!); s.customer.phoneHash = 'x' + i; const c = svc.agent.start(s, 'live'), hint = c.hint;
    took.push(Number(hint?.slot === slot && hint.date === date)); first.push(Number(slot === 'morning' && date === bookableSlots(NOW)[0].date));
    if (took[i]) await svc.agent.receive(c.id, svc.agent.choices(c)[0].text); else { await svc.agent.receive(c.id, `${Number(date.slice(8))} December`); await svc.agent.receive(c.id, slot); }
    await svc.agent.receive(c.id, 'yes'); const b = s.applied.booking; if (b?.date !== date || b.slot !== slot) wrong++;
  }
  await tms.stop(); const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length, h = n / 2, q = Math.floor(n / 10), best = Math.max(...DAYS) * (0.775 + 0.8) / 2;
  return { customers: n, fixed: mean(first), best, before: { first: mean(took.slice(0, 20)), last: mean(took.slice(h - q, h)) }, after: { first: mean(took.slice(h, h + 60)), last: mean(took.slice(n - q)) }, wrong };
}
if (process.argv[1]?.endsWith('learn.ts')) {
  const print = console.log; console.log = () => {}; const r = await learning(Number(process.argv[2] ?? 1200)), p = (x: number) => `${Math.round(100 * x)}%`;
  print(`${r.customers} made-up customers. The first button is what they wanted:`); print(`  always offering the earliest time   ${p(r.fixed)}`); print(`  learning, at the start              ${p(r.before.first)}`); print(`  learning, before habits change      ${p(r.before.last)}`); print(`  just after every habit changes      ${p(r.after.first)}`); print(`  after relearning                    ${p(r.after.last)}`); print(`  the best anyone could do             ${p(r.best)}`); print(`  wrong bookings                      ${r.wrong}`);
}
