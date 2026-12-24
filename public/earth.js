// The world map: real streets, buildings and hills for any place on Earth, and a van that finds its own way along the real roads.
// MapLibre comes from this server. Tiles come from OpenFreeMap (OpenStreetMap data) and heights from the open Terrain Tiles set.
import * as maplibre from '/vendor/maplibre-gl.mjs';

const $ = (id) => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)').matches, small = () => innerWidth < 820;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const PICKS = [['Gurugram', 28.4595, 77.0266, 16], ['Mumbai', 18.9267, 72.8235, 16], ['Chennai', 13.0827, 80.2757, 16], ['New York', 40.7527, -73.9840, 15.6], ['Paris', 48.8566, 2.2960, 15.8], ['Tokyo', 35.6595, 139.7005, 16], ['Dubai', 25.1972, 55.2744, 15.6], ['Rio de Janeiro', -22.9640, -43.1790, 15], ['Cape Town', -33.9258, 18.4232, 15], ['Zermatt', 46.0207, 7.7491, 14.6]];

// Three lights. Each is a full set of colours, because a night map is not a day map with the lamp turned down.
const LIGHTS = {
  day: { label: 'Day', land: '#ece7da', built: '#e6dfd0', green: '#b9cf95', wood: '#9dbd7f', water: '#7fb9d6', road: '#ffffff', main: '#ffdf9e', edge: '#cfc4ae', text: '#22332b', halo: '#fffdf6', roof: ['#cfc6b6', '#b9b0a2', '#d9cdb8', '#c6bfb2'], shade: '#3b3226', sun: '#fffaf0', angle: [1.4, 215, 38], power: 0.42, sky: '#4f97d6', horizon: '#dcebf0', fog: '#e6eee9' },
  sunset: { label: 'Sunset', land: '#e9d3b8', built: '#e2c6a8', green: '#b7b377', wood: '#96a066', water: '#6f94b8', road: '#fff0dc', main: '#ffc77a', edge: '#c39e7c', text: '#3a2419', halo: '#fff1df', roof: ['#d9b48f', '#bf977c', '#e0bd93', '#cba385'], shade: '#4a2c1c', sun: '#ffe6cc', angle: [1.4, 235, 48], power: 0.4, sky: '#4c6fa8', horizon: '#ffc48d', fog: '#f6cfa6' },
  night: { label: 'Night', land: '#141d2e', built: '#182336', green: '#1a2f30', wood: '#17292b', water: '#0b1a33', road: '#40506c', main: '#e6a34a', edge: '#0f1726', text: '#e8edf6', halo: '#0c1423', roof: ['#2b344c', '#333c55', '#262f46', '#3a4159'], shade: '#02050c', sun: '#ffffff', angle: [1.4, 215, 40], power: 0.25, sky: '#070d1c', horizon: '#26355a', fog: '#18233c' },
};
LIGHTS.photo = { ...LIGHTS.day, label: 'Satellite', photo: 1, text: '#ffffff', halo: '#14241dcc' };
const WAIT = 15000;

let light = 'day', place = null, map = null, marker = null, trip = 0, visit = 0;
const tell = (name, about) => { if (name) $('name').textContent = name; if (about) $('about').textContent = about; };

