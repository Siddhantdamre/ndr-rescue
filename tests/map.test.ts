import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { findRoute, readPoint, readRoute } from '../src/routes.ts';

const good = { code: 'Ok', waypoints: [{ distance: 3 }, { distance: 14.4 }], routes: [{ distance: 1900.4, duration: 190, geometry: { coordinates: [[85.9, 26.1], [85.91, 26.11]] }, legs: [{ steps: [{ distance: 100, name: 'Station Road', maneuver: { type: 'depart' } }, { distance: 50, name: '', maneuver: { type: 'turn', modifier: 'left' } }, { distance: 70, name: 'Mall Road', maneuver: { type: 'turn', modifier: 'slight right' } }, { distance: 9, maneuver: { type: 'roundabout', exit: 2 } }, { distance: 0, maneuver: { type: 'arrive' } }] }] }] };
test('a route is read into plain steps; no road is not an error, and an odd answer is', () => {
  const r = readRoute(good as never)!; assert.deepEqual([r.metres, r.walk], [1900, 14]); assert.deepEqual(r.steps.map((s) => s.text), ['Start on Station Road', 'Turn left', 'Keep right onto Mall Road', 'At the roundabout, take exit 2', 'Stop near the door']);
  assert.equal(readRoute({ code: 'NoRoute' }), null); assert.throws(() => readRoute({ code: 'Ok', routes: [] })); assert.throws(() => readRoute({} as never));
  assert.deepEqual(readPoint('26.15,85.89'), { lat: 26.15, lon: 85.89 }); for (const t of ['', '1', '95,10', '10,190', '1,2;3,4', '1,2?x=1', 'a,b']) assert.equal(readPoint(t), null, t);
});
test('the free route service is asked once per route, one at a time, and a failure is not remembered', async () => {
  let running = 0, most = 0, asked = 0; const starts: number[] = [];
  const ask = (async () => { asked++; starts.push(performance.now()); most = Math.max(most, ++running); await new Promise((r) => setTimeout(r, 5)); running--; return new Response(JSON.stringify(good)); }) as unknown as typeof fetch, at = (n: number) => ({ lat: n, lon: n });
  await Promise.all([findRoute(at(1), at(2), ask, 40), findRoute(at(1), at(2), ask, 40), findRoute(at(1), at(3), ask, 40)]); assert.equal(asked, 2); assert.equal(most, 1); assert.ok(starts[1] - starts[0] > 30);
  await findRoute(at(1), at(2), ask, 40); assert.equal(asked, 2);
  await assert.rejects(findRoute(at(5), at(6), (async () => new Response('{}')) as unknown as typeof fetch, 1)); assert.ok(await findRoute(at(5), at(6), ask, 1));
});

