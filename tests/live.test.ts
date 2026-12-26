// Instant updates, live weather and alerts, the chat on other sites, and the door for other messaging services.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
process.env.CHANNEL_SECRET = 'channel-test-secret'; process.env.PUBLIC_URL = '';
const { config } = await import('../src/config.ts'), { createApp } = await import('../src/server.ts'), { Service } = await import('../src/service.ts'), { Store } = await import('../src/store.ts');
const { sign, signed } = await import('../src/channels.ts'), { danger, names, Outside, readAlert, readAlertList, readWeather, warn } = await import('../src/outside.ts'), { Hub } = await import('../src/live.ts');
const { evening, MockTms } = await import('./mock-tms.ts'), { istDate } = await import('../src/dates.ts');
console.log = () => {};

async function world(ask?: typeof fetch) {
  const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, llm: null, ask }); await svc.store.init(); svc.liveTenant = svc.addTenant('live');
  const server = createApp(svc).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { tms, svc, base, async close() { svc.hub.close(); server.closeAllConnections(); server.close(); await tms.stop(); } };
}
/** Reads a stream and counts its signals. */
async function hear(url: string, headers: Record<string, string> = {}) {
  const stop = new AbortController(), r = await fetch(url, { signal: stop.signal, headers }), got = { status: r.status, type: r.headers.get('content-type'), text: '', ended: false, n: () => got.text.split('event: change').length - 1, stop: () => stop.abort() };
  void (async () => { try { for await (const x of r.body!) got.text += Buffer.from(x).toString(); } catch { /* stopped */ } got.ended = true; })();
  return got;
}
const until = async (ok: () => boolean, ms = 3000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error('waited too long'); await new Promise((r) => setTimeout(r, 5)); } };
const login = async (base: string) => (await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: config.opsUser, password: config.opsPassword }) })).headers.get('set-cookie')!.split(';')[0];

test('a new message reaches the open chat and the desk at once, and the signal itself says nothing', async () => {
  const w = await world(), c = await w.svc.startDemo('CUSTOMER_NOT_REACHABLE', 'en', 'Asha Rao'), other = await w.svc.startDemo('ADDRESS_ISSUE', 'en', 'Ravi');
  assert.equal((await fetch(w.base + '/api/chat/nope/stream')).status, 404); assert.equal((await fetch(w.base + '/api/ops/stream')).status, 401);
  const chat = await hear(`${w.base}/api/chat/${c.token}/stream`), quiet = await hear(`${w.base}/api/chat/${other.token}/stream`), desk = await hear(w.base + '/api/ops/stream', { cookie: await login(w.base) });
  assert.match(chat.type!, /event-stream/); await until(() => chat.n() === 1 && desk.n() === 1 && quiet.n() === 1); await new Promise((r) => setTimeout(r, 80));
  const before = chat.n(), began = Date.now(); await w.svc.agent.receive(c.id, evening.en); await until(() => chat.n() > before && desk.n() > 1); assert.ok(Date.now() - began < 1000);
  await new Promise((r) => setTimeout(r, 80)); assert.equal(quiet.n(), 1, 'another customer hears nothing'); assert.doesNotMatch(chat.text + desk.text, /Asha|DLV|c_/);
  assert.equal(w.svc.hub.listeners, 3); chat.stop(); await until(() => w.svc.hub.listeners === 2);
  w.svc.hub.close(); await until(() => desk.ended && quiet.ended); assert.equal((await fetch(`${w.base}/api/chat/${c.token}/stream`)).status, 503); await w.close();
});
test('open lines are limited, and many changes in one moment are one signal', async () => {
  const hub = new Hub(3, 2), server = createServer((req, res) => { const r = Object.assign(res, { status(n: number) { res.statusCode = n; return res; }, set(h: Record<string, string>) { for (const [k, v] of Object.entries(h)) res.setHeader(k, v); return res; } }); if (!hub.join(req.url!, req as never, r as never)) { res.statusCode = 503; res.end(); } }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r)); const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const a = await hear(base + '/a'), a2 = await hear(base + '/a'); assert.equal((await hear(base + '/a')).status, 503); const b = await hear(base + '/b'); assert.equal((await hear(base + '/c')).status, 503);
  for (let i = 0; i < 500; i++) hub.changed('/a'); await until(() => a.n() === 2 && a2.n() === 2); await new Promise((r) => setTimeout(r, 80)); assert.equal(a.n(), 2); assert.equal(b.n(), 1);
  hub.close(); server.closeAllConnections(); server.close();
});

