// Attacks on the sign-in, the links and the pages. Each one worked, or had no test, before 26 December.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { config } from '../src/config.ts';
import { createApp } from '../src/server.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from './mock-tms.ts';
console.log = () => {}; config.worker = false;
const world = async () => {
  const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9 }, llm: null }); await svc.init();
  const server = createApp(svc).listen(0), base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const go = (path: string, cookie = '', body?: object) => fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie }, body: body && JSON.stringify(body) });
  const signIn = async () => (await go('/api/login', '', { user: config.opsUser, password: config.opsPassword })).headers.get('set-cookie')!.split(';')[0];
  return { tms, svc, go, signIn, close: async () => { server.closeAllConnections(); server.close(); await tms.stop(); } };
};

test('a copied desk cookie is worthless after signing out, and other people stay signed in', async () => {
  const { svc, go, signIn, close } = await world(), mine = await signIn(); await new Promise((r) => setTimeout(r, 5)); const theirs = await signIn();
  assert.equal((await go('/api/ops/metrics', mine)).status, 200); await go('/api/logout', mine, {});
  assert.equal((await go('/api/ops/metrics', mine)).status, 401, 'the old cookie still opens the desk'); assert.equal((await go('/api/ops/metrics', theirs)).status, 200);
  assert.match(svc.store.get('meta', 'signed_out')!.value, /\w/, 'remembered across a restart'); assert.equal((await go('/api/logout', 'ops=a.b.c', {})).status, 200); await close();
});
test('changing the desk password signs everybody out', async () => {
  const { go, signIn, close } = await world(), old = await signIn(), was = config.opsPassword;
  config.opsPassword = 'a-new-password'; try { assert.equal((await go('/api/ops/metrics', old)).status, 401); } finally { config.opsPassword = was; } await close();
});
test('a chat link found long after the delivery no longer opens the chat; a delivery still in progress does', async () => {
  const { svc, tms, go, close } = await world(), c = (await svc.startEval(tms.add('COD_NOT_READY'), 'k'))!, old = new Date(Date.now() - 61 * 86_400_000).toISOString(); c.home = 'cardcardcard';
  c.status = 'resolved'; assert.equal((await go('/api/chat/' + c.token)).status, 200);
  c.createdAt = old; c.lastAgentAt = old; c.lastCustomerAt = old; for (const p of ['/api/chat/' + c.token, '/api/home/' + c.home]) assert.equal((await go(p)).status, 410, p); assert.equal((await go('/api/chat/' + c.token, '', { text: 'hi' })).status, 410);
  c.status = 'needs_human'; assert.equal((await go('/api/chat/' + c.token)).status, 200); await close();
});
test('pages may not load plug-ins or send a form to another site', async () => {
  const { go, close } = await world(); for (const p of ['/', '/ops', '/earth', '/c/x']) { const v = (await go(p)).headers.get('content-security-policy')!; assert.match(v, /object-src 'none'/, p); assert.match(v, /form-action 'self'/, p); } await close();
});
test('in production the server refuses to start with a missing, published or short secret', () => {
  for (const s of ['', 'dev-only-secret-change-me', 'short']) { const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.ts'], { env: { ...process.env, NODE_ENV: 'production', APP_SECRET: s, PORT: '0', SQLITE_PATH: ':memory:', WORKER: '0', OUTSIDE_FEEDS: '0' }, timeout: 6000 }); assert.equal(r.status, 1, JSON.stringify(s)); assert.match(String(r.stderr), /APP_SECRET/); }
});