/** The open style, with borders left out (lines on open maps are not the official ones everywhere) and our own colours. */
async function makeStyle() {
  const style = await (await fetch('https://tiles.openfreemap.org/styles/liberty', { signal: AbortSignal.timeout(WAIT) })).json();
  style.layers = style.layers.filter((l) => !/boundary|^poi|shield|one_way|natural_earth|hatching|building$/.test(l.id));
  delete style.sources.ne2_shaded;
  style.sources.heights = { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 13, attribution: '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a>' };
  style.sources.relief = { ...style.sources.heights, attribution: '' };
  const roads = style.layers.findIndex((l) => l['source-layer'] === 'transportation');
  style.layers.splice(roads, 0, { id: 'relief', type: 'hillshade', source: 'relief', paint: { 'hillshade-exaggeration': 0.35 } });
  // Real satellite pictures from far away. They have 10 m pixels, so close up the drawn streets and buildings take over.
  style.sources.photo = { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'], tileSize: 256, maxzoom: 14, attribution: '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 &amp; 2017)' };
  style.layers.splice(roads, 0, { id: 'photo', type: 'raster', source: 'photo', paint: {} });
  const b = style.layers.find((l) => l.id === 'building-3d'); b.minzoom = 13.5; b.paint = {};
  // Roofs are a thin plain cap, because a wall texture would otherwise paint windows on them too.
  const roof = { ...b, id: 'roofs', paint: {} }, foot = { type: 'fill', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14.5, filter: ['!', ['has', 'hide_3d']] };
  style.layers = style.layers.filter((l) => l !== b);
  const first = style.layers.findIndex((l) => l.type === 'symbol'), names = style.layers.findLastIndex((l) => l['source-layer'] === 'transportation_name');
  // Street names lie on the road, so buildings may hide them. Names of places stay on top.
  style.layers.splice(names + 1, 0, b, roof); style.layers.splice(first, 0, { ...foot, id: 'shadow' }, { ...foot, id: 'shade', type: 'line' });
  const labels = style.layers.findIndex((l) => l.id === 'shadow');
  style.layers.splice(labels, 0, { id: 'path-glow', type: 'line', source: 'trip', filter: ['==', ['get', 'k'], 'road'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b7a4b', 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 3, 18, 13], 'line-opacity': 0.85 } });
  style.layers.push({ id: 'van', type: 'fill-extrusion', source: 'van', paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-vertical-gradient': false } });
  for (const id of ['trip', 'van']) style.sources[id] = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
  style.projection = { type: 'globe' };
  for (const l of style.layers) l.paint = { ...l.paint, ...paint(l) };
  Object.assign(style, { light: lamp(), sky: air() });
  return style;
}
const lamp = () => { const c = LIGHTS[light]; return { anchor: 'map', color: c.sun, position: c.angle, intensity: c.power }; };
const air = () => { const c = LIGHTS[light]; return { 'sky-color': c.sky, 'horizon-color': c.horizon, 'fog-color': c.fog, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.82, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 6, 0.7, 11, 0] }; };
/** Our colours for one layer of the open style. */
function paint(l) {
  const c = LIGHTS[light], id = l.id, from = l['source-layer'];
  if (id === 'background') return { 'background-color': c.land };
  if (id === 'photo') return { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 1, 13.5, c.photo ?? 0], 'raster-brightness-max': light === 'night' ? 0.3 : 1, 'raster-saturation': light === 'night' ? -0.5 : -0.12, 'raster-contrast': -0.05 };
  if (id === 'relief') return { 'hillshade-shadow-color': light === 'night' ? '#02060f' : '#6d5a45', 'hillshade-highlight-color': light === 'night' ? '#3b4c74' : '#fffaf0' };
  const tall = ['coalesce', ['get', 'render_height'], 5], any = (n) => ['%', ['floor', ['/', ['to-number', ['coalesce', ['id'], 0]], 10]], n], grow = (v) => ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.6, v];
  if (id === 'building-3d') return { 'fill-extrusion-pattern': ['step', tall, ['concat', light + '-low-', ['to-string', any(6)]], 28, ['concat', light + '-mid-', ['to-string', any(3)]], 75, ['concat', light + '-high-', ['to-string', any(3)]]], 'fill-extrusion-height': grow(tall), 'fill-extrusion-base': grow(['coalesce', ['get', 'render_min_height'], 0]), 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true };
  if (id === 'roofs') return { 'fill-extrusion-color': ['match', any(5), 0, c.roof[0], 1, c.roof[1], 2, c.roof[2], c.roof[3]], 'fill-extrusion-height': grow(['+', tall, 0.7]), 'fill-extrusion-base': grow(tall), 'fill-extrusion-opacity': 1 };
  if (id === 'shadow') { const [, az] = c.angle, a = ((az + 180) * Math.PI) / 180, m = (k) => [Math.sin(a) * k, -Math.cos(a) * k]; return { 'fill-color': c.shade, 'fill-opacity': 0.26, 'fill-antialias': false, 'fill-translate-anchor': 'map', 'fill-translate': ['interpolate', ['exponential', 2], ['zoom'], 14, ['literal', m(1)], 19, ['literal', m(32)]] }; }
  if (id === 'shade') return { 'line-color': c.shade, 'line-opacity': 0.28, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14.5, 2, 19, 40], 'line-blur': ['interpolate', ['exponential', 2], ['zoom'], 14.5, 2, 19, 40] };
  if (l.type === 'symbol') return { 'text-color': light === 'day' || light === 'sunset' ? ['step', ['zoom'], '#ffffff', 12, c.text] : c.text, 'text-halo-color': light === 'day' || light === 'sunset' ? ['step', ['zoom'], '#14241dcc', 12, c.halo] : c.halo, 'text-halo-width': 1.6 };
  if (from === 'water') return { 'fill-color': c.water };
  if (from === 'waterway') return { 'line-color': c.water };
  if (id === 'landcover_ice') return { 'fill-color': light === 'night' ? '#33415f' : '#f4f8fb' };
  if (id === 'landcover_wood') return { 'fill-color': c.wood, 'fill-opacity': 0.75 };
  if (l.type === 'fill' && (from === 'park' || /grass|wetland|pitch|cemetery|track/.test(id))) return id === 'landcover_wetland' ? {} : { 'fill-color': c.green, 'fill-opacity': 0.8 };
  if (id === 'park_outline') return { 'line-opacity': 0 };
  if (l.type === 'fill' && from === 'landuse') return { 'fill-color': c.built };
  if (id === 'landcover_sand') return { 'fill-color': light === 'night' ? '#26304a' : '#f0e0b6' };
  if (from === 'transportation' && l.type === 'line') return /casing/.test(id) ? { 'line-color': c.edge } : /rail/.test(id) ? { 'line-color': light === 'night' ? '#55637f' : '#a79f92' } : { 'line-color': /motorway|trunk|primary|secondary/.test(id) ? c.main : c.road };
  return {};
}
// Walls with windows, painted here: brick and plaster for low buildings, concrete for the middle, glass for towers.
const WALLS = { low: ['#ecd9bb', '#d9a37f', '#cdbfa6', '#e6e0d2', '#b98468', '#d3cdb6'], mid: ['#cfc3b0', '#b7a48f', '#c4c6c4'], high: ['#8fa6b5', '#a7aeb0', '#7d94a6'] };
const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
function wall(kind, i, k) {
  const n = 4, cell = 16, g = Object.assign(document.createElement('canvas'), { width: n * cell, height: n * cell }).getContext('2d'), base = WALLS[kind][i];
  g.fillStyle = k === 'night' ? mix(base, '#262d42', 0.74) : k === 'sunset' ? mix(base, '#ffb27a', 0.34) : base; g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = ((x * 7 + y * 13 + i * 5) * 37) % 10, on = k === 'night' ? v < (kind === 'high' ? 5 : 4) : k === 'sunset' && v < 2, glass = on ? ['#ffd58a', '#ffc36b', '#ffe7b8'][v % 3] : k === 'night' ? '#141c30' : k === 'sunset' ? ['#8b6f78', '#a37d78', '#755f70'][v % 3] : ['#5f7886', '#6f8996', '#4f6673'][v % 3];
    g.fillStyle = glass; if (kind === 'high') g.fillRect(x * cell + 1, y * cell + 3, cell - 2, cell - 5); else if (kind === 'mid') g.fillRect(x * cell + 2, y * cell + 4, cell - 4, cell - 8); else g.fillRect(x * cell + 4, y * cell + 4, 8, 9);
    if (kind === 'low' && k !== 'night') { g.fillStyle = '#ffffff66'; g.fillRect(x * cell + 3, y * cell + 13, 10, 1.5); }
  }
  return g.getImageData(0, 0, 64, 64);
}
function paintWalls() { for (const k of Object.keys(LIGHTS)) for (const kind of Object.keys(WALLS)) WALLS[kind].forEach((_, i) => map.addImage(`${k}-${kind}-${i}`, wall(kind, i, k), { pixelRatio: 3 })); }
function setLight(next) {
  light = next; for (const b of $('light').children) b.setAttribute('aria-pressed', String(b.dataset.k === next));
  if (!map) return; for (const l of map.getStyle().layers) for (const [k, v] of Object.entries(paint(l))) map.setPaintProperty(l.id, k, v);
  // The ground is drawn once onto the hills and kept, so it has to be laid again in the new colours.
  map.setLight(lamp()); map.setSky(air()); map.setTerrain(null); map.setTerrain({ source: 'heights', exaggeration: 1 });
}
for (const [k, v] of Object.entries(LIGHTS)) { const b = el('button', '', v.label); b.type = 'button'; b.dataset.k = k; b.setAttribute('aria-pressed', String(k === light)); b.onclick = () => setLight(k); $('light').append(b); }

