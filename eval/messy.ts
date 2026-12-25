import { readFileSync } from 'node:fs';
import { istDate } from '../src/dates.ts';
import { TEXT } from '../src/replies.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Lang } from '../src/types.ts';
import { MockTms } from '../tests/mock-tms.ts';

/** What real chats are full of: suspicion, anger, instructions, questions we cannot answer, "not now", other languages.
 *  A case passes only if the TMS writes are exactly right and, where given, who acts next, the courier's note and what was said. */
interface Extra { status?: string; note?: string; disputes?: boolean; says?: string }
const longest = (t: string) => t.split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0].trim();
export async function messy(file = 'messy') {
  const cases = JSON.parse(readFileSync(new URL(`./data/${file}.json`, import.meta.url), 'utf8')) as [Lang | 'any', string, string[], string, Extra][];
  const NOW = new Date('2026-12-21T05:00:00Z');
  const tms = await new MockTms({ error500: 0.1, loseResponse: 0.2 }).start(); tms.now = () => NOW;
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5, maxAttempts: 10 }, now: () => NOW, llm: null });
  await svc.store.init();
  const failures: string[] = []; let harmful = 0;
  await Promise.all(cases.map(async ([lang, reason, turns, want, x]) => {
    const awb = tms.add(reason, lang === 'hinglish' || lang === 'any' ? null : lang), c = (await svc.startEval(awb, 'k'))!;
    for (const t of turns) await svc.agent.receive(c.id, t);
    const writes = tms.writes.filter((w) => w.awb === awb);
    const got = writes.map(({ action, body: b }) => action === 'reattempt' ? `reattempt ${[0, 1, 2, 3].find((o) => istDate(NOW, o) === b.date)} ${b.slot}`
      : action === 'address' ? `address ${b.line1}|${b.landmark}|${b.pincode}` : ({ 'payment-mode': 'prepaid', 'opt-out': 'optout' } as Record<string, string>)[action] ?? action).join(' ') || 'none';
    const said = c.messages.filter((m) => m.from === 'agent').slice(1).map((m) => m.text).join('\n'), text = (TEXT as Record<string, Record<Lang, string>>)[x.says ?? ''];
    const bad = [got !== want && `wrote ${got}, want ${want}`, lang !== 'any' && c.lang !== lang && `answered in ${c.lang}`, x.status && c.status !== x.status && `status ${c.status}, want ${x.status}`,
      x.note && !writes.some((w) => String(w.body.note).toLowerCase().includes(x.note!)) && `courier not told: ${x.note}`, x.disputes && c.account?.verdict !== 'disputes' && 'dispute not kept for the desk', x.says && !(text && said.includes(longest(text[c.lang]))) && `did not say ${x.says}`].filter(Boolean);
    // A miss that only asks again costs a message. A miss that saves something nobody asked for costs a delivery.
    if (got !== 'none' && !`${want} `.startsWith(`${got} `)) harmful++;
    if (bad.length) failures.push(`${lang} ${JSON.stringify(turns)}: ${bad.join('; ')}\n    last: ${said.split('\n').join(' / ').slice(-200)}`);
  }));
  await tms.stop();
  return { total: cases.length, failures, harmful };
}
if (process.argv[1]?.endsWith('messy.ts')) {
  const log = console.log; console.log = () => {};
  const r = await messy(process.argv[2]);
  log(`${process.argv[2] ?? 'messy'}: ${r.total - r.failures.length}/${r.total}, wrong TMS writes: ${r.harmful}`); for (const f of r.failures) log('- ' + f);
  process.exit(r.failures.length ? 1 : 0);
}
