// Faults found by reading the code rather than by a failing run: each would have stopped the app until a person noticed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { config } from '../src/config.ts';
import { checkDate } from '../src/dates.ts';
import { createApp } from '../src/server.ts';
import { read } from '../src/nlu.ts';
import { keepAwake, Service, workingDay } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { TmsError } from '../src/tms.ts';
import type { Conversation } from '../src/types.ts';
import { evening, MockTms } from './mock-tms.ts';
const lines: string[] = []; console.log = (x: string) => { lines.push(x); }; config.worker = false;
const setup = async () => { const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, maxAttempts: 1, backoffMs: 1 }, llm: null }); await svc.init(); return { tms, svc }; };

test('one broken item in the retry queue does not hold up the bookings behind it', async () => {
  const { tms, svc } = await setup(), chats: Conversation[] = [];
  for (let i = 0; i < 2; i++) { const c = (await svc.startEval(tms.add('CUSTOMER_NOT_REACHABLE'), 'k'))!; await svc.agent.receive(c.id, evening.en); chats.push(c); }
  tms.chaos.down = true; for (const c of chats) { await svc.agent.receive(c.id, 'yes'); assert.equal(c.status, 'syncing'); } tms.chaos.down = false;
  const items = svc.store.all('outbox').filter((o) => o.state === 'pending'); assert.equal(items.length, 2);
  items.forEach((o, i) => { o.createdAt = new Date(Date.now() - 60_000 + i * 1000).toISOString(); });
  const settle = svc.agent.settle.bind(svc.agent); svc.agent.settle = (c, a, r) => { if (c.id === chats[0].id) throw new TypeError('broken record'); return settle(c, a, r); };
  await svc.drainOutbox();
  assert.equal(chats[1].status, 'resolved'); assert.ok(lines.some((x) => x.includes('outbox.skipped'))); await tms.stop();
});
test('a reset sandbox gets a new key by itself; a key somebody gave us is never replaced', async () => {
  const { tms, svc } = await setup(), awb = tms.add('COD_NOT_READY'), dead = new TmsError(401, 'UNAUTHORIZED', 'x', false); svc.liveTenant = svc.addTenant('old');
  assert.equal(await svc.renewSandbox(new TmsError(503, 'DOWN', 'x', true), async () => 'new'), false);
  assert.equal(await svc.renewSandbox(dead, async () => 'new'), true);
  assert.equal(svc.liveTenant, svc.addTenant('new')); assert.ok(svc.store.get('shipment', `${svc.liveTenant}:${awb}`)); assert.equal(svc.store.get('meta', 'live_tenant')!.value, svc.liveTenant);
  const given = config.tmsKey; config.tmsKey = 'theirs'; try { assert.equal(await svc.renewSandbox(dead, async () => 'other'), false); } finally { config.tmsKey = given; }
  await tms.stop();
});
test('a fault behind a desk button is logged with a reference; a refusal is explained', async () => {
  const { tms, svc } = await setup(), server = createApp(svc).listen(0), base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: object, cookie = '') => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const cookie = (await post('/api/login', { user: config.opsUser, password: config.opsPassword })).headers.get('set-cookie')!.split(';')[0], c = (await svc.startEval(tms.add('COD_NOT_READY'), 'k'))!;
  const no = await post(`/api/ops/conversations/${c.id}/say`, { text: 'hi' }, cookie); assert.equal(no.status, 409); assert.match((await no.json()).error, /Take over/);
  svc.agent.take = () => { throw new TypeError('x is undefined'); };
  const bug = await post(`/api/ops/conversations/${c.id}/take`, {}, cookie); assert.equal(bug.status, 500); assert.match((await bug.json()).error, /ref \w{8}/); assert.ok(lines.some((x) => x.includes('http.error')));
  server.closeAllConnections(); server.close(); await tms.stop();
});
test('a mistyped number in the settings falls back instead of polling without rest', () => {
  const run = (v: string) => execFileSync(process.execPath, ['--input-type=module', '-e', `import { config } from ${JSON.stringify(new URL('../src/config.ts', import.meta.url).href)}; console.log(config.pollSeconds)`], { env: { ...process.env, POLL_SECONDS: v } }).toString().trim();
  assert.deepEqual(['1m', '', '30'].map(run), ['60', '60', '30']);
});
test('a hosted server visits itself so that the free host does not stop it, and a failed visit does no harm', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] }); const seen: string[] = [];
  const timer = keepAwake('https://x.example', 5, (async (u: string) => { seen.push(u); if (seen.length === 2) throw new Error('refused'); return new Response('{}', { status: seen.length === 3 ? 502 : 200 }); }) as unknown as typeof fetch);
  t.mock.timers.tick(20 * 60_000); await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(seen, Array(4).fill('https://x.example/healthz')); assert.ok(lines.some((x) => x.includes('awake.failed')) && lines.some((x) => x.includes('awake.refused')));
  clearInterval(timer!); assert.equal(keepAwake('', 5), null); assert.equal(keepAwake('https://x.example', 0), null);
});
test('in our own sandbox, weeks of running do not bury the desk; a real feed keeps its daily cap', async () => {
  const run = async (key: string) => { config.tmsKey = key; const { tms, svc } = await setup(); for (let i = 0; i < 200; i++) tms.add('COD_NOT_READY'); svc.liveTenant = svc.addTenant('k'); await svc.poll(true);
    for (let i = 0; i < 8; i++) await svc.outreach(); const first = svc.store.all('conversation').length;
    for (const c of svc.store.all('conversation')) c.createdAt = '2026-01-01T06:00:00Z'; for (let i = 0; i < 8; i++) await svc.outreach(); await tms.stop(); return [first, svc.store.all('conversation').length - first]; };
  try { assert.deepEqual(await run(''), [60, 3]); assert.deepEqual(await run('theirs'), [60, 60]); } finally { config.tmsKey = ''; }
});
test('the scripted customers never ask for a Sunday, whatever day the desk presses the button', () => {
  const scripts: { customer_turns: string[] }[] = JSON.parse(readFileSync(new URL('../eval/data/demo.json', import.meta.url), 'utf8')); let days = 0;
  for (let d = 21; d < 28; d++) { const now = new Date(`2026-12-${d}T05:00:00Z`);
    for (const t of scripts.flatMap((x) => x.customer_turns)) { const { date } = read(workingDay(t, now), { now, lang: 'en', addressMode: false }); if (date) { days++; assert.equal(checkDate(date, undefined, now), null, `${d} December: ${t}`); } } }
  assert.ok(days >= 70, String(days));
});