// ---- the tile worker, run here with a tile made by hand
const utf = new TextEncoder(), int = (v: number): number[] => { const o = []; while (v > 127) { o.push((v % 128) | 128); v = Math.floor(v / 128); } return [...o, v]; }, part = (f: number, b: ArrayLike<number>) => [...int(f * 8 + 2), ...int(b.length), ...Array.from(b)], zig = (n: number) => (n < 0 ? -n * 2 - 1 : n * 2);
const square = (x: number, y: number, d: number) => [9, zig(x), zig(y), 26, zig(d), zig(0), zig(0), zig(d), zig(-d), zig(0), 15];
function layer(name: string, keys: string[], features: { props: Record<string, string | number | boolean>; geom: number[] }[]) {
  const vals: (string | number | boolean)[] = [], feats = features.map((f) => part(2, [...part(2, Object.entries(f.props).flatMap(([k, v]) => { vals.push(v); return [...int(keys.indexOf(k)), ...int(vals.length - 1)]; })), 24, 3, ...part(4, f.geom.flatMap(int))]));
  return part(3, [...part(1, utf.encode(name)), ...feats.flat(), ...keys.flatMap((k) => part(3, utf.encode(k))), ...vals.flatMap((v) => part(4, typeof v === 'string' ? part(1, utf.encode(v)) : typeof v === 'boolean' ? [56, v ? 1 : 0] : [25, ...new Uint8Array(new Float64Array([v]).buffer)])), ...int(5 * 8), ...int(4096), ...int(15 * 8), 2]);
}
test('building tiles keep every shape, mark guessed heights as guesses, and drop the source notes', () => {
  const box = { importScripts() {}, pmtiles: {}, TextDecoder, TextEncoder, Uint8Array, DataView, fetch: () => Promise.reject(new Error('offline')), Math, Map, Error, console }; vm.createContext(box);
  vm.runInContext(readFileSync(new URL('../public/earth-tiles.js', import.meta.url), 'utf8') + ';globalThis.trim = trim; globalThis.Reader = Reader; globalThis.value = value;', box);
  const { trim, Reader, value } = box as never as { trim(b: ArrayBuffer, z: number, y: number): Uint8Array; Reader: new (b: Uint8Array) => any; value(r: unknown): unknown }, keys = ['height', 'num_floors', '@geometry_source', 'sources', 'has_parts', 'is_underground', '@name'];
  const tile = Uint8Array.from(layer('building', keys, [{ props: { height: 21.5, '@geometry_source': 'OpenStreetMap', '@name': 'Tower', sources: 'x'.repeat(900) }, geom: square(10, 10, 20) }, { props: { num_floors: 4, '@geometry_source': 'Microsoft ML Buildings' }, geom: square(100, 100, 20) }, { props: { '@geometry_source': 'Google Open Buildings' }, geom: square(200, 50, 12) }, { props: { height: 9, has_parts: true }, geom: square(1, 1, 5) }, { props: { is_underground: true }, geom: square(1, 1, 5) }]));
  const out = trim(tile.buffer as ArrayBuffer, 14, 7000), got: Record<string, unknown>[] = [];
  { const top = new Reader(out); for (const [g] of top.fields()) { assert.equal(g, 3); const l = top.block(), k: string[] = [], v: unknown[] = [], feats: any[] = []; for (const [h, t] of l.fields()) { if (h === 2) feats.push(l.block()); else if (h === 3) k.push(new TextDecoder().decode(l.block().bytes)); else if (h === 4) v.push(value(l.block())); else l.skip(t); }
    for (const x of feats) { const o: Record<string, unknown> = {}; for (const [h, t] of x.fields()) { if (h === 2) { const tags = x.block(); while (tags.at < tags.end) o[k[tags.int()]] = v[tags.int()]; } else x.skip(t); } got.push(o); } } }
  assert.equal(got.length, 3); assert.ok(out.length < 700); assert.deepEqual([got[0].h, got[0].e, got[0].s, got[0].n], [21.5, 0, 'o', 'Tower']); assert.deepEqual([got[1].h, got[1].e, got[1].s], [12.8, 0, 'm']); assert.deepEqual([got[2].e, got[2].s], [1, 'g']); assert.ok((got[2].h as number) >= 3);
});
test('place names: junk and closed ones are left out, unsure ones are marked, and nothing is named twice', () => {
  const box = { importScripts() {}, pmtiles: {}, TextDecoder, TextEncoder, Uint8Array, DataView, fetch: () => Promise.reject(new Error('offline')), Math, Map, Error, console }; vm.createContext(box);
  vm.runInContext(readFileSync(new URL('../public/earth-tiles.js', import.meta.url), 'utf8') + ';globalThis.trim = trim; globalThis.already = already;', box);
  const { trim, already } = box as never as { trim(b: ArrayBuffer, z: number, y: number, known?: unknown): Uint8Array; already(b: ArrayBuffer): Map<string, unknown[]> }, at = (x: number, y: number) => [9, zig(x), zig(y)], keys = ['@name', 'confidence', 'operating_status', 'basic_category', 'phones'];
  const place = (name: string, confidence: number, x: number, extra = {}) => ({ props: { '@name': name, confidence, basic_category: 'shop', ...extra }, geom: at(x, 100) });
  const osm = Uint8Array.from(layer('poi', ['name'], [{ props: { name: 'Café Moti' }, geom: at(100, 100) }])), known = already(osm.buffer as ArrayBuffer); assert.equal(known.size, 1);
  const out = trim(Uint8Array.from(layer('place', keys, [place('CAFE MOTI', 0.9, 110), place('Cafe Moti', 0.9, 3000), place('Ram Stores', 0.8, 500, { phones: '+919999999999' }), place('ram stores', 0.7, 505), place('Old Mill', 0.9, 700, { operating_status: 'permanently_closed' }), place('Safurdcrordspo', 0.1, 800), place('Maybe Tailor', 0.3, 900)])).buffer as ArrayBuffer, 14, 7000, known), said = new TextDecoder().decode(out);
  for (const yes of ['Cafe Moti', 'Ram Stores', 'Maybe Tailor']) assert.ok(said.includes(yes), yes); for (const no of ['CAFE MOTI', 'ram stores', 'Old Mill', 'Safurd', '9999999999']) assert.ok(!said.includes(no), no);
});

test('a home nobody measured gets the height of its measured neighbours, and every building is counted once', () => {
  const box = { importScripts() {}, pmtiles: {}, TextDecoder, TextEncoder, Uint8Array, DataView, fetch: () => Promise.reject(new Error('offline')), Math, Map, Error, console }; vm.createContext(box);
  vm.runInContext(readFileSync(new URL('../public/earth-tiles.js', import.meta.url), 'utf8') + ';globalThis.trim = trim; globalThis.like = likeNeighbours;', box);
  const { trim, like } = box as never as { trim(b: ArrayBuffer, z: number, y: number, known: undefined, tally: unknown[]): Uint8Array; like(h: unknown[]): void };
  const home = (x: number, h: number, known: boolean, size = 100) => ({ tall: ['h', h], known, size, x, y: 50 }), street = (rest: number) => [home(0, 20, true), home(10, 22, true), home(20, 90, true), home(500, 5, true), home(15, 3.4, false), home(12, 3, false, 5), ...Array.from({ length: rest }, (_, i) => home(5000 + i * 300, 4, false))];
  const some = street(10), few = street(400); like(some); like(few);
  assert.equal(some[4].tall[1], 22, 'the middle one of the three close by'); assert.equal(some[5].tall[1], 3, 'a shed is not a tower'); assert.equal(some[6].tall[1], 4, 'nobody close by'); assert.equal(few[4].tall[1], 3.4, 'three measured towers say nothing about a city');
  const tally: [number, number, boolean][] = [], b = (x: number, props = {}) => ({ props, geom: square(x, 100, 20) });
  trim(Uint8Array.from([...layer('building', ['height', 'has_parts', 'is_underground'], [b(10), b(300, { height: 30, has_parts: true }), b(4090), b(-15), b(500, { is_underground: true })]), ...layer('building_part', ['height'], [b(300, { height: 30 }), b(305, { height: 40 })])]).buffer as ArrayBuffer, 14, 7000, undefined, tally);
  assert.deepEqual(Array.from(tally, (t) => t[2]), [false, true]);
});
