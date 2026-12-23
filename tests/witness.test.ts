import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { witness } from '../eval/witness.ts';
import { courierReports, metrics, visitAudit } from '../src/metrics.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from './mock-tms.ts';

console.log = () => {};
const NOW = new Date('2026-12-21T05:00:00Z');
let tms: MockTms, svc: Service;
before(async () => { tms = await new MockTms().start(); tms.now = () => NOW; svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => NOW, llm: null }); await svc.store.init(); });
after(() => tms.stop());
const chat = async (reason: string, turns: string[]) => { const awb = tms.add(reason), c = (await svc.startEval(awb, 'k'))!, out: string[] = []; for (const t of turns) out.push((await svc.agent.receive(c.id, t)).map((m) => m.text).join('\n')); return { c, out, w: tms.writes.filter((x) => x.awb === awb) }; };

test('labelled messages: disputes, admissions, both, neither', () => { const r = witness(); assert.deepEqual(r.rows.filter((x) => x.want !== x.got).map((x) => x.text), []); });
test('every opening asks for the customer\'s side', async () => { for (const r of ['CUSTOMER_NOT_REACHABLE', 'CUSTOMER_REFUSED', 'COD_NOT_READY', 'ADDRESS_ISSUE', 'FUTURE_DELIVERY_REQUESTED']) assert.match((await chat(r, [])).c.messages[0].text, /If that is not what happened, please tell me/); });
test('a dispute is thanked once, still rescued, and reaches the courier with the booking', async () => {
  const { c, out, w } = await chat('CUSTOMER_REFUSED', ['I did not refuse anything!', 'nobody came at all', 'tomorrow evening', 'yes']);
  assert.match(out[0], /noted what you said.*Which day and time/s); assert.doesNotMatch(out[0], /return/i);
  assert.doesNotMatch(out[1], /noted what you said/);
  assert.equal(w.length, 1); assert.match(w[0].body.note, /disputes the last attempt: not refused, no visit/);
  assert.equal(c.account!.verdict, 'disputes'); assert.equal(c.outcome, 'reattempt');
});
test('"I never said I don\'t want it" is not read as a cancellation, in any language', async () => {
  for (const t of ["I never said I don't want it", 'maine nahi chahiye nahi bola', 'मैंने नहीं चाहिए नहीं कहा', 'நான் வேண்டாம் என்று சொல்லவில்லை']) {
    const { c, w } = await chat('CUSTOMER_REFUSED', [t, 'yes']);
    assert.equal(w.length, 0, t); assert.equal(c.pending, null, t); assert.equal(c.account!.verdict, 'disputes', t);
  }
});
test('a customer who disputes the visit can still return the parcel', async () => {
  const { c, w } = await chat('CUSTOMER_REFUSED', ['nobody came, and I do not want it any more, cancel it', 'yes']);
  assert.equal(w[0].action, 'rto'); assert.equal(c.account!.verdict, 'disputes');
});
test('"that is wrong" about our own summary is not a claim about the courier', async () => {
  const { c } = await chat('CUSTOMER_NOT_REACHABLE', ['tomorrow evening', 'no that is not true, morning', 'yes']);
  assert.equal(c.account, undefined);
});
test('areas are ranked by evidence, and thin ones are hidden', () => {
  const rows = (area: string, n: number, k: number) => Array.from({ length: n }, (_, i) => ({ reason: 'r', area, verdict: i < k ? 'disputes' : undefined }));
  const r = courierReports([...rows('one angry reply', 1, 1), ...rows('busy', 40, 20), ...rows('small', 5, 3), ...rows('clean', 40, 1)]);
  assert.deepEqual(r.byArea.shown.map((x) => x.name), ['busy', 'small', 'clean']); assert.equal(r.byArea.hidden, 1);
  assert.ok(metrics(svc, 'all').reports.disputed >= 1);
});
test('the visit question comes once, with the saved outcome, and the answer changes nothing in the TMS', async () => {
  for (const [reply, answer] of [['2', 'no'], ['1', 'yes'], ['3', 'unsure'], ['no', 'no'], ['nahi', 'no'], ['not sure', 'unsure'], ['yes they came', 'yes'], ['இல்லை', 'no'], ['हाँ', 'yes']]) {
    const { c, out, w } = await chat('CUSTOMER_NOT_REACHABLE', ['tomorrow evening', 'yes', reply, 'thanks']);
    assert.match(out[1], /scheduled.*did our delivery partner call you or come/s); assert.equal(c.visit!.answer, answer, reply); assert.equal(c.status, 'resolved');
    assert.equal(w.length, 1); assert.equal(c.messages.filter((m) => m.text.includes('did our delivery partner')).length, 1);
  }
});
test('the question never blocks a change of plan or a STOP, and is skipped for someone who already told us', async () => {
  const a = await chat('CUSTOMER_NOT_REACHABLE', ['tomorrow evening', 'yes', 'actually make it tomorrow morning', 'yes']);
  assert.equal(a.w.at(-1)!.body.slot, 'morning'); assert.equal(a.c.visit!.answer, null);
  const b = await chat('CUSTOMER_NOT_REACHABLE', ['tomorrow evening', 'yes', 'STOP']); assert.equal(b.c.status, 'opted_out');
  const d = await chat('CUSTOMER_NOT_REACHABLE', ['nobody came. bring it tomorrow evening', 'yes']);
  assert.doesNotMatch(d.out[1], /delivery partner/); assert.deepEqual(d.c.visit, { answer: 'no', asked: false });
});
test('the audit waits for enough answers and leaves out the unsure', () => {
  const few = visitAudit([{ area: 'a', answer: 'no' }, { area: 'a', answer: 'unsure' }, { area: 'a', answer: null }]); assert.equal(few.ready, false); assert.equal(few.answers, 1); assert.equal(few.unsure, 1);
  const rows = Array.from({ length: 400 }, (_, i) => ({ area: 'h' + (i % 20), answer: (i % 20 === 0 ? i % 40 === 0 : i % 19 === 0) ? 'no' as const : 'yes' as const }));
  const r = visitAudit([...rows, { area: 'h0', answer: null }]); assert.ok(r.ready && r.groups[0].asked === 21 && r.groups[0].n === 20); assert.ok(r.ready && r.groups[0].group === 'h0' && r.groups[0].mean > r.groups[5].mean);
});
