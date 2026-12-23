import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { config } from '../src/config.ts';
import { buildPrompt, type LlmClient } from '../src/llm.ts';
import { log, maskPii, open, seal } from '../src/privacy.ts';
import { TEXT } from '../src/replies.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from './mock-tms.ts';

const realLog = console.log; const lines: string[] = [];
console.log = (l: unknown) => { lines.push(String(l)); };
const NOW = new Date('2026-12-21T05:00:00Z');
let tms: MockTms;
before(async () => { tms = await new MockTms().start(); tms.now = () => NOW; });
after(async () => { console.log = realLog; await tms.stop(); });
const service = async (llm: LlmClient | null = null) => { const s = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5, maxAttempts: 3 }, now: () => NOW, llm }); await s.store.init(); return s; };

test('no reply template promises money, and only no_promise mentions it', () => {
  for (const [key, t] of Object.entries(TEXT)) for (const [lang, text] of Object.entries(t)) {
    if (key === 'no_promise') { assert.match(text, /cannot|nahi|नहीं|முடியாது/); continue; }
    assert.doesNotMatch(text, /refund|discount|free|cashback|compensat|guarantee|छूट|रिफंड|मुफ़्त|தள்ளுபடி|இலவச/i, `${key}.${lang}`);
  }
  for (const [key, t] of Object.entries(TEXT)) if (key !== 'language_hint') for (const lang of ['en', 'hi', 'hinglish', 'ta'] as const) assert.ok(t[lang], `${key}.${lang} is empty`);
});
test('PII is masked', () => {
  const out = maskPii('Main Kavya hoon, call +91 91670 21521 or 9167021521, kavya@okhdfc, k@x.com, pin 400013', ['Kavya Sharma']);
  assert.doesNotMatch(out, /Kavya|9167|21521|okhdfc|x\.com|400013/);
});
test('the model never sees names, numbers or addresses, and the log never sees message text', async () => {
  const prompts: string[] = [];
  const svc = await service({ async label(p) { prompts.push(p); return { label: { intent: 'reschedule', date: '2026-12-22', slot: 'evening' }, usd: 0.001 }; } });
  const awb = tms.add('CUSTOMER_NOT_REACHABLE'), c = (await svc.startEval(awb, 'tms_supersecretkey'))!;
  const r = await svc.agent.receive(c.id, 'Kavya here 9167021521 whenever my shift finishes');
  assert.equal(prompts.length, 1); assert.doesNotMatch(prompts[0], /Kavya|91670|Civil Lines/);
  assert.match(r[0].text, /Tuesday, 22 December, evening/); // the model's reading still goes through a read-back
  assert.equal(tms.writes.filter((w) => w.awb === awb).length, 0);
  assert.equal(buildPrompt('Flat 302, Shanti Apartments near SBI', c, svc.agent.shipmentOf(c), NOW), null);
  log('x', { a: 'Bearer tms_abc123', b: 'call 9167021521' });
  assert.doesNotMatch(lines.join('\n'), /9167021521|tms_abc|Kavya|shift finishes/);
  assert.doesNotMatch(JSON.stringify(svc.store.all('shipment')), /9167021521/);
});
test('a failing model falls back to the rules', async () => {
  const svc = await service({ async label() { throw new Error('down'); } });
  const c = (await svc.startEval(tms.add('CUSTOMER_NOT_REACHABLE'), 'k'))!;
  assert.match((await svc.agent.receive(c.id, 'qwerty zxcv blorp'))[0].text, /did not understand/);
});
test('STOP is confirmed once, then nothing is ever sent', async () => {
  const svc = await service(), awb = tms.add('CUSTOMER_NOT_REACHABLE'), c = (await svc.startEval(awb, 'k'))!;
  assert.equal((await svc.agent.receive(c.id, 'STOP')).length, 1);
  assert.equal((await svc.agent.receive(c.id, 'tomorrow evening')).length, 0);
  await svc.agent.remind(c); await svc.agent.ring(c);
  await assert.rejects(svc.agent.take(c, 'desk'));
  assert.equal(c.messages.filter((m) => m.from !== 'customer').length, 2);
  assert.deepEqual((await svc.startEval(awb, 'k'))!.messages, []);
  assert.equal(tms.ships.get(awb)!.optedOut, true);
});
test('STOP holds locally while the TMS is down, and on the customer\'s other shipments', async () => {
  const svc = await service(); svc.liveTenant = svc.addTenant('live');
  const [a, b] = [tms.add('CUSTOMER_NOT_REACHABLE'), tms.add('ADDRESS_ISSUE')];
  await svc.poll(true);
  const c = svc.contact(svc.store.get('shipment', `${svc.liveTenant}:${a}`)!);
  tms.chaos = { down: true };
  await svc.agent.receive(c.id, 'STOP');
  tms.chaos = {};
  assert.equal(c.status, 'opted_out');
  assert.equal(svc.contact(svc.store.get('shipment', `${svc.liveTenant}:${b}`)!).messages.length, 0);
});
test('STOP also works during human takeover', async () => {
  const svc = await service(), c = (await svc.startEval(tms.add('CUSTOMER_NOT_REACHABLE'), 'k'))!;
  await svc.agent.take(c, 'desk');
  assert.equal((await svc.agent.receive(c.id, 'tomorrow evening')).length, 0);
  await svc.agent.receive(c.id, 'STOP');
  await assert.rejects(svc.agent.humanSay(c, 'hello'));
});
test('one reminder only, then a voice call, then the desk', async () => {
  const svc = await service(), c = (await svc.startEval(tms.add('CUSTOMER_NOT_REACHABLE', 'ta'), 'k'))!;
  const later = (min: number) => Date.parse(c.lastAgentAt) + min * 60_000;
  await svc.silence(later(1)); assert.equal(c.messages.length, 1);
  await svc.silence(later(config.reminderMinutes + 1)); await svc.silence(later(1)); assert.equal(c.messages.length, 2);
  await svc.silence(later(config.handoffMinutes + 1)); assert.equal(c.voice, 'ringing');
  await svc.silence(later(10)); assert.equal(c.status, 'needs_human'); assert.equal(c.outcome, 'no_reply'); assert.equal(c.messages.length, 2);
});
test('Sundays and passed slots are refused with alternatives', async () => {
  const friday = new Date('2026-12-25T13:00:00Z'); // 18:30 IST
  const svc = new Service({ store: new Store({}), tms: { base: tms.base }, now: () => friday, llm: null }); await svc.store.init();
  const c = (await svc.startEval(tms.add('CUSTOMER_NOT_REACHABLE'), 'k'))!;
  assert.match((await svc.agent.receive(c.id, 'day after tomorrow morning'))[0].text, /Sundays.*Saturday, 26 December \/ Monday, 28 December/s);
  assert.match((await svc.agent.receive(c.id, 'today morning'))[0].text, /no longer available/);
});
test('tenant keys are encrypted at rest', () => { const s = seal('tms_secret'); assert.ok(!s.includes('tms_')); assert.equal(open(s), 'tms_secret'); });