// ---------------------------------------------------------------- going somewhere
const room = () => (small() ? { left: 0, right: 0, top: 170, bottom: 170 } : { left: 400, right: 0, top: 0, bottom: 0 });
const settled = (ms = 9000) => new Promise((ok) => { const t = setTimeout(done, ms); function done() { clearTimeout(t); map.off('idle', done); ok(); } map.on('idle', done); });
async function goTo(p, { fast = false } = {}) {
  place = p; const mine = ++visit; stopTrip(); $('run').disabled = true; closeHits(); $('q').value = '';
  history.replaceState(null, '', `#${p.lat.toFixed(5)},${p.lon.toFixed(5)},${p.zoom.toFixed(1)}`);
  tell(p.name, `${p.detail ? p.detail + '. ' : ''}Loading the streets…`); document.title = `${p.name} · World map · NDR Rescue`;
  const close = p.zoom >= 13, view = { center: [p.lon, p.lat], zoom: p.zoom - (small() ? 0.5 : 0), pitch: close ? 62 : 25, bearing: close ? -28 : 0, padding: room() };
  marker?.remove(); marker = close ? new maplibre.Marker({ element: el('div', 'door', 'The door'), anchor: 'bottom', offset: [0, -20] }).setLngLat([p.lon, p.lat]).addTo(map) : null;
  if (still || fast) map.jumpTo(view); else map.flyTo({ ...view, duration: Math.min(9000, 2600 + 700 * Math.log2(1 + new maplibre.LngLat(p.lon, p.lat).distanceTo(map.getCenter()) / 20000)), curve: 1.5, essential: false });
  if (!still && !fast) await new Promise((ok) => { map.once('moveend', ok); setTimeout(ok, 10000); });
  await settled(); if (mine !== visit) return;
  const n = close ? map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' }).length : 0, roads = close && graph().size > 4;
  tell(null, !close ? 'Zoom in, or search for a street or landmark, to see its buildings in 3D.' : `${p.detail ? p.detail + '. ' : ''}${n ? 'Buildings, roads and hills are real. Some heights are estimated.' : roads ? 'Nobody has mapped the buildings here yet, so only the roads and hills show.' : 'No roads are mapped here.'}`);
  $('run').disabled = !roads;
}

