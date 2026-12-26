// Runs beside the page. Fetches one map tile of buildings, house numbers or named places from Overture's open world file,
// keeps only what the map draws, and hands it back small. Without this step each tile is mostly source notes.
/* global pmtiles, importScripts */
importScripts('/vendor/pmtiles.js');
const HOST = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com', files = {};
/** Overture keeps each release for about 60 days, so the newest one is looked up instead of being written here. */
const release = (async () => {
  const text = await (await fetch(`${HOST}/?list-type=2&prefix=tiles/&delimiter=/`)).text(), all = [...text.matchAll(/<Prefix>tiles\/(\d{4}-\d\d-\d\d\.\d+)\/<\/Prefix>/g)].map((m) => m[1]).sort();
  if (!all.length) throw new Error('No release found'); return all;
})();
release.catch(() => {});
async function file(theme) {
  return (files[theme] ??= (async () => {
    for (const r of (await release).toReversed()) { const p = new pmtiles.PMTiles(`${HOST}/tiles/${r}/${theme}.pmtiles`); try { await p.getHeader(); return p; } catch { /* a release still being uploaded: use the one before */ } }
    throw new Error('No release can be read');
  })().catch((e) => { delete files[theme]; throw e; }));
}

// ---- just enough of the vector tile format: numbers, texts, and nested blocks
const text = new TextDecoder();
class Reader {
  constructor(b, at = 0, end = b.length) { this.b = b; this.at = at; this.end = end; }
  int() { let v = 0, m = 1, c; do { c = this.b[this.at++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v; }
  block() { const n = this.int(), r = new Reader(this.b, this.at, this.at + n); this.at += n; return r; }
  get bytes() { return this.b.subarray(this.at, this.end); }
  skip(t) { if (t === 0) this.int(); else if (t === 1) this.at += 8; else if (t === 2) { const n = this.int(); this.at += n; } else if (t === 5) this.at += 4; else throw new Error('Unknown block'); }
  *fields() { while (this.at < this.end) { const k = this.int(); yield [k >>> 3, k & 7]; } }
}
class Writer {
  constructor() { this.a = new Uint8Array(4096); this.n = 0; }
  room(k) { if (this.n + k > this.a.length) { const a = new Uint8Array(Math.max(this.a.length * 2, this.n + k)); a.set(this.a); this.a = a; } }
  int(v) { this.room(10); while (v > 127) { this.a[this.n++] = (v % 128) | 128; v = Math.floor(v / 128); } this.a[this.n++] = v; return this; }
  bytes(f, b) { this.int(f * 8 + 2).int(b.length); this.room(b.length); this.a.set(b, this.n); this.n += b.length; return this; }
  num(f, v) { return this.int(f * 8).int(v); }
  get done() { return this.a.subarray(0, this.n); }
}
function value(r) {
  let v = null;
  for (const [f, t] of r.fields()) {
    if (f === 1) v = text.decode(r.block().bytes);
    else if (f === 2) { v = new DataView(r.b.buffer, r.b.byteOffset + r.at).getFloat32(0, true); r.at += 4; }
    else if (f === 3) { v = new DataView(r.b.buffer, r.b.byteOffset + r.at).getFloat64(0, true); r.at += 8; }
    else if (f === 6) { const z = r.int(); v = z % 2 ? -(z + 1) / 2 : z / 2; }
    else if (f === 7) v = r.int() === 1; else if (f === 4 || f === 5) v = r.int(); else r.skip(t);
  }
  return v;
}
/** Outline of a shape in tile units: its size in square units, and a point in the middle. */
function measure(b) {
  const r = new Reader(b), z = () => { const v = r.int(); return v % 2 ? -(v + 1) / 2 : v / 2; }; let x = 0, y = 0, sx = 0, sy = 0, area = 0, cx = 0, cy = 0, sum = 0, n = 0;
  while (r.at < r.end) { const c = r.int(), op = c & 7, k = c >>> 3; if (op === 7) { sum += x * sy - sx * y; area += sum / 2; sum = 0; continue; } for (let i = 0; i < k; i++) { const px = x, py = y; x += z(); y += z(); if (op === 1) { sx = x; sy = y; } else sum += px * y - x * py; cx += x; cy += y; n++; } }
  return { area: Math.abs(area), x: cx / n, y: cy / n };
}
const SHOWN = { building: 'building', building_part: 'part', address: 'number', place: 'place' };
const same = (s) => String(s).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Names the street map already shows, with where they are, so no shop is written twice. */
function already(input) {
  const out = new Map(), top = new Reader(new Uint8Array(input));
  for (const [f, t] of top.fields()) {
    if (f !== 3) { top.skip(t); continue; } const layer = top.block(), keys = [], raw = [], feats = []; let name = '';
    for (const [g, u] of layer.fields()) { if (g === 1) name = text.decode(layer.block().bytes); else if (g === 2) feats.push(layer.block()); else if (g === 3) keys.push(text.decode(layer.block().bytes)); else if (g === 4) raw.push(layer.block()); else layer.skip(u); }
    if (name !== 'poi') continue;
    for (const r of feats) { let tags = null, m = null; for (const [g, u] of r.fields()) { if (g === 2) tags = r.block(); else if (g === 4) m = measure(r.block().bytes); else r.skip(u); }
      while (m && tags && tags.at < tags.end) { const k = keys[tags.int()], v = raw[tags.int()]; if (/^name(:latin|:en|_en)?$/.test(k)) { const n = same(value(new Reader(v.b, v.at, v.end))); if (n) out.set(n, [...(out.get(n) ?? []), m]); } } }
  }
  return out;
}
const near = (list, m, reach) => !!list?.some((o) => Math.hypot(o.x - m.x, o.y - m.y) < reach);
/**
 * Where a city has measured some of its buildings, a home nobody measured is most likely as tall as the measured ones of its size next door.
 * Tried on buildings with a known height, that halves the error in New York and Tokyo. Where hardly any are measured, those few are the towers,
 * so the guess from the size of the footprint stays.
 */
function likeNeighbours(homes) {
  const REACH = 200, sure = homes.filter((h) => h.known), cells = new Map(), cell = (x, y) => `${Math.floor(x / REACH)},${Math.floor(y / REACH)}`; if (sure.length < homes.length * 0.02) return;
  for (const h of sure) { const k = cell(h.x, h.y); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(h); }
  for (const h of homes) {
    if (h.known) continue; const close = [];
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of cells.get(cell(h.x + i * REACH, h.y + j * REACH)) ?? []) { const d = Math.hypot(o.x - h.x, o.y - h.y); if (d < REACH && o.size > h.size / 3 && o.size < h.size * 3) close.push([d, o.tall[1]]); }
    if (close.length >= 3) { const five = close.sort((a, b) => a[0] - b[0]).slice(0, 5).map((c) => c[1]).sort((a, b) => a - b); h.tall[1] = five[five.length >> 1]; }
  }
}
/** The same shapes with four small facts each: height, base, whether the height is known, and a number to vary the looks. */
function trim(input, z, y, known = new Map(), tally = null) {
  const out = new Writer(), top = new Reader(new Uint8Array(input)), lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z)));
  for (const [f, t] of top.fields()) {
    if (f !== 3) { top.skip(t); continue; }
    const layer = top.block(), keys = [], raw = [], feats = []; let name = '', extent = 4096;
    for (const [g, u] of layer.fields()) { if (g === 1) name = text.decode(layer.block().bytes); else if (g === 2) feats.push(layer.block()); else if (g === 3) keys.push(text.decode(layer.block().bytes)); else if (g === 4) raw.push(layer.block()); else if (g === 5) extent = layer.int(); else layer.skip(u); }
    if (!SHOWN[name]) continue;
    const metre = (40075016.7 * Math.cos(lat)) / 2 ** z / extent, w = new Writer(), vals = new Map(), list = [], seen = new Map();
    const put = (v) => { const k = typeof v + v; if (!vals.has(k)) { vals.set(k, list.length); list.push(v); } return vals.get(k); }, read = (i) => { if (!seen.has(i)) seen.set(i, value(raw[i])); return seen.get(i); };
    w.int(15 * 8).int(2).bytes(1, new TextEncoder().encode(SHOWN[name]));
    let id = 0; const homes = [];
    const ready = [];
    for (const r of feats) {
      let tags = null, type = 3, geom = null; const p = {};
      for (const [g, u] of r.fields()) { if (g === 2) tags = r.block(); else if (g === 3) type = r.int(); else if (g === 4) geom = r.block().bytes; else r.skip(u); }
      if (!geom) continue;
      while (tags && tags.at < tags.end) { const k = keys[tags.int()], v = tags.int(); if (/^(height|num_floors|min_height|min_floor|has_parts|is_underground|number|@name|@geometry_source|confidence|operating_status|basic_category)$/.test(k)) p[k] = read(v); }
      const facts = []; let m = null;
      if (name === 'address') { if (!p.number) continue; facts.push(['n', String(p.number).slice(0, 8)]); }
      else if (name === 'place') {
        // Overture says how sure it is of each place. Below 0.2 is mostly noise, closed ones are gone, and unsure ones are marked (u = 1).
        const sure = +p.confidence || 0, n = same(p['@name'] ?? ''); if (!n || sure < 0.2 || /closed/.test(p.operating_status) || (sure < 0.5 && !p.basic_category)) continue;
        m = measure(geom); if (near(known.get(n), m, 80 / metre)) continue; known.set(n, [...(known.get(n) ?? []), m]);
        facts.push(['n', String(p['@name']).slice(0, 60)], ['q', Math.round(sure * 10)], ['u', sure < 0.5 ? 1 : 0], ['k', String(p.basic_category ?? '').slice(0, 40)]);
      }
      else {
        if (p.is_underground) continue; m = measure(geom);
        // One entry per building: a tower of many parts is one, and a building on the edge belongs to the tile that holds its middle.
        if (name === 'building' && m.x >= 0 && m.y >= 0 && m.x < extent && m.y < extent) tally?.push([m.x / extent, m.y / extent, +p.height > 0 || +p.num_floors > 0]);
        if (p.has_parts) continue; const size = m.area * metre * metre, vary = Math.abs(Math.round(m.x * 7 + m.y * 13)) % 60, known = +p.height > 0 || +p.num_floors > 0;
        // Nobody has measured most homes. A guess from the size of the footprint is marked as a guess (e = 1) and the page says so.
        const guess = size < 25 ? 3 : size < 400 ? 3.4 + (vary % 3) * 3 : size < 1500 ? 6.5 + (vary % 3) * 3 : 8 + (vary % 2) * 3;
        const tall = ['h', Math.round(10 * (+p.height || +p.num_floors * 3.2 || guess)) / 10]; if (name === 'building') homes.push({ tall, known, size, x: m.x * metre, y: m.y * metre });
        facts.push(tall, ['b', Math.round(10 * (+p.min_height || +p.min_floor * 3.2 || 0)) / 10], ['e', known ? 0 : 1], ['v', vary], ['s', /Google/.test(p['@geometry_source']) ? 'g' : /Microsoft/.test(p['@geometry_source']) ? 'm' : 'o']);
        if (p['@name']) facts.push(['n', String(p['@name']).slice(0, 60)]);
      }
      ready.push([facts, type, geom]);
    }
    if (homes.length) likeNeighbours(homes);
    for (const [facts, type, geom] of ready) {
      const tag = new Writer(), feat = new Writer(); for (const [k, v] of facts) tag.int(FACTS.indexOf(k)).int(put(v));
      w.bytes(2, feat.num(1, ++id).bytes(2, tag.done).num(3, type).bytes(4, geom).done);
    }
    for (const k of FACTS) w.bytes(3, new TextEncoder().encode(k));
    for (const v of list) { const one = new Writer(); if (typeof v === 'string') one.bytes(1, new TextEncoder().encode(v)); else { one.int(3 * 8 + 1).room(8); new DataView(one.a.buffer).setFloat64(one.n, v, true); one.n += 8; } w.bytes(4, one.done); }
    out.bytes(3, w.num(5, extent).done);
  }
  return out.done;
}
const FACTS = ['h', 'b', 'e', 'v', 's', 'n', 'q', 'u', 'k'];
let streets = null;
/** The street map's own tile for the same square. The page has it already, so it comes from the browser's store. If it fails, nothing is lost but the check for doubles. */
async function shown(z, x, y) {
  try { streets ??= fetch('https://tiles.openfreemap.org/planet').then((r) => r.json()).then((d) => d.tiles[0]); const r = await fetch((await streets).replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal: AbortSignal.timeout(8000) }); return r.ok ? already(await r.arrayBuffer()) : undefined; } catch { streets = null; return undefined; }
}
const tallies = new Map();
/** One tile's buildings, kept because the count around a door needs the same tiles the map has just drawn. */
function buildings(z, x, y) {
  const key = `${x}/${y}`; if (tallies.has(key)) return tallies.get(key); if (tallies.size > 60) tallies.delete(tallies.keys().next().value);
  const job = file('buildings').then((f) => f.getZxy(z, x, y)).then((t) => { const tally = [], small = t ? trim(t.data, z, y, undefined, tally).slice() : new Uint8Array(); return { small, tally }; }).catch((e) => { tallies.delete(key); throw e; });
  tallies.set(key, job); return job;
}
/** Every mapped building within `reach` metres, from all the tiles the circle touches and not only the ones on the screen. */
async function count(z, lat, lon, reach) {
  const n = 2 ** z, side = (40075016.7 * Math.cos((lat * Math.PI) / 180)) / n, r = reach / side, X = ((lon + 180) / 360) * n, Y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n, jobs = [];
  for (let x = Math.floor(X - r); x <= X + r; x++) for (let y = Math.max(0, Math.floor(Y - r)); y <= Math.min(n - 1, Y + r); y++) jobs.push(buildings(z, ((x % n) + n) % n, y).then(({ tally }) => tally.filter(([a, b]) => Math.hypot(x + a - X, y + b - Y) <= r)));
  const all = (await Promise.all(jobs)).flat(); return { all: all.length, known: all.filter((b) => b[2]).length };
}
if (typeof self !== 'undefined' && self.postMessage) self.onmessage = async ({ data: { id, theme, z, x, y, around } }) => {
  try {
    if (around) return self.postMessage({ id, data: await count(z, around.lat, around.lon, around.reach) });
    if (theme === 'buildings') { const data = (await buildings(z, x, y)).small.slice().buffer; return self.postMessage({ id, data }, [data]); }
    const [t, known] = await Promise.all([file(theme).then((f) => f.getZxy(z, x, y)), theme === 'places' ? shown(z, x, y) : undefined]), small = t ? trim(t.data, z, y, known).slice() : new Uint8Array(); self.postMessage({ id, data: small.buffer }, [small.buffer]); }
  catch (e) { self.postMessage({ id, error: e.message }); }
};
