import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
process.env.EVAL_HOOKS = '1';
const { createApp } = await import('../src/server.ts');
const { Service } = await import('../src/service.ts');
const { Store } = await import('../src/store.ts');
const { MockTms } = await import('./mock-tms.ts');
const { config } = await import('../src/config.ts');
console.log = () => {};
let server: Server, base = '', cookie = '';
const tms = await new MockTms({ loseResponse: 0.3, error500: 0.1 }).start();
const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5, maxAttempts: 10 }, llm: null });
const call = async (method: string, path: string, body?: unknown) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null), headers: r.headers }; };
before(async () => { await svc.store.init(); server = createApp(svc).listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(async () => { server.closeAllConnections(); server.close(); await tms.stop(); });

test('eval hooks keep the published contract', async () => {
  const awb = tms.add('CUSTOMER_REFUSED', 'hi');
  const a = await call('POST', '/api/eval/conversations', { awb, tms_api_key: 'k' });
  assert.equal(a.status, 200); assert.deepEqual(Object.keys(a.body).sort(), ['conversation_id', 'messages']); assert.deepEqual(Object.keys(a.body.messages[0]), ['text']);
  const again = await call('POST', '/api/eval/conversations', { awb, tms_api_key: 'k' });
  assert.equal(again.body.conversation_id, a.body.conversation_id);
  await call('POST', `/api/eval/conversations/${a.body.conversation_id}/messages`, { text: 'अब नहीं चाहिए, वापस ले जाइए।' });
  const b = await call('POST', `/api/eval/conversations/${a.body.conversation_id}/messages`, { text: 'हाँ, सही है' });
  assert.deepEqual(Object.keys(b.body), ['messages']); assert.equal(tms.ships.get(awb)!.status, 'RTO_CONFIRMED');
  assert.equal((await call('POST', '/api/eval/conversations', { awb: 'DLVNOPE', tms_api_key: 'k' })).status, 404);
  assert.equal((await call('POST', '/api/eval/conversations', { awb })).status, 400);
  assert.equal((await call('POST', '/api/eval/conversations/nope/messages', { text: 'x' })).status, 404);
});
test('the console needs a login, and a forged cookie fails', async () => {
  assert.equal((await call('GET', '/api/ops/metrics')).status, 401);
  assert.equal((await call('POST', '/api/login', { user: config.opsUser, password: 'nope' })).status, 401);
  cookie = 'ops=' + Buffer.from(config.opsUser).toString('base64url') + '.9999999999999.' + 'a'.repeat(64);
  assert.equal((await call('GET', '/api/ops/metrics')).status, 401);
  const ok = await call('POST', '/api/login', { user: config.opsUser, password: config.opsPassword });
  cookie = ok.headers.get('set-cookie')!.split(';')[0];
  assert.equal((await call('GET', '/api/ops/metrics?source=all')).status, 200);
});
test('takeover: the agent goes quiet, the desk books, the timeline shows who did it', async () => {
  const awb = tms.add('CUSTOMER_NOT_REACHABLE');
  const { body } = await call('POST', '/api/eval/conversations', { awb, tms_api_key: 'k' });
  const p = `/api/ops/conversations/${body.conversation_id}`;
  assert.equal((await call('POST', p + '/say', { text: 'hi' })).status, 409);
  await call('POST', p + '/take'); await call('POST', p + '/say', { text: 'This is Fatima from the desk' });
  const d = (await call('GET', p)).body;
  assert.ok(!('token' in d)); assert.doesNotMatch(JSON.stringify(d), /9167021521/);
  const r = await call('POST', p + '/outcome', { type: 'reattempt', ...d.slots.at(-1) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await call('POST', p + '/release');
  const e = (await call('GET', p)).body;
  assert.equal(e.status, 'resolved'); assert.ok(e.shipment.timeline.some((x: { type: string; actor: string }) => x.type === 'REATTEMPT_SCHEDULED' && x.actor === 'ops'));
  assert.equal(tms.writes.filter((w) => w.awb === awb).length, 1);
});
test('customer links work by token only', async () => {
  const c = svc.store.all('conversation')[0];
  assert.equal((await call('GET', '/api/chat/' + c.id)).status, 404);
  assert.equal((await call('GET', '/api/chat/' + c.token)).status, 200);
});
test('the 3D street hears of a booking only once the TMS holds it', async () => {
  const awb = tms.add('CUSTOMER_NOT_REACHABLE');
  const { body } = await call('POST', '/api/eval/conversations', { awb, tms_api_key: 'k' });
  const link = '/api/chat/' + svc.store.get('conversation', body.conversation_id)!.token, say = (text: string) => call('POST', `/api/eval/conversations/${body.conversation_id}/messages`, { text });
  await say('tomorrow evening');
  const before = (await call('GET', link)).body; assert.equal(before.status, 'confirming'); assert.equal(before.booking, null);
  await say('yes');
  const after = (await call('GET', link)).body; assert.equal(after.status, 'resolved'); assert.equal(after.booking.slot, 'evening');
  assert.equal(tms.writes.filter((w) => w.awb === awb).length, 1);
});
test('browser libraries come from an allow-list, and the pages load nothing from other sites', async () => {
  for (const n of ['three.module.js', 'three.core.js', 'anek-latin.woff2', 'anek-devanagari.woff2', 'anek-tamil.woff2']) assert.equal((await fetch(base + '/vendor/' + n)).status, 200, n);
  for (const n of ['..%2f..%2f.env', 'package.json', '__proto__', 'constructor']) assert.equal((await fetch(base + '/vendor/' + n)).status, 404, n);
  const page = await fetch(base + '/'); assert.match(page.headers.get('content-security-policy')!, /default-src 'self'/); assert.doesNotMatch(await page.text(), /(src|href)="https?:/);
});