// ---------------------------------------------------------------- the van
const M = 111320, key = (x, y) => `${Math.round(x / 1.5)},${Math.round(y / 1.5)}`;
/** Roads near the door as a graph in metres, read from the tiles that are already on screen. */
function graph() {
  const [lon0, lat0] = [place.lon, place.lat], k = Math.cos((lat0 * Math.PI) / 180) * M, nodes = new Map(), R = 1100;
  const at = (x, y) => { const id = key(x, y); if (!nodes.has(id)) nodes.set(id, { id, x, y, to: new Map() }); return nodes.get(id); };
  for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation' })) {
    if (/rail|ferry|path|track|aerialway|pier|transit|construction|raceway/.test(f.properties.class) || !/LineString/.test(f.geometry.type)) continue;
    for (const line of f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates) {
      let was = null; for (const [lon, lat] of line) { const x = (lon - lon0) * k, y = (lat - lat0) * M; if (Math.abs(x) > R || Math.abs(y) > R) { was = null; continue; } const n = at(x, y); if (was && was !== n) { const d = Math.hypot(n.x - was.x, n.y - was.y); was.to.set(n, d); n.to.set(was, d); } was = n; }
    }
  }
  return nodes;
}
/** The road point nearest to the door, and a good long way of getting there. */
function route() {
  const nodes = [...graph().values()].sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)); let best = null;
  for (const end of nodes.slice(0, 12)) {
    const far = new Map([[end, 0]]), prev = new Map(), open = new Set([end]), shut = new Set();
    while (open.size) { let n = null; for (const o of open) if (!n || far.get(o) < far.get(n)) n = o; open.delete(n); shut.add(n); if (far.get(n) > 1000) break; for (const [m, d] of n.to) if (!shut.has(m) && far.get(n) + d < (far.get(m) ?? Infinity)) { far.set(m, far.get(n) + d); prev.set(m, n); open.add(m); } }
    let start = end; for (const n of shut) if (Math.abs(far.get(n) - 620) < Math.abs(far.get(start) - 620)) start = n;
    if (!best || far.get(start) > best.length + 150) { best = { length: far.get(start), points: [] }; for (let n = start; n; n = prev.get(n)) best.points.push([n.x, n.y]); }
    if (best.length > 450) break;
  }
  return best && best.length > 40 ? best : null;
}
const world = ([x, y]) => [place.lon + x / (Math.cos((place.lat * Math.PI) / 180) * M), place.lat + y / M];
/** A small van out of three boxes, about one and a half times life size so it can be seen between the buildings. */
function van([x, y], a) {
  const box = (from, to, half, b, h, c) => ({ type: 'Feature', properties: { b, h, c }, geometry: { type: 'Polygon', coordinates: [[[from, -half], [to, -half], [to, half], [from, half], [from, -half]].map(([u, v]) => world([x + Math.cos(a) * u - Math.sin(a) * v, y + Math.sin(a) * u + Math.cos(a) * v]))] } });
  return { type: 'FeatureCollection', features: [box(-4.6, 4.4, 1.9, 0, 0.7, '#20262a'), box(-4.6, 1.9, 1.8, 0.7, 5.0, '#ffffff'), box(-4.61, 1.91, 1.83, 1.9, 2.8, '#0b7a4b'), box(1.9, 4.4, 1.7, 0.7, 2.3, '#ffffff'), box(1.9, 3.7, 1.6, 2.3, 3.8, '#24343d')] };
}
const empty = { type: 'FeatureCollection', features: [] };
function stopTrip() { trip++; $('run').textContent = 'Drive there'; if (map?.getSource('van')) { map.getSource('van').setData(empty); map.getSource('trip').setData(empty); } }
function drive() {
  const r = route(); if (!r) { tell(null, 'The roads mapped here don’t join up, so the van can’t find a way. Try a spot nearby.'); return; }
  stopTrip(); const mine = trip, p = r.points, at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const total = at.at(-1), where = (s) => { let i = 1; while (i < at.length - 1 && at[i] < s) i++; const t = Math.max(0, Math.min(1, (s - at[i - 1]) / (at[i] - at[i - 1] || 1))); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]; };
  map.getSource('trip').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { k: 'road' }, geometry: { type: 'LineString', coordinates: p.map(world) } }] });
  tell(null, `${Math.round(total / 10) * 10} m along the real streets. One failed attempt means driving all of it again.`);
  const end = () => { $('run').textContent = 'Drive again'; tell(null, `${Math.round(total / 10) * 10} m, and nobody answers. On the delivery street you can see how the agent saves this parcel.`); };
  const show = (s) => { const [x, y] = where(s), [u, v] = where(Math.min(total, s + 6)), [q, w] = where(Math.max(0, s - 6)); const a = Math.atan2(v - w, u - q); map.getSource('van').setData(van([x, y], a)); return { x, y, a }; };
  if (still) { show(total); end(); return; }
  $('run').textContent = 'Driving…'; const speed = Math.max(28, total / 20); let began = null, turn = null;
  (function tick(now) {
    if (mine !== trip) return; began ??= now; const s = Math.min(total, ((now - began) / 1000) * speed), v = show(s);
    // Follow from behind and above, turning slowly so corners don't swing the view.
    const want = 90 - (v.a * 180) / Math.PI; turn = turn === null ? map.getBearing() : turn + ((((want - turn) % 360) + 540) % 360 - 180) * 0.022;
    map.jumpTo({ center: world([v.x, v.y]), bearing: turn, pitch: map.getPitch() + (46 - map.getPitch()) * 0.03, zoom: map.getZoom() + (17.6 - (small() ? 0.5 : 0) - map.getZoom()) * 0.03, padding: room() });
    if (s < total) requestAnimationFrame(tick); else { end(); map.easeTo({ center: [place.lon, place.lat], bearing: turn + 35, pitch: 62, zoom: 16.9, duration: 2600, padding: room() }); }
  })(performance.now());
}
$('run').onclick = drive;

