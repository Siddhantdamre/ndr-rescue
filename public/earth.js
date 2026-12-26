// The world map: real streets, buildings and hills for any place on Earth, and a van that finds its own way along the real roads.
// MapLibre comes from this server. Tiles come from OpenFreeMap (OpenStreetMap data) and heights from the open Terrain Tiles set.
// Homes come from Overture's open world file: OpenStreetMap, Google Open Buildings and Microsoft outlines in one.
import * as maplibre from '/vendor/maplibre-gl.mjs';
import { metresApart, plusCode } from '/pluscode.js';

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
const WAIT = 15000, PICK = new URLSearchParams(location.search).has('pick') && parent !== window;

// Inside a chat the map speaks the customer's language, and only asks for one thing.
const ASK = { en: ['Where is your door?', 'Move the map and tap your building. Drag the pin to the exact door.', 'I’m at my door', 'Use this door', 'My door'], hinglish: ['Aapka darwaza kahan hai?', 'Map ko khiskaiye aur apni building dabaiye. Pin ko darwaze tak le jaiye.', 'Main ghar par hoon', 'Yahi darwaza hai', 'Mera darwaza'], hi: ['आपका दरवाज़ा कहाँ है?', 'मैप को खिसकाइए और अपनी बिल्डिंग दबाइए। पिन को दरवाज़े तक ले जाइए।', 'मैं घर पर हूँ', 'यही दरवाज़ा है', 'मेरा दरवाज़ा'], ta: ['உங்கள் கதவு எங்கே?', 'வரைபடத்தை நகர்த்தி உங்கள் கட்டிடத்தைத் தட்டுங்கள். பின்னைச் சரியான கதவுக்கு இழுங்கள்.', 'நான் வீட்டில் இருக்கிறேன்', 'இதுதான் என் கதவு', 'என் கதவு'] }[new URLSearchParams(location.search).get('lang')] ?? null;
// ---------------------------------------------------------------- homes, one tile at a time, prepared beside the page
const jobs = new Map(); let worker = null, job = 0, homes = false;
function tile(theme, z, x, y, around) {
  if (!worker) { worker = new Worker('/earth-tiles.js'); worker.onmessage = ({ data }) => { const j = jobs.get(data.id); jobs.delete(data.id); if (data.error) j?.no(new Error(data.error)); else j?.ok(data.data); }; worker.onerror = () => { for (const j of jobs.values()) j.no(new Error('Homes could not be read')); jobs.clear(); }; }
  return new Promise((ok, no) => { const id = ++job; jobs.set(id, { ok, no }); setTimeout(() => { if (jobs.delete(id)) no(new Error('Homes took too long')); }, 40000); worker.postMessage({ id, theme, z, x, y, around }); });
}
maplibre.addProtocol('homes', async ({ url }) => {
  const [, theme, z, x, y] = /^homes:\/\/(\w+)\/(\d+)\/(\d+)\/(\d+)/.exec(url), one = () => tile(theme, +z, +x, +y);
  const data = await one().catch(() => new Promise((ok) => setTimeout(ok, 1500)).then(one));
  if (theme === 'buildings') swapHomes(true); return { data };
});
/** The full set of homes takes over once it has really arrived. Until then, or if it never does, the simpler buildings stay. */
function swapHomes(on) { if (homes === on || !map?.getLayer('building-3d')) return; homes = on; for (const id of ['building-3d', 'roofs']) map.setLayerZoomRange(id, 13.5, on ? 14.4 : 24); for (const id of ['shadow', 'shade']) map.setLayerZoomRange(id, 14.5, on ? 14.6 : 24); }

