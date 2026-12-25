import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { config } from '../src/config.ts';
import { viewOf } from '../src/metrics.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Reason } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';

/** Found by working a shift at the desk. */
const NOW = new Date('2026-12-25T03:30:00Z'), EVENING = { booking: { date: '2026-12-26', slot: 'evening' as const } }; // Friday, 9 in the morning in India
let tms: MockTms, svc: Service;
before(async () => { tms = await new MockTms().start(); tms.now = () => NOW; svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => NOW, llm: null }); await svc.store.init(); });
after(() => tms.stop());
async function taken(reason: Reason, ...turns: string[]) {
  const awb = tms.add(reason, 'en'), c = (await svc.startEval(awb, 'k'))!, say = (t: string) => svc.agent.receive(c.id, t);
  for (const t of turns) await say(t);
  await svc.agent.take(c, 'desk');
  return { c, say, awb, last: () => c.messages.at(-1)!, writes: () => tms.writes.filter((w) => w.awb === awb) };
}

test('a new address or online payment keeps the chat with the person until a day is booked', async () => {
  const { c, writes } = await taken('ADDRESS_ISSUE', 'I want to talk to a person');
  await svc.agent.humanCommit(c, { address: { line1: '12, Gandhi Street', landmark: 'Temple', city: 'Chennai', pincode: '600017' } }); assert.equal(c.status, 'human');
  await svc.agent.humanCommit(c, { prepaid: true }); assert.equal(c.status, 'human');
  await svc.agent.humanCommit(c, EVENING); assert.equal(c.status, 'resolved'); assert.equal(viewOf(c), 'done');
  assert.deepEqual(writes().map((w) => w.action), ['address', 'payment-mode', 'reattempt']);
});

test('booking a visit closes the alert about a stranger at the door', async () => {
  const { c } = await taken('CUSTOMER_NOT_REACHABLE', 'someone is at my door asking for an OTP');
  assert.equal(c.atDoor, true); await svc.agent.humanCommit(c, EVENING); assert.equal(c.atDoor, false); assert.equal(viewOf(c), 'done');
});

test('a chat given back with an unanswered message is answered, not forgotten', async () => {
  const { c, say, last, writes } = await taken('CUSTOMER_NOT_REACHABLE', 'I want to talk to a person');
  assert.deepEqual(await say('tomorrow'), []); await say('evening');
  await svc.agent.release(c); assert.equal(last().from, 'agent'); assert.match(last().text, /26 December, evening/); assert.equal(c.status, 'confirming'); assert.equal(writes().length, 0);
  await say('yes'); assert.equal(writes().length, 1);
});

test('a chat given back after the desk answered stays quiet', async () => {
  const { c, say } = await taken('CUSTOMER_NOT_REACHABLE', 'I want to talk to a person');
  await say('hello'); await svc.agent.humanSay(c, 'Hello, how can I help?'); const n = c.messages.length;
  await svc.agent.release(c); assert.equal(c.messages.length, n);
});

test('the desk can close a chat without a TMS change, and the customer can open it again', async () => {
  const { c, say, writes } = await taken('CUSTOMER_NOT_REACHABLE', 'I want to talk to a person');
  await svc.agent.close(c); assert.equal(viewOf(c), 'done'); assert.equal(writes().length, 0);
  await assert.rejects(svc.agent.close(c), /Take over/);
  await say('tomorrow evening'); assert.equal(c.status, 'confirming');
});

test('when the TMS refuses a desk update, the desk hears it and the customer does not', async () => {
  const { c, writes } = await taken('ADDRESS_ISSUE', 'I want to talk to a person'), n = c.messages.length;
  await assert.rejects(svc.agent.humanCommit(c, { address: { line1: '1, Main Road', city: 'Agartala', pincode: '799001' } }), /TMS refused/);
  assert.equal(c.status, 'human'); assert.equal(c.messages.length, n); assert.equal(writes().length, 0);
});

test('a second booking made while the TMS is down replaces the first', async () => {
  const { c, awb } = await taken('CUSTOMER_NOT_REACHABLE', 'I want to talk to a person');
  tms.chaos.down = true; await svc.agent.humanCommit(c, EVENING); assert.equal(c.status, 'syncing');
  await svc.agent.take(c, 'desk'); await svc.agent.humanCommit(c, { booking: { date: '2026-12-28', slot: 'morning' } }); tms.chaos.down = false;
  for (const o of svc.store.all('outbox')) o.createdAt = new Date(Date.now() - 60_000).toISOString();
  await svc.drainOutbox(); assert.deepEqual(tms.ships.get(awb)!.next, { date: '2026-12-28', slot: 'morning' }); assert.equal(tms.writes.filter((w) => w.awb === awb).length, 1); assert.equal(c.status, 'resolved');
});

test('a call the desk places stops ringing by itself', async () => {
  const awb = tms.add('COD_NOT_READY', 'en'), c = (await svc.startEval(awb, 'k'))!; await svc.agent.noReply(c); await svc.agent.ring(c); assert.equal(c.voice, 'ringing');
  await svc.silence(Date.parse(c.lastAgentAt!) + (config.voiceRingSeconds + 1) * 1000); assert.equal(c.voice, 'missed'); assert.equal(c.status, 'needs_human');
});
