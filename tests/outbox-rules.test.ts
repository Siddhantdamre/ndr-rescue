// Written after breaking src/outbox.ts on purpose, one spot at a time, and finding breaks that no other test noticed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookableSlots } from '../src/dates.ts';
import { config } from '../src/config.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Shipment } from '../src/types.ts';
import { TmsError } from '../src/tms.ts';
import { MockTms } from './mock-tms.ts';
console.log = () => {}; config.worker = false;
const slots = bookableSlots(new Date()), A = slots.at(-1)!, B = slots.at(-2)!, home = { line1: '12, Hill Road', landmark: 'City Mall', city: 'Mumbai', pincode: '400050' };
const setup = async (n = 1) => {
  const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, maxAttempts: 1, backoffMs: 1 }, llm: null }); await svc.init();
  const parcels: Shipment[] = []; for (let i = 0; i < n; i++) { const c = (await svc.startEval(tms.add('ADDRESS_ISSUE'), 'k'))!; parcels.push(svc.agent.shipmentOf(c)); }
  const box = svc.agent['d'].outbox, waiting = () => svc.store.all('outbox').filter((o) => o.state === 'pending').map((o) => `${parcels.findIndex((s) => s.key === o.shipmentKey)} ${o.action}`).sort();
  const send = async () => { tms.chaos.down = false; for (const o of svc.store.all('outbox').filter((x) => x.state === 'pending')) await box.resume(o, svc.store.get('shipment', o.shipmentKey)!, new Date()); };
  return { tms, svc, parcels, box, waiting, send };
};

test('a choice that waits is replaced only by a newer one of the same kind, for the same parcel', async () => {
  const { tms, parcels: [a, b], box, waiting, send } = await setup(2); tms.chaos.down = true;
  await box.write(a, null, 'reattempt', { ...A }, 'agent'); await box.write(b, null, 'reattempt', { ...A }, 'agent'); assert.deepEqual(waiting(), ['0 reattempt', '1 reattempt'], 'another parcel is another choice');
  await box.write(a, null, 'address', { ...home }, 'agent'); await box.write(a, null, 'payment-mode', { mode: 'prepaid' }, 'agent'); assert.deepEqual(waiting(), ['0 address', '0 payment-mode', '0 reattempt', '1 reattempt'], 'an address does not cancel a visit');
  await box.write(a, null, 'reattempt', { ...B }, 'agent'); assert.equal(waiting().length, 4);
  await box.write(b, null, 'rto', { reason: 'x' }, 'agent'); assert.ok(waiting().includes('1 rto') && !waiting().includes('1 reattempt'), 'a return cancels the visit');
  await send();
  const wrote = (awb: string) => tms.writes.filter((w) => w.awb === awb).map((w) => w.action).sort();
  assert.deepEqual(wrote(a.awb), ['address', 'payment-mode', 'reattempt']); assert.deepEqual(wrote(b.awb), ['rto']);
  assert.deepEqual([a.applied.booking?.date, a.applied.booking?.slot], [B.date, B.slot]); await tms.stop();
});

test('what the TMS already holds is not sent a second time, whatever the action', async () => {
  const { tms, parcels: [s], box } = await setup();
  for (const [action, body] of [['address', home], ['payment-mode', { mode: 'prepaid' }], ['reattempt', A], ['opt-out', {}]] as const) for (let i = 0; i < 2; i++) assert.equal((await box.write(s, null, action, { ...body }, 'agent')).state, 'done', action);
  assert.deepEqual(tms.writes.map((w) => w.action), ['address', 'payment-mode', 'reattempt', 'opt-out']); assert.equal(s.applied.optOut, true); await tms.stop();
});