/** Without a graphics card the processor draws the map, and a slightly softer one moves far better. */
function drawnByProcessor() {
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info'), name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext(); return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}
const M = 111320, empty = { type: 'FeatureCollection', features: [] };
let light = 'day', hills = 1, tapping = null, relit = null, place = null, map = null, marker = null, trip = 0, visit = 0;
const tell = (name, about) => { if (PICK && ASK) { $('name').textContent = ASK[0]; $('about').textContent = ASK[1]; return; } if (name) $('name').textContent = name; if (about) $('about').textContent = about; };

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
  const both = (l) => ['building', 'part'].map((k) => ({ ...l, id: `${l.id}-${k}`, source: 'homes', 'source-layer': k, minzoom: 14.4, paint: {} }));
  const from = (theme) => ({ type: 'vector', tiles: [`homes://${theme}/{z}/{x}/{y}`], minzoom: 14, maxzoom: 14, attribution: theme === 'buildings' ? '<a href="https://docs.overturemaps.org/attribution" target="_blank" rel="noopener">Overture Maps</a> (Google Open Buildings, Microsoft)' : '' });
  style.sources.homes = from('buildings'); style.sources.numbers = from('addresses'); style.sources.named = from('places');
  style.layers = style.layers.filter((l) => l !== b);
  const first = style.layers.findIndex((l) => l.type === 'symbol'), names = style.layers.findLastIndex((l) => l['source-layer'] === 'transportation_name');
  // Street names lie on the road, so buildings may hide them. Names of places stay on top.
  style.layers.splice(names + 1, 0, b, roof, ...both({ id: 'home', type: 'fill-extrusion' }), ...both({ id: 'top', type: 'fill-extrusion' }), { id: 'chosen', type: 'fill-extrusion', source: 'chosen', paint: {} });
  style.layers.splice(first, 0, { ...foot, id: 'shadow' }, { ...foot, id: 'shade', type: 'line' }, ...both({ id: 'shadow', type: 'fill' }), ...both({ id: 'shade', type: 'line' }));
  const labels = style.layers.findIndex((l) => l.id === 'shadow');
  style.layers.splice(labels, 0, { id: 'path-glow', type: 'line', source: 'trip', filter: ['==', ['get', 'k'], 'road'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b7a4b', 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 3, 18, 13], 'line-opacity': 0.85 } });
  style.layers.splice(labels, 0, { id: 'path-walk', type: 'line', source: 'trip', filter: ['==', ['get', 'k'], 'walk'], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#1457c0', 'line-width': 5, 'line-dasharray': [0.1, 2] } });
  // House numbers where a city publishes them, and named shops and landmarks, because that is how people find a door.
  const label = (id, source, layer, field, minzoom, size) => ({ id, type: 'symbol', source, 'source-layer': layer, minzoom, layout: { 'text-field': field, 'text-size': size, 'text-font': ['Noto Sans Regular'], 'text-max-width': 8, 'text-padding': 3, ...(id === 'shop' ? { 'symbol-sort-key': ['-', 10, ['get', 'q']] } : {}) } });
  style.layers.push({ ...label('landmark', 'openmaptiles', 'poi', ['coalesce', ['get', 'name:latin'], ['get', 'name']], 16, 12), filter: ['<', ['coalesce', ['get', 'rank'], 99], ['step', ['zoom'], 26, 17, 120, 18, 1e6]] },
    // Shops, schools and temples from Overture that the street map does not know. Unsure ones are paler and only show close up.
    { ...label('shop', 'named', 'place', ['get', 'n'], 16, 12), filter: ['>=', ['zoom'], ['case', ['==', ['get', 'u'], 1], 18, 16]] }, { ...label('peak', 'openmaptiles', 'mountain_peak', ['concat', '▲ ', ['coalesce', ['get', 'name:latin'], ['get', 'name']], ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], '']], 11, 12), filter: ['has', 'name'] }, label('number', 'numbers', 'number', ['get', 'n'], 17, 11.5), label('number-osm', 'openmaptiles', 'housenumber', ['get', 'housenumber'], 17, 11.5));
  style.layers.push({ id: 'van', type: 'fill-extrusion', source: 'van', paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-vertical-gradient': false } });
  for (const id of ['trip', 'van', 'chosen']) style.sources[id] = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
  style.projection = { type: 'globe' };
  for (const l of style.layers) l.paint = { ...l.paint, ...paint(l) };
  Object.assign(style, { light: lamp(), sky: air() });
  return style;
}
const lamp = () => { const c = LIGHTS[light]; return { anchor: 'map', color: c.sun, position: c.angle, intensity: c.power }; };
const air = () => { const c = LIGHTS[light]; return { 'sky-color': c.sky, 'horizon-color': c.horizon, 'fog-color': c.fog, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.82, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 6, 0.7, 11, 0] }; };
/** Our colours for one layer of the open style. */
function paint(l) {
  const c = LIGHTS[light], id = l.id.replace(/-(building|part)$/, ''), from = l['source-layer'];
  if (id === 'background') return { 'background-color': c.land };
  if (id === 'photo') return { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 1, 13.5, c.photo ?? 0], 'raster-brightness-max': light === 'night' ? 0.3 : 1, 'raster-saturation': light === 'night' ? -0.5 : -0.12, 'raster-contrast': -0.05 };
  if (id === 'relief') return { 'hillshade-shadow-color': light === 'night' ? '#02060f' : '#6d5a45', 'hillshade-highlight-color': light === 'night' ? '#3b4c74' : '#fffaf0' };
  if (id === 'home') { const v = ['get', 'v'], h = ['get', 'h'], kind = (k, n) => ['concat', `${light}-${k}-`, ['to-string', ['%', v, n]]]; return { 'fill-extrusion-pattern': ['step', h, kind('low', 6), 28, kind('mid', 3), 75, kind('high', 3)], 'fill-extrusion-height': h, 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true }; }
  if (id === 'top') return { 'fill-extrusion-color': ['match', ['%', ['get', 'v'], 5], 0, c.roof[0], 1, c.roof[1], 2, c.roof[2], c.roof[3]], 'fill-extrusion-height': ['+', ['get', 'h'], 0.5], 'fill-extrusion-base': ['get', 'h'], 'fill-extrusion-opacity': 1 };
  if (id === 'chosen') return { 'fill-extrusion-color': '#12a066', 'fill-extrusion-height': ['+', ['get', 'h'], 0.9], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-opacity': 0.92 };
  const tall = ['coalesce', ['get', 'render_height'], 5], any = (n) => ['%', ['floor', ['/', ['to-number', ['coalesce', ['id'], 0]], 10]], n], grow = (v) => ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.6, v];
  if (id === 'building-3d') return { 'fill-extrusion-pattern': ['step', tall, ['concat', light + '-low-', ['to-string', any(6)]], 28, ['concat', light + '-mid-', ['to-string', any(3)]], 75, ['concat', light + '-high-', ['to-string', any(3)]]], 'fill-extrusion-height': grow(tall), 'fill-extrusion-base': grow(['coalesce', ['get', 'render_min_height'], 0]), 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true };
  if (id === 'roofs') return { 'fill-extrusion-color': ['match', any(5), 0, c.roof[0], 1, c.roof[1], 2, c.roof[2], c.roof[3]], 'fill-extrusion-height': grow(['+', tall, 0.7]), 'fill-extrusion-base': grow(tall), 'fill-extrusion-opacity': 1 };
  if (id === 'shadow') { const [, az] = c.angle, a = ((az + 180) * Math.PI) / 180, m = (k) => [Math.sin(a) * k, -Math.cos(a) * k]; return { 'fill-color': c.shade, 'fill-opacity': 0.26, 'fill-antialias': false, 'fill-translate-anchor': 'map', 'fill-translate': ['interpolate', ['exponential', 2], ['zoom'], 14, ['literal', m(1)], 19, ['literal', m(32)]] }; }
  if (id === 'shade') return { 'line-color': c.shade, 'line-opacity': 0.28, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14.5, 2, 19, 40], 'line-blur': ['interpolate', ['exponential', 2], ['zoom'], 14.5, 2, 19, 40] };
  if (l.type === 'symbol') return { 'text-color': light === 'day' || light === 'sunset' ? ['step', ['zoom'], '#ffffff', 12, c.text] : c.text, 'text-halo-color': light === 'day' || light === 'sunset' ? ['step', ['zoom'], '#14241dcc', 12, c.halo] : c.halo, 'text-halo-width': 1.6, ...(id === 'shop' ? { 'text-opacity': ['case', ['==', ['get', 'u'], 1], 0.62, 1] } : {}) };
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
  const n = 4, cell = 16, g = Object.assign(document.createElement('canvas'), { width: n * cell * 2, height: n * cell * 2 }).getContext('2d'), base = WALLS[kind][i]; g.scale(2, 2);
  g.fillStyle = k === 'night' ? mix(base, '#262d42', 0.74) : k === 'sunset' ? mix(base, '#ffb27a', 0.34) : base; g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = ((x * 7 + y * 13 + i * 5) * 37) % 10, on = k === 'night' ? v < (kind === 'high' ? 5 : 4) : k === 'sunset' && v < 2, glass = on ? ['#ffd58a', '#ffc36b', '#ffe7b8'][v % 3] : k === 'night' ? '#141c30' : k === 'sunset' ? ['#8b6f78', '#a37d78', '#755f70'][v % 3] : ['#5f7886', '#6f8996', '#4f6673'][v % 3];
    g.fillStyle = glass; if (kind === 'high') g.fillRect(x * cell + 1, y * cell + 3, cell - 2, cell - 5); else if (kind === 'mid') g.fillRect(x * cell + 2, y * cell + 4, cell - 4, cell - 8); else g.fillRect(x * cell + 4, y * cell + 4, 8, 9);
    if (kind === 'low' && k !== 'night') { g.fillStyle = '#ffffff66'; g.fillRect(x * cell + 3, y * cell + 13, 10, 1.5); }
  }
  return g.getImageData(0, 0, 128, 128);
}
function paintWalls() { for (const k of Object.keys(LIGHTS)) for (const kind of Object.keys(WALLS)) WALLS[kind].forEach((_, i) => map.addImage(`${k}-${kind}-${i}`, wall(kind, i, k), { pixelRatio: 6 })); }
function setLight(next) {
  light = next; for (const b of $('light').children) b.setAttribute('aria-pressed', String(b.dataset.k === next));
  if (!map) return; for (const l of map.getStyle().layers) for (const [k, v] of Object.entries(paint(l))) map.setPaintProperty(l.id, k, v);
  // The ground is drawn once onto the hills and kept, so it has to be laid again in the new colours.
  map.setLight(lamp()); map.setSky(air()); map.setTerrain(null); map.setTerrain({ source: 'heights', exaggeration: hills }); relit?.();
}
for (const [k, v] of Object.entries(LIGHTS)) { const b = el('button', '', v.label); b.type = 'button'; b.dataset.k = k; b.setAttribute('aria-pressed', String(k === light)); b.onclick = () => setLight(k); $('light').append(b); }

// ---------------------------------------------------------------- going somewhere
const room = () => (PICK ? { left: 0, right: 0, top: 40, bottom: 190 } : small() ? { left: 0, right: 0, top: 170, bottom: 170 } : { left: 400, right: 0, top: 0, bottom: 0 });
const settled = (ms = 14000) => new Promise((ok) => { const t = setTimeout(done, ms); function done() { clearTimeout(t); map.off('idle', done); ok(); } map.on('idle', done); });
async function goTo(p, { fast = false } = {}) {
  place = p; const mine = ++visit; stopTrip(); $('run').disabled = true; whereTo.close(); $('q').value = '';
  history.replaceState(null, '', `${location.search}#${p.lat.toFixed(5)},${p.lon.toFixed(5)},${p.zoom.toFixed(1)}`);
  tell(p.name, `${p.detail ? p.detail + '. ' : ''}Loading the streets…`); document.title = `${p.name} · World map · NDR Rescue`;
  const close = p.zoom >= 13, view = { center: [p.lon, p.lat], zoom: p.zoom - (small() && !PICK ? 0.5 : 0), pitch: PICK ? 35 : close ? 62 : 25, bearing: close && !PICK ? -28 : 0, padding: room() };
  setDoor(close ? p : null);
  if (still || fast) map.jumpTo(view); else map.flyTo({ ...view, duration: Math.min(9000, 2600 + 700 * Math.log2(1 + new maplibre.LngLat(p.lon, p.lat).distanceTo(map.getCenter()) / 20000)), curve: 1.5, essential: false });
  if (!still && !fast) await new Promise((ok) => { map.once('moveend', ok); setTimeout(ok, 10000); });
  await settled(); if (mine !== visit) return;
  const n = close ? await count(p) : null; if (mine !== visit) return; const roads = close && graph().size > 4;
  tell(null, !close ? 'Zoom in, or search for a street or landmark, to see its buildings in 3D.' : (p.detail ? p.detail + '. ' : '') + (n.all ? `${n.all.toLocaleString('en-IN')} mapped buildings within 500 m. ${n.known === n.all ? 'All heights are recorded.' : n.known ? `${n.known.toLocaleString('en-IN')} ${n.known === 1 ? 'height is' : 'heights are'} recorded; the rest are estimated.` : 'Shapes are real; heights are estimated.'} Tap one to choose its door.` : roads ? 'Nobody has mapped the buildings here yet, so only the roads and hills show.' : 'No roads or buildings are mapped within 500 m of here.'));
  $('run').disabled = !roads;
}

/** Buildings around the door, each counted once, whatever the screen shows. The simpler map stands in when the homes did not come. */
async function count(p) {
  if (homes) try { return await tile('buildings', 14, 0, 0, { lat: p.lat, lon: p.lon, reach: 500 }); } catch (e) { console.warn('Count:', e.message); }
  const seen = new Set(); for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) { const [lon, lat] = first(f.geometry); if (metresApart(p, { lat, lon }) <= 500) seen.add(`${lon.toFixed(5)},${lat.toFixed(5)}`); }
  return { all: seen.size, known: 0 };
}
const first = (g) => { let c = g.coordinates; while (Array.isArray(c[0])) c = c[0]; return c; };