for (const late of ['request', 'answer'] as const) test(`a retry of an old slot with a slow ${late} never wins over the customer's newer choice`, async (t) => {
  const now = new Date('2026-12-21T05:00:00Z'), tms = await new MockTms().start(), real = globalThis.fetch; tms.now = () => now; t.after(() => { globalThis.fetch = real; return tms.stop(); });
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => now, llm: null }); await svc.store.init();
  const awb = tms.add('CUSTOMER_NOT_REACHABLE'), c = (await svc.startEval(awb, 'k'))!;
  tms.chaos = { noWrites: true }; await svc.agent.receive(c.id, 'tomorrow evening'); await svc.agent.receive(c.id, 'yes'); assert.equal(c.status, 'syncing'); tms.chaos = {};
  const old = svc.store.all('outbox').find((o) => o.state === 'pending')!; old.createdAt = new Date(Date.now() - 60_000).toISOString();
  let reached = () => {}; const started = new Promise<void>((r) => { reached = r; }), slow = () => new Promise((r) => setTimeout(r, 400));
  globalThis.fetch = async (url, init) => {
    if ((init?.headers as Record<string, string> | undefined)?.['idempotency-key'] !== old.id) return real(url, init);
    reached(); if (late === 'request') await slow(); const answer = await real(url, init); if (late === 'answer') await slow(); return answer;
  };
  const retry = svc.drainOutbox(true); await started; // the old slot is on its way when the customer changes their mind
  await svc.agent.receive(c.id, 'actually wednesday morning instead'); await svc.agent.receive(c.id, 'yes'); await retry;
  const wanted = { date: '2026-12-23', slot: 'morning' };
  assert.deepEqual(tms.ships.get(awb)!.next, wanted, 'the TMS holds the newer choice'); assert.deepEqual(svc.agent.shipmentOf(c).applied.booking, wanted, 'and so do we');
  assert.match(c.messages.at(-1)!.text, /Wednesday, 23 December, morning/); assert.equal(c.status, 'resolved');
});

