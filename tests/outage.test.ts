// The whole product, through its web address, while the client's system fails and recovers at random and our own server is killed in between.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { config } from '../src/config.ts';
import { PRACTICE } from '../src/practice.ts';
import { createApp } from '../src/server.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from './mock-tms.ts';
console.log = () => {}; config.worker = false; config.evalHooks = true;

/** The same numbers every time, so that a failure can be played again: SEED=5 node --test tests/outage.test.ts */
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const REASONS = ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'COD_NOT_READY', 'CUSTOMER_REFUSED', 'FUTURE_DELIVERY_REQUESTED'], YES = { en: 'yes', hinglish: 'haan', hi: 'हाँ', ta: 'ஆம்' } as const;
const SLOT = { en: 'monday evening', hinglish: 'somvaar shaam', hi: 'सोमवार शाम', ta: 'திங்கட்கிழமை மாலை' } as const, NOISE = ['ok', '1', 'where is my parcel?', 'is it free?', '🙏', 'the guard has the cash', 'zzz'];

test('outages at random, restarts in between, forty customers at once: every promise on the screen is true in the system behind it', async () => {
  const seed = Number(process.env.SEED ?? 7), rand = dice(seed), some = <T>(l: readonly T[]) => l[Math.floor(rand() * l.length)], path = join(tmpdir(), `ndr-outage-${process.pid}.db`), now = new Date('2026-12-26T06:00:00Z'), tms = await new MockTms().start(); tms.now = () => now;
  const start = async () => { const svc = new Service({ store: new Store({ sqlitePath: path }), tms: { base: tms.base, limit: 1e9, backoffMs: 1, maxAttempts: 2 }, now: () => now, llm: null }); await svc.store.init(); svc.loaded = true; svc.liveTenant = svc.addTenant('live'); const server = createApp(svc).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); return { svc, server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }; };
  let app = await start(); const chats: { token: string; lang: keyof typeof YES }[] = [];
  const send = async (path: string, body: unknown) => { const r = await fetch(app.base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.${Math.floor(rand() * 250)}.${Math.floor(rand() * 250)}` }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const view = async (t: string) => (await fetch(`${app.base}/api/chat/${t}`)).json();
  try {
    for (let round = 0; round < 8; round++) {
      tms.chaos = some([{}, { noNew: true, noWrites: true }, { noWrites: true }, { error500: 0.5 }, { loseResponse: 0.5 }, { down: true }, {}]);
      const lang = some(['en', 'hinglish', 'hi', 'ta'] as const);
      for (let i = 0; i < 5; i++) { const c = await app.svc.startDemo(some(REASONS), lang, 'Demo Customer'); chats.push({ token: c.token, lang }); }
      await Promise.all(chats.map(async (c) => { for (const text of [SLOT[c.lang], rand() < 0.4 ? some(NOISE) : null, YES[c.lang], rand() < 0.3 ? YES[c.lang] : null]) if (text) { const r = await send(`/api/chat/${c.token}`, { text }); assert.equal(r.status, 200, `seed ${seed}: ${JSON.stringify(r.body)}`); assert.ok(r.body.replies, 'no answer'); } }));
      if (round % 3 === 2) { app.server.closeAllConnections(); app.server.close(); await app.svc.stop(); app = await start(); }
    }
    tms.chaos = {}; for (const o of app.svc.store.all('outbox')) o.createdAt = new Date(Date.now() - 60_000).toISOString(); await app.svc.drainOutbox();
    let real = 0, practice = 0, booked = 0;
    for (const { token } of chats) {
      const c = app.svc.store.all('conversation').find((x) => x.token === token)!, s = app.svc.agent.shipmentOf(c), seen = await view(token), truth = s.tenant === PRACTICE ? await app.svc.practice.shipment(s.awb) : null, theirs = tms.ships.get(s.awb);
      if (s.tenant === PRACTICE) { practice++; assert.equal(tms.ships.has(s.awb), false); assert.equal(seen.practice, true); } else { real++; assert.equal(seen.practice, false); }
      assert.notEqual(seen.status, 'syncing', `seed ${seed}: ${s.awb} is still waiting`); const held = truth ? truth.next_attempt : theirs!.next;
      if (seen.booking) { booked++; assert.deepEqual(held && { date: held.date, slot: held.slot }, seen.booking, `seed ${seed}: ${s.awb} shows a visit the system does not have`); }
    }
    assert.ok(real > 0 && practice > 0, `seed ${seed}: ${real} real, ${practice} practice`); assert.ok(booked >= chats.length * 0.5, `seed ${seed}: only ${booked} of ${chats.length} booked`); assert.equal(app.svc.store.all('outbox').filter((o) => o.state === 'pending').length, 0);
    const times = new Map<string, number>(); for (const w of tms.writes) if (w.action === 'reattempt') times.set(w.awb + JSON.stringify(w.body), (times.get(w.awb + JSON.stringify(w.body)) ?? 0) + 1); assert.ok([...times.values()].every((n) => n === 1), `seed ${seed}: the same visit was booked twice`);
  } finally { app.server.closeAllConnections(); app.server.close(); await app.svc.stop(); await tms.stop(); for (const x of ['', '-shm', '-wal']) rmSync(path + x, { force: true }); }
});
