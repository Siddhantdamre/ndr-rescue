import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
process.env.EVAL_HOOKS = '1';
const { createApp } = await import('../src/server.ts');
const { Service } = await import('../src/service.ts');
const { Store } = await import('../src/store.ts');
const { evening, MockTms } = await import('./mock-tms.ts');
const { config } = await import('../src/config.ts');
const { locate } = await import('../src/geo.ts');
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
  assert.equal((await call('GET', '/api/login')).body.signedIn, false);
  assert.equal((await call('POST', '/api/login', { user: config.opsUser, password: 'nope' })).status, 401);
  cookie = 'ops=' + Buffer.from(config.opsUser).toString('base64url') + '.9999999999999.' + 'a'.repeat(64);
  assert.equal((await call('GET', '/api/ops/metrics')).status, 401);
  assert.equal((await call('POST', '/api/login', { user: ` ${config.opsUser.toUpperCase()} `, password: ` ${config.opsPassword}\n` })).status, 200);
  assert.equal((await call('POST', '/api/login', { user: config.opsUser, password: config.opsPassword.toUpperCase() })).status, 401);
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
test('STOP is heard on the page even after too many messages in a minute', async () => {
  const c = (await svc.startDemo('CUSTOMER_NOT_REACHABLE', 'en', 'Demo Customer'))!, say = (text: string) => call('POST', '/api/chat/' + c.token, { text }); for (let i = 0; i < 40; i++) await say('🙂');
  assert.equal((await say('hello')).status, 429); assert.equal((await say('STOP')).status, 200); assert.equal(c.status, 'opted_out'); assert.equal((await say('STOP')).status, 429, 'one STOP opens the way, not a flood of them');
});
test('the 3D street hears of a booking only once the TMS holds it', async () => {
  const awb = tms.add('CUSTOMER_NOT_REACHABLE');
  const { body } = await call('POST', '/api/eval/conversations', { awb, tms_api_key: 'k' });
  const link = '/api/chat/' + svc.store.get('conversation', body.conversation_id)!.token, say = (text: string) => call('POST', `/api/eval/conversations/${body.conversation_id}/messages`, { text });
  await say(evening.en);
  const before = (await call('GET', link)).body; assert.equal(before.status, 'confirming'); assert.equal(before.booking, null);
  await say('yes');
  const after = (await call('GET', link)).body; assert.equal(after.status, 'resolved'); assert.equal(after.booking.slot, 'evening');
  assert.equal(tms.writes.filter((w) => w.awb === awb).length, 1);
});
test('browser libraries come from an allow-list, and the pages load nothing from other sites', async () => {
  for (const n of ['three.module.js', 'three.core.js', 'maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css', 'anek-latin.woff2', 'anek-devanagari.woff2', 'anek-tamil.woff2']) assert.equal((await fetch(base + '/vendor/' + n)).status, 200, n);
  for (const n of ['..%2f..%2f.env', 'package.json', '__proto__', 'constructor']) assert.equal((await fetch(base + '/vendor/' + n)).status, 404, n);
  const page = await fetch(base + '/'); assert.match(page.headers.get('content-security-policy')!, /default-src 'self'/); assert.doesNotMatch(await page.text(), /<(?!a )[^>]*(src|href)="https?:/); // links to click are fine, things that load are not
});
test('the map gives counts by pincode and no personal data, and only its page and worker may reach the tile host', async () => {
  const signedIn = cookie; cookie = ''; assert.equal((await call('GET', '/api/ops/map')).status, 401); cookie = signedIn;
  const rows = svc.store.all('conversation').map((c) => svc.agent.shipmentOf(c)), d = (await call('GET', '/api/ops/map?source=all')).body;
  const total = d.places.reduce((n: number, p: { total: number }) => n + p.total, 0);
  assert.equal(total + d.unplaced, rows.length); assert.ok(total > 0);
  for (const p of d.places) assert.deepEqual(Object.keys(p).sort(), ['city', 'disputed', 'exact', 'key', 'label', 'lat', 'lon', 'queue', 'reasons', 'rescued', 'total', 'urgent']);
  const said = JSON.stringify(d); for (const s of rows) { assert.ok(!said.includes(s.awb)); assert.ok(!said.includes(s.customer.name)); assert.ok(!said.includes(s.address.line1)); }
  const csp = async (path: string) => (await fetch(base + path)).headers.get('content-security-policy')!;
  assert.match(await csp('/ops'), /connect-src 'self' https:\/\/tiles\.openfreemap\.org;/);
  for (const path of ['/earth', '/vendor/maplibre-gl-worker.mjs']) assert.match(await csp(path), /connect-src 'self' https:\/\/tiles\.openfreemap\.org https:\/\/s3\.amazonaws\.com\/elevation-tiles-prod\/ https:\/\/tiles\.maps\.eox\.at;/, path);
  assert.match(await csp('/earth-tiles.js'), /connect-src 'self' https:\/\/overturemaps-extras-us-west-2\.s3\.us-west-2\.amazonaws\.com https:\/\/tiles\.openfreemap\.org;/);
  for (const path of ['/', '/api/chat/x', '/vendor/three.module.js']) assert.doesNotMatch(await csp(path), /openfreemap|amazonaws|eox/, path);
});
test('an address is placed by pincode, then by city, and never guessed', () => {
  const at = (city: string, pincode: string) => locate({ city, pincode });
  assert.deepEqual([at('Delhi', '110001')!.exact, at('Delhi', '110001')!.key], [true, '110001']);
  assert.deepEqual([at(' patna ', '800047')!.exact, at(' patna ', '800047')!.key], [false, 'Patna']);
  assert.equal(at('Atlantis', '999999'), null); assert.equal(at('Atlantis', 'constructor'), null);
});
test('the word lists come in the customer\'s language and hold nothing personal; routes refuse nonsense before asking anybody', async () => {
  const hi = (await call('GET', '/api/words?lang=hi')).body, n = (x: { items: string[] }[]) => x.reduce((a, g) => a + g.items.length, 0); assert.equal(n(hi.tell), 130); assert.equal(n(hi.ask), 51); assert.match(hi.tell[0].items[0], /\p{Script=Devanagari}/u);
  assert.equal((await call('GET', '/api/words?lang=xx')).status, 200); assert.equal((await call('GET', '/api/route?from=1,2&to=evil')).status, 400); assert.equal((await call('GET', '/api/route?from=10,10&to=50,50')).status, 422); assert.equal((await call('GET', '/api/route')).status, 400);
});