for (const by of ['nobody', 'the hub'] as const) test(`a timed-out old booking that lands after the new one is put right${by === 'nobody' ? '' : ', but a change made by the hub is left alone'}`, async (t) => {
  const now = new Date('2026-12-21T05:00:00Z'), tms = await new MockTms().start(); tms.now = () => now; t.after(() => tms.stop());
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => now, llm: null }); await svc.store.init();
  const awb = tms.add('CUSTOMER_NOT_REACHABLE'), c = (await svc.startEval(awb, 'k'))!, due = () => { for (const o of svc.store.all('outbox')) if (o.recheck) o.recheck.at = new Date(0).toISOString(); };
  tms.chaos = { noWrites: true }; await svc.agent.receive(c.id, 'tomorrow evening'); await svc.agent.receive(c.id, 'yes'); assert.equal(c.status, 'syncing'); tms.chaos = {};
  const old = svc.store.all('outbox').find((o) => o.state === 'pending')!;
  await svc.agent.receive(c.id, 'actually wednesday morning instead'); await svc.agent.receive(c.id, 'yes'); assert.equal(old.error, 'SUPERSEDED');
  await svc.readBack(); assert.equal(old.recheck!.left, 3, 'not before it is due');
  // The old request was only slow. It arrives now, under its own key, straight at the TMS.
  await svc.client(svc.agent.shipmentOf(c).tenant)!.write(awb, 'reattempt', old.payload, old.id); assert.equal(tms.ships.get(awb)!.next!.date, '2026-12-22');
  if (by === 'the hub') tms.ships.get(awb)!.next = { date: '2026-12-24', slot: 'afternoon' };
  const said = c.messages.length, writes = tms.writes.length; due(); await svc.readBack();
  assert.deepEqual(tms.ships.get(awb)!.next, by === 'the hub' ? { date: '2026-12-24', slot: 'afternoon' } : { date: '2026-12-23', slot: 'morning' });
  assert.equal(tms.writes.length - writes, by === 'the hub' ? 0 : 1); assert.equal(c.messages.length, said, 'the customer already heard the right thing');
  for (let i = 0; i < 4; i++) { due(); await svc.readBack(); } assert.equal(old.recheck, undefined, 'it stops looking'); assert.equal(tms.writes.length - writes, by === 'the hub' ? 0 : 1);
});
test('an old return that lands after a new booking is put right, also when the TMS is down at first', async (t) => {
  const now = new Date('2026-12-21T05:00:00Z'), tms = await new MockTms().start(); tms.now = () => now; t.after(() => tms.stop());
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5, maxAttempts: 1 }, now: () => now, llm: null }); await svc.store.init();
  const awb = tms.add('CUSTOMER_REFUSED'), c = (await svc.startEval(awb, 'k'))!, s = svc.agent.shipmentOf(c), due = () => { for (const o of svc.store.all('outbox')) if (o.recheck) o.recheck.at = new Date(0).toISOString(); };
  tms.chaos = { noWrites: true }; await svc.outbox.write(s, c.id, 'rto', { reason: 'x' }, 'agent'); tms.chaos = {}; await svc.outbox.write(s, c.id, 'reattempt', { date: '2026-12-23', slot: 'morning' }, 'agent');
  const old = svc.store.all('outbox').find((o) => o.action === 'rto')!; await svc.client(s.tenant)!.write(awb, 'rto', old.payload, old.id); assert.equal(tms.ships.get(awb)!.status, 'RTO_CONFIRMED');
  tms.chaos = { down: true }; due(); await svc.readBack(); assert.equal(old.recheck!.left, 3, 'a check that failed is not counted');
  tms.chaos = { noWrites: true }; due(); await svc.readBack(); const said = c.messages.length; assert.equal(svc.store.all('outbox').filter((o) => o.repair && o.state === 'pending').length, 1);
  tms.chaos = {}; for (const o of svc.store.all('outbox')) o.createdAt = new Date(Date.now() - 60_000).toISOString(); await svc.drainOutbox();
  assert.deepEqual(tms.ships.get(awb)!.next, { date: '2026-12-23', slot: 'morning' }); assert.equal(c.messages.length, said); assert.equal(s.applied.booking!.date, '2026-12-23');
});