// ---------------------------------------------------------------- the door
let door = null;
function setDoor(p, shape) {
  // The map opens on the middle of a pincode. That is not anybody's door, so it cannot be sent until they choose one.
  if (PICK) { const chosen = !!(p && (shape || p.mine)); $('use').disabled = !chosen; if (!chosen) p = null; }
  door = p ? { lat: p.lat, lon: p.lon } : null; marker?.remove(); marker = null; $('spot').hidden = $('start').hidden = !p; clearRoute();
  if (p && begin && metresApart(p, begin) > 500000) { begin = null; $('from').value = ''; startPin?.remove(); }
  map.getSource('chosen')?.setData(shape ?? empty); if (!p) return;
  marker = new maplibre.Marker({ element: el('div', 'door', PICK && ASK ? ASK[4] : 'The door'), anchor: 'bottom', offset: [0, -20], draggable: true }).setLngLat([p.lon, p.lat]).addTo(map);
  marker.on('dragend', () => { const at = marker.getLngLat(); door = { lat: at.lat, lon: at.lng }; showSpot(); if (begin) findWay(); }); showSpot(); if (begin) findWay();
}
function showSpot() {
  const { lat, lon } = door, at = `${lat.toFixed(6)},${lon.toFixed(6)}`; $('code').textContent = plusCode(lat, lon); $('copy').textContent = 'Copy';
  $('gmaps').href = `https://www.google.com/maps/search/?api=1&query=${at}`; $('gstreet').href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${at}`; $('gearth').href = `https://earth.google.com/web/@${at},0a,350d,35y,0h,60t,0r`;
}
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('code').textContent); $('copy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('code')); $('copy').textContent = 'Selected'; } };
/** Tapping a building puts the door on the wall that faces the nearest road, which is where most doors are. It can be dragged. */
function choose(e) {
  const hit = map.queryRenderedFeatures(e.point, { layers: ['home-building', 'home-part', 'top-building', 'top-part'].filter((x) => map.getLayer(x)) })[0];
  if (PICK && !hit) { // from far away a tap comes closer; close up, open ground can be a door too
    if (map.getZoom() < 15.6) { map.easeTo({ center: e.lngLat, zoom: 16.8, duration: still ? 0 : 1200, padding: room() }); return true; }
    place = { name: '', detail: '', lat: e.lngLat.lat, lon: e.lngLat.lng, zoom: map.getZoom(), mine: true }; setDoor(place); return true;
  }
  if (!hit) return false;
  place = { ...(place ?? {}), lat: e.lngLat.lat, lon: e.lngLat.lng };
  const rings = hit.geometry.type === 'Polygon' ? [hit.geometry.coordinates[0]] : hit.geometry.coordinates.map((x) => x[0]), k = Math.cos((place.lat * Math.PI) / 180) * M, xy = ([lon, lat]) => [(lon - place.lon) * k, (lat - place.lat) * M], nodes = [...graph().values()]; let best = null;
  const near = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))), q = [a[0] + dx * t, a[1] + dy * t]; return { q, d: Math.hypot(p[0] - q[0], p[1] - q[1]) }; };
  for (const ring of rings) for (let i = 1; i < ring.length; i++) { const a = xy(ring[i - 1]), b = xy(ring[i]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; for (const n of nodes) { if (Math.hypot(n.x - mid[0], n.y - mid[1]) > 260) continue; for (const o of n.to.keys()) { const w = near(mid, [n.x, n.y], [o.x, o.y]); if (!best || w.d < best.d) best = { d: w.d, at: mid }; } } }
  const [lon, lat] = best ? world(best.at) : first(hit.geometry), shape = { type: 'Feature', properties: { h: hit.properties.h, b: hit.properties.b }, geometry: hit.geometry };
  place = { name: hit.properties.n || 'This building', detail: '', lat, lon, zoom: map.getZoom() }; stopTrip(); setDoor(place, shape);
  tell(place.name, `${hit.properties.e ? 'About' : ''} ${Math.round(hit.properties.h)} m tall${hit.properties.e ? ' (estimated)' : ''}. The door is set on the side facing the road. Drag it if the real one is elsewhere.`.trim());
  history.replaceState(null, '', `${location.search}#${lat.toFixed(5)},${lon.toFixed(5)},${map.getZoom().toFixed(1)}`); $('run').disabled = !nodes.length; return true;
}

