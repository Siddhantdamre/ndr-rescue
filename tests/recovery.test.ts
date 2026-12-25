// Faults found by reading the code rather than by a failing run: each would have stopped the app until a person noticed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { config } from '../src/config.ts';
import { createApp } from '../src/server.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { TmsError } from '../src/tms.ts';
import type { Conversation } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';
const lines: string[] = []; console.log = (x: string) => { lines.push(x); }; config.worker = false;
const setup = async () => { const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, maxAttempts: 1, backoffMs: 1 }, llm: null }); await svc.init(); return { tms, svc }; };

test('one broken item in the retry queue does not hold up the bookings behind it', async () => {
  const { tms, svc } = await setup(), chats: Conversation[] = [];
  for (let i = 0; i < 2; i++) { const c = (await svc.startEval(tms.add('CUSTOMER_NOT_REACHABLE'), 'k'))!; await svc.agent.receive(c.id, 'any time tomorrow'); chats.push(c); }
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
