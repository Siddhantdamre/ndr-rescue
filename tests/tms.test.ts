import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { TmsClient, TmsError } from '../src/tms.ts';
import { MockTms } from './mock-tms.ts';

console.log = () => {};
const NOW = new Date('2026-12-21T05:00:00Z');
let tms: MockTms;
before(async () => { tms = await new MockTms().start(); tms.now = () => NOW; });
after(() => tms.stop());
const fast = () => ({ base: tms.base, limit: 1e9, backoffMs: 5, timeoutMs: 400, maxAttempts: 6 });
const service = async (o = {}, store = new Store({})) => { const s = new Service({ store, tms: { ...fast(), ...o }, now: () => NOW, llm: null }); await s.store.init(); return s; };
const chat = async (svc: Service, awb: string, turns: string[]) => { const c = (await svc.startEval(awb, 'k'))!; const out: string[] = []; for (const t of turns) out.push((await svc.agent.receive(c.id, t)).map((m) => m.text).join('\n')); return { c, out }; };
const writes = (awb: string) => tms.writes.filter((w) => w.awb === awb);

test('a write whose response is lost is retried with the same key and booked once', async () => {
  const svc = await service(), awb = tms.add('CUSTOMER_NOT_REACHABLE');
  const { c } = await chat(svc, awb, ['tomorrow evening']);
  tms.chaos = { loseNext: 2 };
  const before = tms.requests;
  const [reply] = await svc.agent.receive(c.id, 'yes');
  tms.chaos = {};
  assert.equal(writes(awb).length, 1);
  assert.equal(tms.requests - before, 2);
  assert.match(reply.text, /scheduled/);
});
test('a write that hangs past the timeout is booked once', async () => {
  const svc = await service(), awb = tms.add('CUSTOMER_NOT_REACHABLE');
  tms.chaos = { hang: 1 };
  await chat(svc, awb, ['tomorrow evening', 'yes']);
  tms.chaos = {};
  assert.equal(writes(awb).length, 1);
});
test('two simultaneous yes messages book once', async () => {
  const svc = await service(), awb = tms.add('CUSTOMER_NOT_REACHABLE');
  const { c } = await chat(svc, awb, ['tomorrow evening']);
  await Promise.all([svc.agent.receive(c.id, 'yes'), svc.agent.receive(c.id, 'yes')]);
  assert.equal(writes(awb).length, 1);
});
test('a second conversation for the same shipment does not book the same slot again', async () => {
  const svc = await service(), awb = tms.add('CUSTOMER_NOT_REACHABLE');
  await chat(svc, awb, ['tomorrow evening', 'yes']);
  await chat(svc, awb, ['tomorrow evening', 'yes']);
  assert.equal(writes(awb).length, 1);
});
test('changing A to B and back to A sends three distinct keys', async () => {
  const svc = await service(), awb = tms.add('CUSTOMER_NOT_REACHABLE');
  await chat(svc, awb, ['tomorrow evening', 'yes', 'tomorrow morning', 'yes', 'tomorrow evening', 'yes']);
  assert.equal(new Set(writes(awb).map((w) => w.key)).size, 3);
  assert.equal(tms.ships.get(awb)!.next!.slot, 'evening');
});
test('when the TMS is down the customer is not told it is done, and the write lands later exactly once, even after a restart', async () => {
  const path = `data/test-${process.pid}.db`;
  const { rmSync } = await import('node:fs');
  const first = await service({ maxAttempts: 2 }, new Store({ sqlitePath: path })), awb = tms.add('CUSTOMER_NOT_REACHABLE');
  const { c } = await chat(first, awb, ['tomorrow evening']);
  tms.chaos = { down: true };
  const [reply] = await first.agent.receive(c.id, 'yes');
  assert.match(reply.text, /still being saved/); assert.doesNotMatch(reply.text, /scheduled/); assert.equal(c.status, 'syncing');
  tms.chaos = {};
  await first.store.close();
  const second = await service({}, new Store({ sqlitePath: path }));
  for (const o of second.store.all('outbox')) o.createdAt = '2026-01-01T00:00:00Z';
  await second.drainOutbox(); await second.drainOutbox();
  const again = second.store.get('conversation', c.id)!;
  assert.equal(writes(awb).length, 1); assert.equal(again.status, 'resolved'); assert.equal(again.outcome, 'reattempt');
  await second.store.close();
  for (const x of ['', '-wal', '-shm']) rmSync(path + x, { force: true });
});
test('client errors are not retried', async () => {
  const awb = tms.add('ADDRESS_ISSUE'), before = tms.requests;
  await assert.rejects(new TmsClient('k', fast()).write(awb, 'reattempt', { date: '2026-12-27', slot: 'morning' }, 'x1'), (e: TmsError) => e.code === 'BAD_DATE' && !e.transient);
  assert.equal(tms.requests - before, 1);
});
test('429 waits for Retry-After, and 40 parallel calls all succeed', async () => {
  tms.chaos = { limit: 20 };
  const client = new TmsClient('k', { ...fast(), maxAttempts: 8 });
  const res = await Promise.all(Array.from({ length: 40 }, () => client.pincode('400021')));
  tms.chaos = {};
  assert.ok(res.every((r) => r.serviceable));
});
test('the local limiter spaces requests and leaves room for customers', async () => {
  const client = new TmsClient('k', { ...fast(), limit: 10, windowMs: 600 });
  const t = Date.now();
  const background = (async () => { let n = 0; for await (const _ of client.openNdrs()) n++; return n; })();
  await Promise.all(Array.from({ length: 11 }, () => client.pincode('400021')));
  await background;
  assert.ok(Date.now() - t >= 500);
});
test('pagination reads every page once', async () => {
  const other = await new MockTms().start();
  for (let i = 0; i < 125; i++) other.add('CUSTOMER_NOT_REACHABLE');
  const svc = await service({ base: other.base });
  svc.liveTenant = svc.addTenant('live');
  await svc.poll(true);
  assert.equal(svc.store.all('shipment').length, 125);
  const late = other.add('ADDRESS_ISSUE'), before = other.requests;
  await svc.poll(false);
  assert.ok(svc.store.get('shipment', `${svc.liveTenant}:${late}`));
  assert.ok(other.requests - before <= 2);
  await other.stop();
});