// ---------------------------------------------------------------- search
let hits = [], at = -1, asked = 0, timer = 0;
const closeHits = () => { asked++; clearTimeout(timer); hits = []; at = -1; $('hits').hidden = true; $('q').setAttribute('aria-expanded', 'false'); $('q').removeAttribute('aria-activedescendant'); };
const coords = (t) => { const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)(?:\s*,\s*(\d{1,2}(?:\.\d+)?))?\s*$/.exec(t); return m && Math.abs(m[1]) <= 85 && Math.abs(m[2]) <= 180 ? { name: `${m[1]}, ${m[2]}`, detail: '', lat: +m[1], lon: +m[2], zoom: m[3] ? Math.max(2, Math.min(19, +m[3])) : 16 } : null; };
function showHits(note) {
  $('hits').replaceChildren(...(note ? [el('li', 'none', note)] : hits.map((h, i) => { const li = el('li'); li.id = 'hit' + i; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', String(i === at)); li.append(el('b', '', h.name), el('span', '', h.detail)); li.onclick = () => goTo(h); return li; })));
  $('hits').hidden = false; $('q').setAttribute('aria-expanded', 'true'); if (at >= 0) $('q').setAttribute('aria-activedescendant', 'hit' + at); else $('q').removeAttribute('aria-activedescendant');
}
async function look(text) {
  const mine = ++asked;
  try { const r = await fetch('/api/places?' + new URLSearchParams({ q: text }), { signal: AbortSignal.timeout(9000) }), d = await r.json(); if (mine !== asked) return []; if (!r.ok) throw new Error(d.error); hits = d.places; at = -1; showHits(hits.length ? '' : 'No place found. Check the spelling, or add the city or country.'); return hits; }
  catch (e) { if (mine === asked) { hits = []; showHits(e.name === 'TimeoutError' || e instanceof TypeError ? 'Search isn’t answering. You can still type coordinates, like 28.61, 77.21.' : e.message); } return []; }
}
$('q').addEventListener('input', () => { clearTimeout(timer); const t = $('q').value.trim(); if (t.length < 3 || coords(t)) { closeHits(); return; } timer = setTimeout(() => look(t), 350); });
$('q').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHits(); if (!hits.length || !['ArrowDown', 'ArrowUp'].includes(e.key)) return; e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : hits.length + (at < 0 ? 0 : -1))) % hits.length; showHits(); $('hit' + at).scrollIntoView({ block: 'nearest' }); });
$('search').addEventListener('submit', async (e) => { e.preventDefault(); const t = $('q').value.trim(); if (!t || !map) return; clearTimeout(timer); const c = coords(t), h = c ?? hits[Math.max(0, at)] ?? (await look(t))[0]; if (h) goTo(h); });
for (const [name, lat, lon, zoom] of PICKS) { const b = el('button', '', name); b.type = 'button'; b.onclick = () => map && goTo({ name, detail: '', lat, lon, zoom }); $('picks').append(b); }