const NOW = Date.parse('2026-12-28T04:00:00Z'); // Monday, 9:30 in India
const hourly = (over: Record<string, Partial<{ rain: number; code: number; gust: number; temp: number; sight: number | null }>> = {}) => {
  const time: string[] = []; for (const d of ['2026-12-28', '2026-12-29', '2026-12-30']) for (let h = 0; h < 24; h++) time.push(`${d}T${String(h).padStart(2, '0')}:00`);
  const of = (k: 'rain' | 'code' | 'gust' | 'temp' | 'sight', other: number) => time.map((t) => { const v = over[t.slice(0, 13)]?.[k]; return v === undefined ? other : v; });
  return { hourly: { time, precipitation: of('rain', 0), weather_code: of('code', 1), wind_gusts_10m: of('gust', 10), temperature_2m: of('temp', 24), visibility: of('sight', 9000) } };
};
const xml = (o: Partial<Record<'status' | 'msgType' | 'expires', string>> = {}) => `<cap:alert><cap:sender>Delhi-SDMA</cap:sender><cap:status>${o.status ?? 'Actual'}</cap:status><cap:msgType>${o.msgType ?? 'Alert'}</cap:msgType><cap:info><cap:event>Dense Fog</cap:event><cap:severity>Severe</cap:severity><cap:expires>${o.expires ?? '2026-12-28T12:00:00+05:30'}</cap:expires><cap:headline>Dense fog &amp; cold over Delhi</cap:headline></cap:info></cap:alert>`;
const delhi = { city: 'Delhi', pincode: '110001' };