// ---------------------------------------------------------------- hub to door, along real roads
let begin = null, way = null, startPin = null, wanted = 0;
const km = (m) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 20000 ? 1 : 0)} km`), mins = (s) => (s < 5400 ? `${Math.max(1, Math.round(s / 60))} min` : `${(s / 3600).toFixed(1)} hours`);
function clearRoute() { way = null; wanted++; $('turns').hidden = true; if (map?.getSource('trip')) map.getSource('trip').setData(empty); }
const line = (k, c) => ({ type: 'Feature', properties: { k }, geometry: { type: 'LineString', coordinates: c } });
const drawWay = () => map.getSource('trip').setData({ type: 'FeatureCollection', features: [line('road', way.line), line('walk', [way.line.at(-1), [door.lon, door.lat]])] });
async function findWay() {
  stopTrip(); clearRoute(); const mine = ++wanted, to = door; tell(null, `Finding the road from ${begin.name}…`);
  try {
    const r = await fetch(`/api/route?from=${begin.lat.toFixed(5)},${begin.lon.toFixed(5)}&to=${to.lat.toFixed(5)},${to.lon.toFixed(5)}`, { signal: AbortSignal.timeout(20000) }), d = await r.json(); if (mine !== wanted) return; if (!r.ok) throw new Error(d.error);
    way = d; drawWay(); startPin?.remove(); startPin = new maplibre.Marker({ element: el('div', 'start', begin.name), anchor: 'bottom' }).setLngLat(way.line[0]).addTo(map);
    const on = Math.round(metresApart({ lat: way.line.at(-1)[1], lon: way.line.at(-1)[0] }, to));
    tell(null, `${km(way.metres)} from ${begin.name}, about ${mins(way.seconds)} without traffic${on > 8 ? `, then ${km(Math.max(10, on))} on foot` : ''}.`);
    $('turns').hidden = false; $('turns').querySelector('ol').replaceChildren(...way.steps.map((x) => { const li = el('li', '', x.text); if (x.metres) li.append(el('span', '', km(Math.max(10, x.metres)))); return li; }));
    const box = new maplibre.LngLatBounds(); for (const c of way.line) box.extend(c); map.fitBounds(box, { padding: { left: (small() ? 40 : 440), right: 60, top: small() ? 230 : 70, bottom: small() ? 270 : 70 }, pitch: 35, bearing: 0, duration: still ? 0 : 1800, maxZoom: 16 }); $('run').disabled = false;
  } catch (e) { if (mine === wanted) tell(null, e.name === 'TimeoutError' || e instanceof TypeError ? 'The route didn’t load. Check the connection and try again.' : e.message); }
}
/** The last stretch before the door, in the same form the local search gives. */
function lastStretch() {
  const k = Math.cos((place.lat * Math.PI) / 180) * M, pts = way.line.map(([lon, lat]) => [(lon - place.lon) * k, (lat - place.lat) * M]).reverse(), out = [pts[0]]; let length = 0;
  for (let i = 1; i < pts.length && length < 900; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (d < 0.5) continue; const t = Math.min(1, (900 - length) / d); out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]); length += d * t; }
  return length > 20 ? { length, points: out.reverse() } : null;
}

// ---------------------------------------------------------------- the van
const key = (x, y) => `${Math.round(x / 1.5)},${Math.round(y / 1.5)}`;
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
function stopTrip() { trip++; $('run').textContent = 'Drive there'; if (map?.getSource('van')) { map.getSource('van').setData(empty); if (way) drawWay(); else map.getSource('trip').setData(empty); } }
function drive() {
  if (door) place = { ...place, ...door };
  const r = way ? lastStretch() : route(); if (!r) { tell(null, 'The roads mapped here don’t join up, so the van can’t find a way. Try a spot nearby.'); return; }
  stopTrip(); const mine = trip, p = r.points, at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const total = at.at(-1), where = (s) => { let i = 1; while (i < at.length - 1 && at[i] < s) i++; const t = Math.max(0, Math.min(1, (s - at[i - 1]) / (at[i] - at[i - 1] || 1))); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]; };
  if (!way) map.getSource('trip').setData({ type: 'FeatureCollection', features: [line('road', p.map(world)), line('walk', [world(p.at(-1)), [door.lon, door.lat]])] });
  const said = way ? `${km(way.metres)} from ${begin.name}` : `${Math.round(total / 10) * 10} m`; tell(null, way && way.metres > 950 ? `${said}. Showing the last ${km(total)}.` : `${said} along the real streets. One failed attempt means driving all of it again.`);
  const end = () => { $('run').textContent = 'Drive again'; tell(null, `${said}, and nobody answers. On the delivery street you can see how the agent saves this parcel.`); };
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
const coords = (t) => { const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)(?:\s*,\s*(\d{1,2}(?:\.\d+)?))?\s*$/.exec(t); return m && Math.abs(m[1]) <= 85 && Math.abs(m[2]) <= 180 ? { name: `${m[1]}, ${m[2]}`, detail: '', lat: +m[1], lon: +m[2], zoom: m[3] ? Math.max(2, Math.min(19, +m[3])) : 16 } : null; };
/** One search box with its own list of suggestions. The page has two: where the door is, and where the van starts. */
function searchBox(form, box, list, pick) {
  let hits = [], at = -1, asked = 0, timer = 0;
  const close = () => { asked++; clearTimeout(timer); hits = []; at = -1; list.hidden = true; box.setAttribute('aria-expanded', 'false'); box.removeAttribute('aria-activedescendant'); };
  const take = (h) => { close(); pick(h); };
  function show(note) {
    list.replaceChildren(...(note ? [el('li', 'none', note)] : hits.map((h, i) => { const li = el('li'); li.id = list.id + i; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', String(i === at)); li.append(el('b', '', h.name), el('span', '', h.detail)); li.onclick = () => take(h); return li; })));
    list.hidden = false; box.setAttribute('aria-expanded', 'true'); if (at >= 0) box.setAttribute('aria-activedescendant', list.id + at); else box.removeAttribute('aria-activedescendant');
  }
  /** `go`: Go was pressed. Only then may the server ask the stand-in service, when the first one is down. */
  async function look(text, go = false) {
    const mine = ++asked;
    try { const r = await fetch('/api/places?' + new URLSearchParams(go ? { q: text, go: '1' } : { q: text }), { signal: AbortSignal.timeout(12000) }), d = await r.json(); if (mine !== asked) return []; if (!r.ok) throw new Error(go ? d.error : 'Press Go to search.'); hits = d.places; at = -1; show(hits.length ? '' : 'No place found. Check the spelling, or add the city or country.'); return hits; }
    catch (e) { if (mine === asked) { hits = []; show(e.name === 'TimeoutError' || e instanceof TypeError ? 'Search isn’t answering. You can still type coordinates, like 28.61, 77.21.' : e.message); } return []; }
  }
  box.addEventListener('input', () => { clearTimeout(timer); const t = box.value.trim(); if (t.length < 3 || coords(t)) { close(); return; } timer = setTimeout(() => look(t), 350); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); if (!hits.length || !['ArrowDown', 'ArrowUp'].includes(e.key)) return; e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : hits.length + (at < 0 ? 0 : -1))) % hits.length; show(); $(list.id + at).scrollIntoView({ block: 'nearest' }); });
  form.addEventListener('submit', async (e) => { e.preventDefault(); const t = box.value.trim(); if (!t || !map) return; clearTimeout(timer); const h = coords(t) ?? hits[Math.max(0, at)] ?? (await look(t, true))[0]; if (h) take(h); });
  return { close, look };
}
const whereTo = searchBox($('search'), $('q'), $('hits'), (h) => goTo(h));
searchBox($('start'), $('from'), $('starts'), (h) => { begin = h; $('from').value = h.name; findWay(); });
for (const [name, lat, lon, zoom] of PICKS) { const b = el('button', '', name); b.type = 'button'; b.onclick = () => map && goTo({ name, detail: '', lat, lon, zoom }); $('picks').append(b); }

// ---------------------------------------------------------------- start
const linked = () => { const h = decodeURIComponent(location.hash.slice(1)); return h.startsWith('q=') ? { q: h.slice(2) } : { at: coords(h) }; };
async function open(first) { const l = linked(); if (l.q) { $('q').value = l.q; const [h] = await whereTo.look(l.q, true); if (h) return goTo(h); } else if (l.at) return goTo(l.at, { fast: first }); if (first) goTo({ name: 'Gurugram', detail: 'Haryana, India', lat: PICKS[0][1], lon: PICKS[0][2], zoom: PICKS[0][3] }); }
// Drawn finer than the screen, so edges and labels stay crisp. A machine that cannot keep up gives some of it back.
const soft = drawnByProcessor(); let sharp = Math.min(2, small() ? devicePixelRatio : devicePixelRatio * 1.6), drawnAt = 0, pace = 17, moves = 0;
let tap = 0;
try {
  map = new maplibre.Map({ container: 'map', style: await makeStyle(), center: [77, 22], zoom: small() ? 1.2 : 2.2, maxPitch: 78, maxZoom: 19, attributionControl: { compact: false }, ...(soft ? { pixelRatio: 0.6, fadeDuration: 0 } : { pixelRatio: sharp }) });
  if (!soft) map.on('render', () => { const now = performance.now(), gap = now - drawnAt; drawnAt = now; if (gap > 400 || !map.isMoving() || !map.areTilesLoaded()) return; pace = pace * 0.94 + gap * 0.06; if (++moves > 40 && pace > 27 && sharp > 1) { sharp = Math.max(1, sharp * 0.8); map.setPixelRatio(sharp); pace = 17; moves = 0; } });
  map.addControl(new maplibre.NavigationControl({ visualizePitch: true }), 'top-right');
  if (!map.isStyleLoaded()) await new Promise((ok) => map.once('style.load', ok));
  paintWalls(); map.setTerrain({ source: 'heights', exaggeration: 1 });
  map.on('click', (e) => { if (tapping) return tapping(e.lngLat); clearTimeout(tap); tap = setTimeout(() => choose(e), 260); });
  map.on('error', (e) => { if (e.sourceId === 'homes') { console.warn('Homes:', e.error?.message); swapHomes(false); } });
  if (PICK) { document.body.classList.add('pick'); $('use').hidden = $('here').hidden = false; if (ASK) { $('here').textContent = ASK[2]; $('use').textContent = ASK[3]; $('spot').querySelector('.code span').textContent = 'Plus Code'; } $('use').onclick = () => door && parent.postMessage({ door }, location.origin); }
  $('here').onclick = () => { tell(null, 'Asking your phone where it is…'); navigator.geolocation.getCurrentPosition(({ coords: c }) => { goTo({ name: 'Where you are', detail: `Your phone is sure to about ${km(Math.max(10, c.accuracy))}. Drag the pin to the door`, lat: c.latitude, lon: c.longitude, zoom: 17.5, mine: true }); }, () => tell(null, 'Your phone didn’t share its location. Move the map and tap your building instead.'), { enableHighAccuracy: true, timeout: 15000 }); };
  // A double click moves the door, so any spot on the map can be tried.
  map.on('dblclick', (e) => { e.preventDefault(); if (tapping) return; clearTimeout(tap); goTo({ name: 'This spot', detail: `${e.lngLat.lat.toFixed(4)}, ${e.lngLat.lng.toFixed(4)}`, lat: e.lngLat.lat, lon: e.lngLat.lng, zoom: Math.max(15.5, map.getZoom()), mine: true }); });
  map.on('zoom', () => { if (marker) marker.getElement().hidden = map.getZoom() < 11; });
  map.on('dragstart', () => { if ($('run').textContent === 'Driving…') { trip++; $('run').textContent = 'Drive again'; } });
  addEventListener('hashchange', () => open(false)); window.ndrEarth = { map, route: () => route(), goTo, choose, count: () => count(place), homes: () => homes, way: () => way, door: () => door };
  if (!PICK) {
    const { start } = await import('/earth-tools.js');
    start({
      map, maplibre, light: setLight, goTo, first, km, mins, still, tell, view: () => light, place: () => place, door: () => door, way: () => way, begin: () => begin, homes: () => homes,
      hills: (n) => { hills = n; map.setTerrain({ source: 'heights', exaggeration: n }); }, tap: (fn) => { tapping = fn; }, relit: (fn) => { relit = fn; }, repaint: () => { for (const l of map.getStyle().layers) for (const [k, v] of Object.entries(paint(l))) map.setPaintProperty(l.id, k, v); },
      drive: (from, to) => { begin = from; $('from').value = from.name; place = { ...place, ...to }; setDoor(to); },
    });
  }
  open(true);
  if (!PICK) (await import('/tour.js')).mapTour();
} catch (e) { console.warn('World map unavailable:', e.message); map = null; tell('The map didn’t load', 'Check the connection and reload the page. The delivery street and the desk still work without it.'); }