test('an older choice that lands late is corrected; a TMS that holds something else is left alone', async () => {
  const other = { ...home, line1: '7, Park Street' };
  for (const [name, action, old, now, held, fixes] of [
    ['old slot landed last', 'reattempt', A, B, { next_attempt: A }, 1], ['newest slot is there', 'reattempt', A, B, { next_attempt: B }, 0], ['same day, a slot of somebody else', 'reattempt', { date: A.date, slot: 'morning' }, B, { next_attempt: { date: A.date, slot: 'afternoon' } }, 0],
    ['old address landed last', 'address', other, home, { address: other }, 1], ['newest address is there', 'address', other, home, { address: home }, 0], ['only the landmark differs', 'address', { ...home, landmark: 'Temple' }, home, { address: home }, 0], ['an address of somebody else', 'address', other, home, { address: { ...other, pincode: '400001' } }, 0],
  ] as const) {
    const { tms, svc, parcels: [s], box } = await setup(); tms.chaos.down = true;
    await box.write(s, null, action, { ...old }, 'agent'); tms.chaos.down = false; await box.write(s, null, action, { ...now }, 'agent');
    const replaced = svc.store.all('outbox').find((o) => o.error === 'SUPERSEDED')!; assert.ok(replaced?.recheck, name);
    const client = svc.client(s.tenant)!, real = client.shipment.bind(client); client.shipment = async (awb, once) => ({ ...(await real(awb, once)), ...held }) as never;
    const before = tms.writes.length; await box.readBack(replaced, s, new Date()); assert.equal(tms.writes.length - before, fixes, name);
    if (fixes) assert.deepEqual(Object.entries(now).filter(([k]) => k !== 'city').every(([k, v]) => (tms.writes.at(-1)!.body as Record<string, unknown>)[k] === v), true, name);
    await tms.stop();
  }
});

test('a slot that passed during an outage: counted only if that exact slot is in the TMS', async () => {
  for (const [name, held, state] of [['it had landed', A, 'done'], ['another slot that day', { date: A.date, slot: A.slot === 'morning' ? 'evening' : 'morning' }, 'rejected'], ['the same slot another day', { date: '2020-01-01', slot: A.slot }, 'rejected'], ['nothing there', null, 'rejected']] as const) {
    const { tms, svc, parcels: [s], box } = await setup(); tms.chaos.down = true; await box.write(s, null, 'reattempt', { ...A }, 'agent'); tms.chaos.down = false;
    const client = svc.client(s.tenant)!, real = client.shipment.bind(client); client.shipment = async (awb, once) => ({ ...(await real(awb, once)), next_attempt: held }) as never;
    const item = svc.store.all('outbox').find((o) => o.state === 'pending')!, later = new Date(Date.now() + 10 * 86_400_000);
    assert.equal((await box.resume(item, s, later)).state, state, name); assert.equal(tms.writes.length, 0, 'a visit in the past is never booked'); assert.equal(!!s.applied.booking, state === 'done', name); await tms.stop();
  }
});

test('a visit or a return closes the failed delivery; an address does not; a refusal for opting out is remembered', async () => {
  for (const [action, body, open] of [['reattempt', A, false], ['rto', { reason: 'x' }, false], ['address', home, true], ['payment-mode', { mode: 'prepaid' }, true]] as const) { const { tms, parcels: [s], box } = await setup(); s.open = true; await box.write(s, null, action, { ...body }, 'ops'); assert.equal(s.open, open, action); await tms.stop(); }
  const { tms, svc, parcels: [s], box } = await setup(); svc.client(s.tenant)!.write = async () => { throw new TmsError(409, 'OPTED_OUT', 'x', false); };
  assert.equal((await box.write(s, null, 'reattempt', { ...A }, 'agent')).state, 'rejected'); assert.equal(s.applied.optOut, true); await tms.stop();
});

test('a late return is undone only when the customer has a visit booked, and never while a newer choice still waits', async () => {
  for (const [name, returned, waits, fixes] of [['the return landed last', true, false, 1], ['no return there', false, false, 0], ['a newer choice waits', true, true, 0]] as const) {
    const { tms, svc, parcels: [s], box } = await setup(); tms.chaos.down = true; await box.write(s, null, 'rto', { reason: 'x' }, 'agent'); tms.chaos.down = false; await box.write(s, null, 'reattempt', { ...A }, 'agent');
    const replaced = svc.store.all('outbox').find((o) => o.error === 'SUPERSEDED')!, client = svc.client(s.tenant)!, real = client.shipment.bind(client); client.shipment = async (awb, once) => ({ ...(await real(awb, once)), ...(returned ? { status: 'RTO_CONFIRMED' } : {}) }) as never;
    if (waits) { tms.chaos.down = true; await box.write(s, null, 'address', { ...home }, 'agent'); tms.chaos.down = false; }
    const before = tms.writes.length; await box.readBack(replaced, s, new Date()); assert.equal(tms.writes.length - before, fixes, name); await tms.stop();
  }
});