// ---------------------------------------------------------------- start
const linked = () => { const h = decodeURIComponent(location.hash.slice(1)); return h.startsWith('q=') ? { q: h.slice(2) } : { at: coords(h) }; };
async function open(first) { const l = linked(); if (l.q) { $('q').value = l.q; const [h] = await look(l.q); if (h) return goTo(h); } else if (l.at) return goTo(l.at, { fast: first }); if (first) goTo({ name: 'Gurugram', detail: 'Haryana, India', lat: PICKS[0][1], lon: PICKS[0][2], zoom: PICKS[0][3] }); }
try {
  map = new maplibre.Map({ container: 'map', style: await makeStyle(), center: [77, 22], zoom: small() ? 1.2 : 2.2, maxPitch: 78, maxZoom: 19, attributionControl: { compact: false } });
  map.addControl(new maplibre.NavigationControl({ visualizePitch: true }), 'top-right');
  if (!map.isStyleLoaded()) await new Promise((ok) => map.once('style.load', ok));
  paintWalls(); map.setTerrain({ source: 'heights', exaggeration: 1 });
  // A click moves the door, so any spot on the map can be tried.
  map.on('dblclick', (e) => { e.preventDefault(); goTo({ name: 'This spot', detail: `${e.lngLat.lat.toFixed(4)}, ${e.lngLat.lng.toFixed(4)}`, lat: e.lngLat.lat, lon: e.lngLat.lng, zoom: Math.max(15.5, map.getZoom()) }); });
  map.on('zoom', () => { if (marker) marker.getElement().hidden = map.getZoom() < 11; });
  map.on('dragstart', () => { if ($('run').textContent === 'Driving…') { trip++; $('run').textContent = 'Drive again'; } });
  addEventListener('hashchange', () => open(false)); window.ndrEarth = { map, route: () => route(), goTo };
  open(true);
} catch (e) { console.warn('World map unavailable:', e.message); map = null; tell('The map didn’t load', 'Check the connection and reload the page. The delivery street and the desk still work without it.'); }