test('each danger has its limit, and holes in a forecast are left out', () => {
  const h = { rain: 0, code: 1, gust: 10, temp: 25, sight: 9000 };
  assert.equal(danger([h, h]), null); assert.equal(danger([]), null); assert.equal(danger([h, { ...h, code: 95, rain: 20 }]), 'storm'); assert.equal(danger([{ ...h, rain: 7.5 }]), 'rain'); assert.equal(danger([1, 2, 3].map(() => ({ ...h, rain: 5 }))), 'rain'); assert.equal(danger([{ ...h, rain: 7 }]), null);
  assert.equal(danger([{ ...h, sight: 50 }, h]), null, 'one foggy hour passes'); assert.equal(danger([{ ...h, sight: 50 }, { ...h, sight: 90 }]), 'fog'); assert.equal(danger([{ ...h, gust: 70 }]), 'wind'); assert.equal(danger([{ ...h, temp: 43 }]), 'heat');
  const x = hourly(); (x.hourly.precipitation as (number | null)[])[3] = null; (x.hourly.visibility as (number | null)[])[4] = null; const m = readWeather(x); assert.equal(m.size, 71); assert.equal(m.get('2026-12-28T04')!.sight, Infinity);
  for (const bad of [null, {}, { hourly: {} }, 'x']) assert.throws(() => readWeather(bad));
  for (const d of ['storm', 'rain', 'fog', 'wind', 'heat'] as const) { assert.match(warn(d, 'hi'), /\p{Script=Devanagari}/u); assert.match(warn(d, 'ta'), /\p{Script=Tamil}/u); assert.match(warn(d, 'en'), /another time/); }
});
test('an alert is matched to a city by whole words, in both scripts, and only while it is in force', () => {
  assert.ok(names('Pune', 'Rain over Pune, Satara')); assert.ok(!names('Pune', 'The Punekar festival')); assert.ok(names('Jaipur', 'अगले 3 घंटों में जयपुर, टोंक में कोहरा')); assert.ok(!names('Patna', 'Visakhapatnam')); assert.ok(names('Gurugram', 'fog in GURGAON'));
  const page = '<dd>\n<a href="https://x/FetchXMLFile?identifier=1798242256851036">Fog &amp; cold over Delhi</a></dd>', rss = '<item><title><![CDATA[Rain over Pune]]></title><link>https://x/FetchXMLFile?identifier=1798242256851037</link></item>';
  assert.deepEqual(readAlertList(page + rss), [{ id: '1798242256851036', text: 'Fog & cold over Delhi' }, { id: '1798242256851037', text: 'Rain over Pune' }]); assert.deepEqual(readAlertList('<html>busy</html>'), []);
  const a = readAlert('1', 'Delhi', xml())!; assert.equal(a.text, 'Dense fog & cold over Delhi'); assert.equal(a.until, '2026-12-28T06:30:00.000Z');
  for (const bad of [xml({ status: 'Exercise' }), xml({ msgType: 'Cancel' }), xml({ expires: 'soon' }), '']) assert.equal(readAlert('1', 'Delhi', bad), null);
});
test('the weather service gets an area only, is asked rarely, and an old forecast is not used', async () => {
  let now = NOW, down = false; const asked: string[] = [], ask = (async (u: string) => { asked.push(u); if (down) throw new Error('down'); return Response.json(hourly({ '2026-12-28T17': { code: 95 }, '2026-12-28T09': { rain: 30 } })); }) as unknown as typeof fetch;
  const o = new Outside(ask, () => now), storm = { date: '2026-12-28', slot: 'evening' as const };
  assert.equal(o.danger(delhi, storm), null, 'not known yet'); await o.readWeather(); assert.equal(o.danger(delhi, storm), 'storm'); assert.equal(o.danger(delhi, { date: '2026-12-29', slot: 'evening' }), null); assert.equal(o.danger(delhi, { date: '2026-12-27', slot: 'evening' }), null);
  assert.equal(o.danger(delhi, { date: '2026-12-28', slot: 'morning' }), 'rain'); now += 60 * 60_000; assert.equal(o.danger(delhi, { date: '2026-12-28', slot: 'morning' }), null, 'the rain at nine is over');
  const url = new URL(asked[0]); assert.match(url.searchParams.get('latitude')!, /^\d+\.\d$/); assert.doesNotMatch(asked[0], /110001|Delhi/); assert.equal(o.danger({ city: 'Nowhere', pincode: '1' }, storm), null);
  await o.readWeather(); await o.readWeather(); assert.equal(asked.length, 2); down = true; now += 21 * 60_000; await assert.rejects(o.readWeather()); assert.equal(o.weather.error, 'down'); assert.equal(o.danger(delhi, storm), 'storm', 'the last forecast still counts');
  await o.readWeather(); assert.equal(asked.length, 3, 'a busy service gets a rest'); now += 61_000; await assert.rejects(o.readWeather()); assert.equal(asked.length, 4);
  now += 6.1 * 3600_000; assert.equal(o.danger(delhi, { date: '2026-12-28', slot: 'evening' }), null, 'but not for ever');
});
test('alerts are read once each, and end by the clock', async () => {
  let now = NOW, files = 0; const ask = (async (u: string) => { if (u.includes('rss')) return new Response('<a href="?identifier=1798242256851036">Fog over Delhi</a><a href="?identifier=1798242256851037">Fog over Amritsar</a>'); files++; return new Response(xml()); }) as unknown as typeof fetch;
  const o = new Outside(ask, () => now); await o.readAlerts(['Delhi', 'Pune']); await o.readAlerts(['Delhi', 'Pune']); assert.equal(files, 1); assert.equal(o.current().length, 1); assert.equal(o.current()[0].city, 'Delhi'); assert.equal(o.official.read, 2);
  now += 3 * 3600_000; assert.equal(o.current().length, 0);
});
test('bad weather shows beside the booking, before the yes and after it, and changes nothing by itself', async () => {
  const w = await world(((async (u: string) => { const n = new URL(u).searchParams.get('latitude')!.split(',').length, days = [0, 1, 2, 3, 4].map((d) => istDate(new Date(), d)), time = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`)), all = (v: number) => time.map(() => v), one = { hourly: { time, precipitation: all(20), weather_code: all(65), wind_gusts_10m: all(10), temperature_2m: all(24), visibility: all(5000) } }; return Response.json(n === 1 ? one : Array(n).fill(one)); }) as unknown) as typeof fetch);
  const c = await w.svc.startDemo('CUSTOMER_NOT_REACHABLE', 'hi', 'Asha'), get = async () => (await fetch(`${w.base}/api/chat/${c.token}`)).json() as Promise<{ weather: string | null; messages: unknown[]; status: string }>;
  assert.equal((await get()).weather, null); await w.svc.agent.receive(c.id, evening.hi); await get(); await w.svc.outside.readWeather();
  const asking = await get(); assert.equal(asking.status, 'confirming'); assert.match(asking.weather!, /तेज़ बारिश/); assert.equal(w.tms.writes.length, 0);
  await w.svc.agent.receive(c.id, 'हाँ'); const done = await get(); assert.match(done.weather!, /तेज़ बारिश/); assert.equal(w.tms.writes.length, 1);
  const m = await (await fetch(w.base + '/api/ops/metrics', { headers: { cookie: await login(w.base) } })).json(); assert.equal(m.live.risks.length, 1); assert.equal(m.live.risks[0].danger, 'rain'); assert.equal(m.live.risks[0].id, c.id); assert.ok(m.live.events.length); assert.doesNotMatch(JSON.stringify(m.live), /Asha/);
  await w.close();
});
test('other sites may frame the chat and its map, and never the desk', async () => {
  const w = await world(), policy = async (p: string) => /frame-ancestors ([^;]+)/.exec((await fetch(w.base + p)).headers.get('content-security-policy')!)![1];
  assert.equal(await policy('/c/abcdefghijkl'), "'self' *"); assert.equal(await policy('/earth'), "'self' *"); for (const p of ['/ops', '/ops.html', '/', '/shop', '/c/a/b', '/api/login', '/chat.html']) assert.equal(await policy(p), "'self'", p); await w.close();
});
test('another messaging service carries the same chat: signed, once each, and never twice', async () => {
  const w = await world(), awb = w.tms.add('CUSTOMER_NOT_REACHABLE', 'en'); await w.svc.poll(true);
  const post = async (b: unknown, o: { at?: string; sig?: string } = {}) => { const body = JSON.stringify(b), at = o.at ?? String(Math.floor(Date.now() / 1000)); const r = await fetch(w.base + '/api/channel/telegram', { method: 'POST', headers: { 'content-type': 'application/json', 'x-timestamp': at, 'x-signature': o.sig ?? sign('channel-test-secret', at, body) }, body }); return { status: r.status, body: await r.json() }; };
  assert.equal((await post({ awb }, { sig: 'sha256=00' })).status, 401); assert.equal((await post({ awb }, { at: String(Math.floor(Date.now() / 1000) - 400) })).status, 401); assert.equal((await post({ awb: 'DLVNOPE00' })).status, 404); assert.equal((await post({ awb, text: '' })).status, 400);
  assert.ok(!signed('', '1', '', '')); const first = (await post({ awb })).body; assert.equal(first.messages.length, 1); assert.ok(first.choices.length); assert.match(first.chat_url, /\/c\//); assert.equal((await post({ awb })).body.messages.length, 0, 'given once');
  const ask = (await post({ awb, text: evening.en, message_id: 'm1' })).body; assert.equal(ask.status, 'confirming');
  const yes = (await post({ awb, text: 'yes', message_id: 'm2' })).body, twice = (await post({ awb, text: 'yes', message_id: 'm2' })).body; assert.equal(yes.status, 'resolved'); assert.deepEqual(twice.messages, yes.messages, 'a lost answer is given again'); assert.equal(w.tms.writes.length, 1);
  // What the desk writes goes out by itself, and is tried again when the other side is down.
  const got: { sig: boolean; body: { messages: { text: string }[]; awb: string } }[] = []; let up = false; const theirs = createServer(async (req, res) => { let b = ''; for await (const x of req) b += x; if (!up) { res.statusCode = 500; return void res.end(); } got.push({ sig: signed('channel-test-secret', String(req.headers['x-timestamp']), b, String(req.headers['x-signature'])), body: JSON.parse(b) }); res.end(); }).listen(0, '127.0.0.1'); await new Promise((r) => theirs.once('listening', r));
  const url = `http://127.0.0.1:${(theirs.address() as AddressInfo).port}/`, c = w.svc.store.get('conversation', first.conversation_id)!; await w.svc.agent.take(c, 'ops'); await w.svc.agent.humanSay(c, 'This is the desk.');
  await w.svc.channels.deliver(url, 'channel-test-secret'); up = true; await w.svc.channels.deliver(url, 'channel-test-secret'); await w.svc.channels.deliver(url, 'channel-test-secret');
  assert.equal(got.length, 1); assert.ok(got[0].sig); assert.equal(got[0].body.awb, awb); assert.equal(got[0].body.messages.at(-1)!.text, 'This is the desk.'); theirs.closeAllConnections(); theirs.close(); await w.close();
});
test('while the client’s system saves nothing, a demo runs to the end on a practice delivery that is labelled and never sent to them', async () => {
  const w = await world(); w.tms.add('ADDRESS_ISSUE', 'en'); await w.svc.poll(true); w.tms.chaos.noNew = w.tms.chaos.noWrites = true;
  const post = async (path: string, body: unknown) => { const r = await fetch(w.base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  for (const lang of ['en', 'hinglish', 'hi', 'ta'] as const) {
    const { url } = (await post('/api/demo', { reason: 'CUSTOMER_NOT_REACHABLE', language: lang })).body, path = '/api/chat/' + url.split('/c/')[1], get = async () => (await fetch(w.base + path)).json();
    assert.equal((await get()).practice, true); await post(path, { text: evening[lang] }); await post(path, { text: { en: 'yes', hinglish: 'haan', hi: 'हाँ', ta: 'ஆம்' }[lang] }); const d = await get(); assert.equal(d.status, 'resolved'); assert.ok(d.doorWord); assert.ok(d.booking);
  }
  assert.equal(w.tms.writes.length, 0); assert.equal(w.svc.store.all('outbox').filter((o) => o.state !== 'done').length, 0);
  const cookie = await login(w.base), ops = async (p: string) => (await fetch(w.base + '/api/ops/' + p, { headers: { cookie } })).json(), rows = (await ops('conversations')).rows; assert.equal(rows.length, 4); assert.ok(rows.every((r: { practice: boolean }) => r.practice)); assert.equal((await ops('metrics')).contacted, 0, 'practice is not a result');
  const tms = await ops(`conversations/${rows[0].id}/tms`); assert.equal(tms.status, 'REATTEMPT_SCHEDULED'); assert.ok(!Number.isNaN(Date.parse(tms.timeline[0].at)));
  // The judges' door always talks to the real system, and the demo goes back to it by itself.
  assert.equal((await post('/api/eval/conversations', { awb: rows[0].awb, tms_api_key: 'k' })).status, 404); w.tms.chaos = {};
  const back = (await post('/api/demo', { reason: 'ADDRESS_ISSUE', language: 'en' })).body; assert.equal((await (await fetch(`${w.base}/api/chat/${back.url.split('/c/')[1]}`)).json()).practice, false); await w.close();
});
test('the practice system keeps the rules of the real one', async () => {
  const w = await world(), p = w.svc.practice, { awb } = await p.sandboxNdr({ reason_code: 'COD_NOT_READY', language: 'en' }), day = [1, 2].map((n) => istDate(new Date(), n)).find((d) => new Date(d).getUTCDay() !== 0)!;
  const bad = (action: string, body: unknown, code: string) => assert.rejects(p.write(awb, action, body, Math.random().toString()), (e: { code: string; transient: boolean }) => e.code === code && !e.transient);
  await bad('reattempt', { date: istDate(new Date(), 9), slot: 'morning' }, 'BAD_DATE'); await bad('address', { line1: 'x', city: 'y', pincode: '999999' }, 'NOT_SERVICEABLE'); assert.match((await p.write(awb, 'payment-mode', {}, 'a')).payment_link!, /practice-payment$/);
  await p.write(awb, 'reattempt', { date: day, slot: 'morning' }, 'b'); const n = (await p.shipment(awb)).timeline!.length; await p.write(awb, 'reattempt', { date: day, slot: 'evening' }, 'b'); assert.equal((await p.shipment(awb)).timeline!.length, n, 'one key, one booking'); assert.equal((await p.shipment(awb)).next_attempt!.slot, 'morning');
  await p.write(awb, 'opt-out', {}, 'c'); await bad('rto', { reason: 'x' }, 'OPTED_OUT'); await w.close();
});
test('the card for whoever is at home shows the visit in their language, follows changes, and gives nothing else away', async () => {
  const w = await world(), c = await w.svc.startDemo('CUSTOMER_NOT_REACHABLE', 'en', 'Asha Rao'), ask = () => fetch(`${w.base}/api/chat/${c.token}/home`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal((await ask()).status, 409); await w.svc.agent.receive(c.id, evening.en); await w.svc.agent.receive(c.id, 'yes'); const { url } = await (await ask()).json(); assert.equal((await (await ask()).json()).url, url, 'one card for one chat');
  const id = url.split('/h/')[1], get = async (l = '') => (await fetch(`${w.base}/api/home/${id}${l}`)).json(), d = await get(), hi = await get('?lang=hi'), s = w.svc.agent.shipmentOf(c); assert.equal(d.planned, true); assert.equal(d.awb, s.awb); assert.match(hi.doorWord, /[ऀ-ॿ]/);
  const all = JSON.stringify([d, hi]); for (const x of [c.token, c.id, 'Asha', s.address.line1, s.address.pincode]) assert.ok(!all.includes(x), x); assert.equal((await fetch(w.base + url)).status, 200); assert.equal((await fetch(w.base + '/api/home/nope')).status, 404); assert.equal((await fetch(`${w.base}/api/chat/${id}`)).status, 404, 'the card does not open the chat');
  const detail = await (await fetch(`${w.base}/api/ops/conversations/${c.id}`, { headers: { cookie: await login(w.base) } })).text(); assert.ok(!detail.includes(id));
  await w.svc.agent.receive(c.id, 'STOP'); assert.deepEqual(Object.keys(await get()).sort(), ['brand', 'lang', 'planned', 'practice']); await w.close();
});
test('a broken or endless alert page is dropped quickly, and everybody else is still answered', async () => {
  for (const x of ['<a ', '<item>', '<a identifier=1', '<item><title>', '<a identifier=123456>', '<![CDATA[']) { const t = performance.now(); readAlertList(x.repeat(3_000_000 / x.length)); readAlert('1', 'Pune', x.repeat(500_000 / x.length)); readAlert('1', 'Pune', '<expires>'.repeat(50_000)); assert.ok(performance.now() - t < 1500, `${x} took ${Math.round(performance.now() - t)} ms`); }
  let sent = 0; const endless = (async () => new Response(new ReadableStream({ pull(c) { sent += 65_536; c.enqueue(new Uint8Array(65_536).fill(97)); } }))) as unknown as typeof fetch, o = new Outside(endless);
  await o.readAlerts(['Pune']); assert.ok(sent < 4_000_000, 'the download was ended'); o.watch({ city: 'Pune', pincode: '411001' }); await assert.rejects(o.readWeather()); assert.ok(o.weather.error);
});
test('one chat from every side at once: two tabs, the desk and a messaging service together book once', async () => {
  const w = await world(), awb = w.tms.add('CUSTOMER_NOT_REACHABLE', 'en'); await w.svc.poll(true); w.tms.chaos.loseResponse = 0.5; const { conversation_id: id, chat_url } = (await w.svc.channels.take('app', awb))!, token = chat_url.split('/c/')[1];
  const tab = (text: string) => fetch(`${w.base}/api/chat/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }).then((r) => r.status);
  await tab(evening.en); const c = w.svc.store.get('conversation', id)!; assert.equal(c.status, 'confirming');
  const all = await Promise.all([tab('yes'), tab('yes'), w.svc.channels.take('app', awb, 'yes', 'm1'), w.svc.channels.take('app', awb, 'yes', 'm1'), tab('yes'), w.svc.agent.remind(c), tab('yes')]); assert.ok(all.filter((x) => typeof x === 'number').every((x) => x === 200));
  const [, , one, two] = all as { messages: unknown[] }[]; assert.ok(one.messages.length); assert.ok(two.messages.length, 'the repeat carries the answer too');
  w.tms.chaos = {}; for (const o of w.svc.store.all('outbox')) o.createdAt = new Date(Date.now() - 60_000).toISOString(); await w.svc.drainOutbox(); assert.equal(w.tms.writes.length, 1); assert.equal(c.status, 'resolved'); await w.close();
});
