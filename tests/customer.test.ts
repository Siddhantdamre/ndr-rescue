import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { messy } from '../eval/messy.ts';
import { doorWord } from '../src/doorword.ts';
import { viewOf } from '../src/metrics.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Lang, Reason } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';

/** Found by sitting in the customer's chair: replies that were safe for the TMS and still a disappointment to read. */
const START = new Date('2026-12-25T03:30:00Z'); // Friday, 9 in the morning in India
let now = START, tms: MockTms, svc: Service;
before(async () => { tms = await new MockTms().start(); tms.now = () => now; svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => now, llm: null }); await svc.store.init(); });
after(() => tms.stop());
async function chat(reason: Reason, lang: Lang, ...turns: string[]) {
  now = START;
  const awb = tms.add(reason, lang === 'hinglish' ? null : lang), c = (await svc.startEval(awb, 'k'))!;
  const say = async (t: string) => (await svc.agent.receive(c.id, t)).map((m) => m.text).join('\n');
  let last = ''; for (const t of turns) last = await say(t);
  return { c, say, last, writes: () => tms.writes.filter((w) => w.awb === awb) };
}

test('the customer-chair messages end in the right place', async () => { assert.deepEqual((await messy('messy10')).failures, []); });

test('once a person is promised, small talk does not take the chat off the desk, and a clear day still books', async () => {
  const { c, say, writes } = await chat('CUSTOMER_NOT_REACHABLE', 'en', 'connect me to a person');
  for (const t of ['hello??', 'ok', 'this is useless', 'what is inside']) { assert.match(await say(t), /person will reply/i, t); assert.equal(c.status, 'needs_human', t); assert.deepEqual(svc.agent.choices(c), [], t); }
  await say('tomorrow evening'); await say('yes');
  assert.equal(writes().length, 1); assert.equal(c.status, 'resolved');
});

test('an old question cannot be answered yes after a handoff', async () => {
  const { say, c, writes } = await chat('CUSTOMER_NOT_REACHABLE', 'en', 'tomorrow evening', 'someone is at my door asking for an OTP');
  await say('yes'); assert.equal(writes().length, 0); assert.equal(c.atDoor, true); assert.equal(c.status, 'needs_human');
});

test('a stranger at the door stays on the desk list even if the customer then books a day', async () => {
  const { c, writes } = await chat('CUSTOMER_NOT_REACHABLE', 'en', 'someone is at my door asking for an OTP', 'tomorrow evening', 'yes');
  assert.equal(writes().length, 1); assert.equal(viewOf(c), 'urgent');
  await svc.agent.take(c, 'desk'); await svc.agent.release(c); assert.equal(viewOf(c), 'done');
});

test('after a return the chat stays closed and offers no delivery days', async () => {
  const { c, say, writes } = await chat('CUSTOMER_REFUSED', 'en', 'cancel it', 'yes');
  for (const t of ['ok', 'do not call me', 'will I get my refund?', 'what was in it?']) { await say(t); assert.equal(c.status, 'closed', t); assert.deepEqual(svc.agent.choices(c), [], t); }
  assert.equal(writes().length, 1);
});

test('nobody came to the booked visit: the chat asks for a new slot instead of repeating the old one', async () => {
  for (const t of ['nobody came', 'courier did not come']) {
    const { c, say } = await chat('CUSTOMER_NOT_REACHABLE', 'en', 'today morning', 'yes');
    now = new Date(START.getTime() + 9 * 3600e3);
    assert.match(await say(t), /sorry.*\n?.*Which day/s, t); assert.equal(c.status, 'active');
  }
});

test('"the courier is here" brings the door word', async () => {
  const { c, last } = await chat('CUSTOMER_NOT_REACHABLE', 'en', 'tomorrow evening', 'yes', 'the courier is outside');
  assert.ok(last.includes(doorWord(svc.agent.shipmentOf(c))!.say.en));
});

test('yes, a question or a time is never saved as a place', async () => {
  for (const [lang, t] of [['ta', 'ஆமாம்'], ['hi', 'हाँ है'], ['en', 'yes there is'], ['hinglish', 'haan ji'], ['en', 'why do you need it?'], ['en', 'tomorrow morning']] as [Lang, string][]) {
    const { c } = await chat('ADDRESS_ISSUE', lang, 'flat 12, mg road, pune 411038', t);
    assert.equal(c.draft.landmark ?? c.pending?.address?.landmark, undefined, t);
  }
  for (const [lang, t] of [['hi', 'पता नहीं'], ['en', 'anytime'], ['en', 'the pincode is 411038'], ['en', 'what do you need?']] as [Lang, string][]) assert.equal((await chat('ADDRESS_ISSUE', lang, 'hello', t)).c.draft.line1, undefined, t);
});

test('"anytime" offers the first open slot, and only a yes books it', async () => {
  const { c, say, writes } = await chat('CUSTOMER_NOT_REACHABLE', 'en', 'any day is fine');
  assert.equal(c.status, 'confirming'); assert.equal(writes().length, 0); await say('ok'); assert.equal(writes().length, 1);
  for (const t of ['dont call me anytime', 'not any day this week', 'no calls please, i am in meetings all day']) assert.equal((await chat('CUSTOMER_NOT_REACHABLE', 'en', t)).c.pending, null, t);
});

test('a question about payment never switches the payment', async () => {
  for (const t of ['is this order prepaid?', 'was this parcel already paid?', 'can I pay half now']) { const { c, last } = await chat('COD_NOT_READY', 'en', t); assert.equal(c.pending, null, t); assert.equal(c.status, 'active', t); assert.match(last, /₹399/, t); }
});
