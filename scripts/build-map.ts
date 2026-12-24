/**
 * Builds the two map files from OpenStreetMap, so the site itself never calls a map-data service:
 *   public/world/place.json   the real neighbourhood drawn on the front page
 *   config/pincodes.json      where each pincode is, for the desk's map
 * Run: npm run map:build            Raw answers are cached in eval/out/osm (not in git).
 * Data © OpenStreetMap contributors, ODbL: https://www.openstreetmap.org/copyright
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const cache = new URL('../eval/out/osm/', import.meta.url); mkdirSync(cache, { recursive: true });
interface P { lat: number; lon: number }
interface Element { type: string; id: number; lat?: number; lon?: number; center?: P; geometry?: P[]; members?: { role: string; geometry?: P[] }[]; tags?: Record<string, string> }
async function osm(name: string, query: string): Promise<Element[]> {
  const file = new URL(name + '.json', cache);
  for (let i = 0; !existsSync(file); i++) {
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'user-agent': 'ndr-rescue-map-build/1.0' }, body: new URLSearchParams({ data: `[out:json][timeout:170];${query}` }) });
    const text = await r.text(); if (r.ok && text.startsWith('{')) { writeFileSync(file, text); break; }
    if (i === 5) throw new Error(`${name}: ${r.status}`); await new Promise((ok) => setTimeout(ok, 15_000 * (i + 1)));
  }
  return JSON.parse(readFileSync(file, 'utf8')).elements;
}

// ---- the neighbourhood: Sector 17C Road, Gurugram. x runs along the road, z across it (south-east is +z), in metres.
const STREET = 687295424, HOME = 34, ALONG = 125.6, ACROSS = -2.0, REACH = 1000;
async function place() {
  const all = await osm('near', '(way[building](28.4623,77.0498,28.4863,77.0766);relation[building](28.4623,77.0498,28.4863,77.0766);way[highway](28.4623,77.0498,28.4863,77.0766);way[leisure](28.4623,77.0498,28.4863,77.0766);way[landuse](28.4623,77.0498,28.4863,77.0766);way[natural](28.4623,77.0498,28.4863,77.0766);node[natural=tree](28.4623,77.0498,28.4863,77.0766);node[railway=station](28.4623,77.0498,28.4863,77.0766););out geom qt;');
  const g = all.find((e) => e.id === STREET)!.geometry!, o = g[0], KX = Math.cos((o.lat * Math.PI) / 180) * 111_320, KY = 110_850;
  const east = (p: P) => (p.lon - o.lon) * KX, north = (p: P) => (p.lat - o.lat) * KY, L = Math.hypot(east(g[5]), north(g[5])), ux = east(g[5]) / L, uy = north(g[5]) / L;
  const xz = (p: P): [number, number] => [east(p) * ux + north(p) * uy - ALONG, east(p) * uy - north(p) * ux + ACROSS];
  // Tenths of a metre, each point stored as the step from the one before.
  const pack = (pts: [number, number][]) => { let a = 0, b = 0; return pts.flatMap(([x, z]) => { const i = Math.round(x * 10), j = Math.round(z * 10), d = [i - a, j - b]; a = i; b = j; return d; }); };
  const near = (pts: [number, number][]) => pts.some(([x, z]) => Math.hypot(x - HOME, z) < REACH);
  const buildings: number[][] = [], roads: unknown[] = [], green: number[][] = [], water: number[][] = [], trees: number[] = [];
  let mapped = 0;
  const WIDTH: Record<string, number> = { motorway: 13, trunk: 13, primary: 12, secondary: 10, tertiary: 8.4, residential: 6.4, living_street: 5, unclassified: 6.4, service: 4, motorway_link: 6.5, trunk_link: 6.5, primary_link: 6.5, secondary_link: 6.5, tertiary_link: 6, pedestrian: 4 };
  for (const e of all) {
    const t = e.tags ?? {}, rings = e.geometry ? [e.geometry] : (e.members ?? []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry!);
    if (t.building && t.building !== 'roof') for (const ring of rings) {
      const pts = ring.slice(0, -1).map(xz); if (pts.length < 3 || !near(pts)) continue;
      const area = Math.abs(pts.reduce((s, [x, z], i) => { const [p, q] = pts[(i + 1) % pts.length]; return s + x * q - p * z; }, 0)) / 2; if (area < 12) continue;
      // Heights are rarely mapped here. Where they are missing, floors are a guess from the size of the plot.
      const known = Number(t['building:levels']) || Math.round(Number(t.height) / 3.2) || 0, h = (e.id * 2654435761) % 4294967296 / 4294967296; if (known) mapped++;
      const floors = known || (area < 50 ? 1 + Math.round(h) : area < 260 ? 2 + Math.floor(h * 2.6) : area < 900 ? 3 + Math.floor(h * 3) : 4 + Math.floor(h * 4));
      buildings.push([floors, ...pack(pts)]);
    }
    if (e.geometry && WIDTH[t.highway] && t.tunnel !== 'yes') { const pts = e.geometry.map(xz); if (near(pts)) roads.push([e.id === STREET || t.name === 'Sector 17C Road' ? 8.4 : WIDTH[t.highway], pack(pts)]); }
    if (e.geometry && (['park', 'garden', 'pitch', 'golf_course'].includes(t.leisure) || ['grass', 'forest', 'recreation_ground'].includes(t.landuse) || ['wood', 'scrub'].includes(t.natural))) { const pts = e.geometry.slice(0, -1).map(xz); if (pts.length > 2 && near(pts)) green.push(pack(pts)); }
    if (e.geometry && t.natural === 'water') { const pts = e.geometry.slice(0, -1).map(xz); if (pts.length > 2 && near(pts)) water.push(pack(pts)); }
    if (t.natural === 'tree' && e.lat) { const p = xz(e as P); if (near([p])) trees.push(...p.map(Math.round)); }
  }
  // Public places only. No home on the map is named.
  const NAMED: Record<string, string> = { 'Leisure Valley Park': 'Leisure Valley Park', Sukhrali: 'Sukhrali', 'Sector 29': 'Sector 29', '17B Market': '17B Market' };
  const names: [string, number, number][] = []; const seen = new Set<string>();
  for (const e of [...all, ...await osm('names', '(node[railway=station](28.4623,77.0498,28.4863,77.0766);nwr[place][name](28.4623,77.0498,28.4863,77.0766););out center;')]) {
    const n = e.tags?.name ?? '', label = e.tags?.railway === 'station' ? `${n} metro` : NAMED[n]; if (!label || seen.has(label)) continue;
    const ps = e.geometry ?? [e.center ?? (e as P)], mid = xz({ lat: ps.reduce((s, p) => s + p.lat, 0) / ps.length, lon: ps.reduce((s, p) => s + p.lon, 0) / ps.length }); if (!near([mid])) continue; seen.add(label); names.push([label, ...mid.map(Math.round) as [number, number]]);
  }
  const out = { name: 'Sector 17C Road, Gurugram', source: '© OpenStreetMap contributors, ODbL', at: [o.lat, o.lon], heightsMapped: mapped, buildings, roads, green, water, trees, names };
  writeFileSync(new URL('../public/world/place.json', import.meta.url), JSON.stringify(out));
  console.log(`${buildings.length} buildings (${mapped} with mapped heights), ${roads.length} roads, ${green.length} green areas, ${water.length} water, ${trees.length / 2} trees, names: ${names.map((n) => n[0]).join(', ')}, ${Math.round(JSON.stringify(out).length / 1024)} KB`);
}

// ---- pincodes: the middle of the mapped addresses that carry each one
const CITIES: Record<string, [number, number]> = { Delhi: [28.6139, 77.209], Gurugram: [28.4595, 77.0266], Mumbai: [19.076, 72.8777], Bengaluru: [12.9716, 77.5946], Hyderabad: [17.385, 78.4867], Chennai: [13.0827, 80.2707], Pune: [18.5204, 73.8567], Jaipur: [26.9124, 75.7873], Lucknow: [26.8467, 80.9462], Patna: [25.5941, 85.1376], Coimbatore: [11.0168, 76.9558], Kolkata: [22.5726, 88.3639], Ahmedabad: [23.0225, 72.5714] };
async function pincodes() {
  const found: Record<string, P[]> = {};
  for (const [city, [lat, lon]] of Object.entries(CITIES)) {
    const list = await osm('pin-' + city, `nwr["addr:postcode"~"^[1-9][0-9]{5}$"](${lat - 0.28},${lon - 0.3},${lat + 0.28},${lon + 0.3});out tags center qt;`);
    for (const e of list) { const p = e.center ?? (e.lat ? (e as P) : null); if (p) (found[e.tags!['addr:postcode']] ??= []).push(p); }
  }
  const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1], pins: Record<string, [number, number]> = {};
  for (const [pin, ps] of Object.entries(found).sort()) if (ps.length >= 3) pins[pin] = [Number(mid(ps.map((p) => p.lat)).toFixed(4)), Number(mid(ps.map((p) => p.lon)).toFixed(4))];
  writeFileSync(new URL('../config/pincodes.json', import.meta.url), JSON.stringify({ source: '© OpenStreetMap contributors, ODbL. Middle of the mapped addresses with each pincode (at least 3).', cities: CITIES, pins }).replace(/(\],)"/g, '$1\n"') + '\n');
  console.log(`${Object.keys(pins).length} pincodes from ${Object.values(found).reduce((n, p) => n + p.length, 0)} addresses`, pins['400013'], pins['110001'], pins['560051']);
}
await place(); await pincodes();
