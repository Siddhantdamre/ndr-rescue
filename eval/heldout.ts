import { readFileSync } from 'node:fs';
import { istDate } from '../src/dates.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from '../tests/mock-tms.ts';

/** Conversations written separately from the pilot pack: corrections, half answers, typos, mixed intents. Language is checked on the last reply. */
export async function heldout() {
  const cases = JSON.parse(readFileSync(new URL('./data/heldout.json', import.meta.url), 'utf8')) as [string, string, string[], string][];
  const NOW = new Date('2026-12-21T05:00:00Z');
  const tms = await new MockTms({ error500: 0.1, loseResponse: 0.2 }).start(); tms.now = () => NOW;
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5, maxAttempts: 10 }, now: () => NOW, llm: process.env.HELDOUT_LLM ? undefined : null });
  await svc.store.init();
  const failures: string[] = [];
  await Promise.all(cases.map(async ([lang, reason, turns, want]) => {
    const awb = tms.add(reason, lang === 'hinglish' ? null : lang);
    const c = (await svc.startEval(awb, 'k'))!;
    for (const t of turns) await svc.agent.receive(c.id, t);
    const got = tms.writes.filter((w) => w.awb === awb).map(({ action, body: b }) => {
      if (action === 'reattempt') return `reattempt ${[0, 1, 2, 3].find((o) => istDate(NOW, o) === b.date)} ${b.slot}`;
      if (action === 'address') return `address ${b.line1}|${b.landmark}|${b.pincode}`;
      return ({ 'payment-mode': 'prepaid', 'opt-out': 'optout' } as Record<string, string>)[action] ?? action;
    }).join(' ') || 'none';
    if (got !== want || c.lang !== lang) failures.push(`${lang} ${reason} ${JSON.stringify(turns)}\n    want ${want}\n    got  ${got} (${c.lang}, ${c.status})${got === want ? '' : '\n    last: ' + c.messages.filter((m) => m.from === 'agent').at(-1)!.text.replace(/\n/g, ' / ').slice(0, 260)}`);
  }));
  await tms.stop();
  return { total: cases.length, failures };
}
if (process.argv[1]?.endsWith('heldout.ts')) {
  const log = console.log; console.log = (...a) => { if (!String(a[0]).startsWith('{"at"')) log(...a); };
  const r = await heldout();
  console.log(`Held-out: ${r.total - r.failures.length}/${r.total}`); for (const f of r.failures) console.log('- ' + f);
  process.exit(r.failures.length ? 1 : 0);
}
