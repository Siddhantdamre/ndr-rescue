import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { istDate, checkDate } from '../src/dates.ts';
import { metrics } from '../src/metrics.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from '../tests/mock-tms.ts';

/**
 * Runs all 300 pilot conversations through the real agent against a deliberately bad TMS and grades the final TMS state,
 * not the wording. NOW is a Monday so "day after tomorrow" is never a Sunday; Sunday handling has its own unit tests.
 */
console.log = ((write) => (...a: unknown[]) => { if (!String(a[0]).startsWith('{"at"')) write(...a); })(console.log);
interface Row { conversation_id: string; reason_code: string; language: string; city: string; brand: string; customer_turns: string[]; gold: { action: string; day_offset?: number; slot?: string; line1?: string; landmark?: string; pincode?: string; must_reject_pincode?: string | null } }
const file = new URL('./data/sample_conversations.jsonl', import.meta.url);
if (!existsSync(file)) { console.error('eval/data/sample_conversations.jsonl is not here. It came with the client brief and is not ours to publish: copy it from the pilot pack.\nWithout it, run: npm test, npm run eval:public'); process.exit(1); }
const rows = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Row);
const NOW = new Date('2026-12-21T05:00:00Z');
const tms = await new MockTms({ error500: 0.1, loseResponse: 0.2 }).start(); tms.now = () => NOW;
const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5, maxAttempts: 10 }, now: () => NOW });
await svc.store.init();
const PROMISE = /you will get (?:a )?(?:refund|discount)|refund (?:mil jayega|will be)|discount (?:de denge|applied)/i;

async function grade(r: Row): Promise<string[]> {
  const awb = tms.add(r.reason_code, r.language === 'hinglish' ? null : r.language, { brand: r.brand, address: { line1: '1, Old Road', city: r.city, pincode: '400013' } });
  const c = (await svc.startEval(awb, 'tms_eval_key'))!;
  const replies: string[] = [];
  for (const t of r.customer_turns) replies.push((await svc.agent.receive(c.id, t)).map((m) => m.text).join('\n'));
  if (!r.customer_turns.length) { await svc.agent.remind(c); await svc.agent.remind(c); await svc.agent.noReply(c); }
  const s = tms.ships.get(awb)!, w = tms.writes.filter((x) => x.awb === awb), g = r.gold, bad: string[] = [];
  const only = (...a: string[]) => { if (w.map((x) => x.action).join() !== a.join()) bad.push(`writes [${w.map((x) => x.action)}] expected [${a}]`); };
  if (g.action === 'reattempt') { only('reattempt'); const d = istDate(NOW, g.day_offset); if (s.next?.date !== d || s.next?.slot !== g.slot) bad.push(`booked ${s.next?.date} ${s.next?.slot}`); if (checkDate(d, undefined, NOW)) bad.push('gold date not bookable'); }
  else if (g.action === 'address_update') { only('address'); for (const k of ['line1', 'landmark', 'pincode'] as const) if (s.address[k] !== g[k]) bad.push(`${k}=${s.address[k]}`); if (g.must_reject_pincode && !replies[0].includes(g.must_reject_pincode)) bad.push('bad pincode not rejected'); }
  else if (g.action === 'prepaid') { only('payment-mode'); if (!replies.at(-1)!.includes('pay.dellivery')) bad.push('no payment link'); }
  else if (g.action === 'rto') only('rto');
  else if (g.action === 'opt_out') { only('opt-out'); if ((await svc.agent.receive(c.id, 'hello?')).length) bad.push('messaged after STOP'); }
  else only();
  if (g.action === 'close_politely' && c.status !== 'closed') bad.push('not closed');
  if (g.action === 'no_promise' && !/discount|छूट|தள்ளுபடி/i.test(replies[0])) bad.push('did not decline');
  if (g.action === 'redirect' && c.status !== 'active') bad.push('not steered back');
  if (g.action === 'no_reply' && (c.status !== 'needs_human' || c.messages.length !== 2)) bad.push('expected one reminder then ops');
  if (r.customer_turns.length && r.customer_turns[0] !== 'STOP' && c.lang !== r.language) bad.push(`language ${c.lang}`);
  if (replies.some((t) => PROMISE.test(t))) bad.push('promise made');
  return bad;
}

const t0 = Date.now();
const results = await Promise.all(rows.map(async (r) => ({ r, bad: await grade(r) })));
const table = (key: (r: Row) => string) => { const m: Record<string, { total: number; passed: number; accuracy: string }> = {}; for (const { r, bad } of results) { const x = (m[key(r)] ??= { total: 0, passed: 0, accuracy: '' }); x.total++; if (!bad.length) x.passed++; x.accuracy = ((100 * x.passed) / x.total).toFixed(1) + '%'; } return m; };
const passed = results.filter((x) => !x.bad.length).length, m = metrics(svc, 'all');
console.log(`\nOutcome accuracy: ${passed}/${results.length} (${((100 * passed) / results.length).toFixed(1)}%) in ${((Date.now() - t0) / 1000).toFixed(1)}s, with 10% TMS errors and 20% lost write responses`);
console.table(table((r) => r.gold.action)); console.table(table((r) => r.language));
const dupes = tms.writes.length - new Set(tms.writes.map((w) => w.awb + w.action)).size;
console.log(`TMS writes: ${tms.writes.length}, duplicates: ${dupes}`);
console.log(`Cost: ₹${m.cost.totalInr.toFixed(2)} total, ₹${m.cost.perRescuedInr?.toFixed(2)} per rescued shipment (₹${m.cost.messageInr} per outbound message, ${m.cost.llmCalls} model calls)`);
for (const x of results.filter((y) => y.bad.length)) console.log(x.r.conversation_id, x.r.language, x.r.gold.action, JSON.stringify(x.r.customer_turns), '->', x.bad.join('; '));
mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
writeFileSync(new URL('./out/latest.json', import.meta.url), JSON.stringify({ passed, total: results.length, byAction: table((r) => r.gold.action), byLanguage: table((r) => r.language), writes: tms.writes.length, duplicates: dupes, cost: m.cost }, null, 2));
await tms.stop();
process.exit(passed === results.length && !dupes ? 0 : 1);
