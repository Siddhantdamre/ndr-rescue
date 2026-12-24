// The desk's live map: every failed delivery at its pincode, over real streets and real 3D buildings.
// MapLibre comes from this server. Only the map tiles come from outside (OpenFreeMap, OpenStreetMap data), and no customer data is sent for them.
import * as maplibre from '/vendor/maplibre-gl.mjs';

const SHOW = { total: 'All', urgent: 'Waiting for us', disputed: 'Dispute the courier', rescued: 'Rescued' };
const COLOR = { total: '#14241d', urgent: '#b86e00', disputed: '#b3372a', rescued: '#0b7a4b' };
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k !== null && k !== undefined)); return e; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `open(place)` shows that place's conversations in the list. */
export async function createMap(root, { reasons, open }) {
  const box = el('div', 'canvas'), side = el('aside', 'mapside'), pick = el('div', 'pick'), note = el('p', 'mapnote'); pick.setAttribute('role', 'group'); pick.setAttribute('aria-label', 'What to show');
  note.textContent = 'Loading the map…'; root.replaceChildren(box, pick, side, note);
  let show = 'total', data = { places: [] }, chosen = null, ready = false;
  const style = await (await fetch('https://tiles.openfreemap.org/styles/liberty', { signal: AbortSignal.timeout(15000) })).json();
  // Borders are left out: this map is about addresses, and boundary lines on open maps are not the official Indian ones.
  style.layers = style.layers.filter((l) => !/boundary/.test(l.id) && !/^poi/.test(l.id));
  const b3 = style.layers.find((l) => l.id === 'building-3d'); if (b3) { b3.minzoom = 14; b3.paint['fill-extrusion-color'] = '#e2d3ba'; b3.paint['fill-extrusion-opacity'] = 0.92; }
  // Keep every city clear of the panels that sit on top of the map.
  const INDIA = [[71.5, 10.3], [86.5, 29.4]], room = () => (box.clientWidth > 760 ? { left: 330, right: 60, top: 40, bottom: 70 } : { left: 20, right: 20, top: 60, bottom: Math.round(box.clientHeight * 0.45) });
  const map = new maplibre.Map({ container: box, style, bounds: INDIA, fitBoundsOptions: { padding: room() }, maxPitch: 70, attributionControl: { compact: false }, cooperativeGestures: false });
  map.addControl(new maplibre.NavigationControl({ visualizePitch: true }), 'top-right');
  // Not 'load': that waits for every tile to be painted, which never happens in a background tab.
  if (!map.isStyleLoaded()) await new Promise((ok) => map.once('style.load', ok));

  const sum = (k) => ['+', ['get', k]];
  map.addSource('places', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 46, clusterMaxZoom: 12, clusterProperties: { v: sum('v') } });
  map.addLayer({ id: 'dots', type: 'circle', source: 'places', paint: { 'circle-color': COLOR.total, 'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'v']], 1, 12, 5, 18, 22, 34], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5, 'circle-opacity': ['case', ['==', ['get', 'exact'], 0], 0.72, 0.95] } });
  map.addLayer({ id: 'counts', type: 'symbol', source: 'places', layout: { 'text-field': ['to-string', ['get', 'v']], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
  ready = true;

  const draw = () => {
    if (!ready) return;
    const some = data.places.filter((p) => p[show] > 0);
    map.getSource('places').setData({ type: 'FeatureCollection', features: some.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { key: p.key, v: p[show], exact: p.exact ? 1 : 0 } })) });
    map.setPaintProperty('dots', 'circle-color', COLOR[show]);
    pick.replaceChildren(...Object.entries(SHOW).map(([k, label]) => { const b = el('button', '', label, el('span', '', String(data.places.reduce((n, p) => n + p[k], 0)))); b.type = 'button'; b.setAttribute('aria-pressed', String(k === show)); b.onclick = () => { show = k; draw(); }; return b; }));
    const on = pick.querySelector('[aria-pressed=true]'); pick.scrollLeft = on.offsetLeft - 20;
    const rough = data.places.filter((p) => !p.exact).reduce((n, p) => n + p.total, 0);
    note.textContent = `Dots are pincodes, not homes.${rough ? ` ${rough} of ${data.places.reduce((n, p) => n + p.total, 0)} have a pincode that is not on the open map, so they are at their city’s centre.` : ''}${data.unplaced ? ` ${data.unplaced} could not be placed.` : ''}`;
    panel();
  };
  function panel() {
    const p = data.places.find((x) => x.key === chosen);
    if (!p) {
      const cities = new Map(); for (const x of data.places) if (x[show]) { const c = cities.get(x.city) ?? { n: 0, lat: 0, lon: 0 }; c.n += x[show]; c.lat += x.lat * x[show]; c.lon += x.lon * x[show]; cities.set(x.city, c); }
      side.replaceChildren(el('h2', '', SHOW[show] === 'All' ? 'Failed deliveries' : SHOW[show]), ...[...cities].sort((a, b) => b[1].n - a[1].n).map(([name, c]) => { const b = el('button', 'city', el('span', '', name), el('b', '', String(c.n))); b.type = 'button'; b.onclick = () => fly([c.lon / c.n, c.lat / c.n], 10.6, 0); return b; }));
      if (!cities.size) side.append(el('p', '', 'None right now.')); return;
    }
    const row = (k, v) => el('li', '', el('span', '', k), el('b', '', String(v))), b = (label, fn, cls) => { const x = el('button', cls, label); x.type = 'button'; x.onclick = fn; return x; };
    side.replaceChildren(...[b('All cities', () => { chosen = null; panel(); map.fitBounds(INDIA, { padding: room(), pitch: 0, bearing: 0, animate: !still }); }, 'back'), el('h2', '', p.exact ? `${p.label}, ${p.city}` : p.city), p.exact ? null : el('p', '', 'These pincodes are not on the open map, so they are shown together at the city’s centre.'),
      el('ul', 'why', row('Failed deliveries', p.total), row('Not contacted yet', p.queue), row('Waiting for us', p.urgent), row('Rescued', p.rescued), row('Dispute the courier', p.disputed)), el('h3', '', 'Why they failed'), el('ul', 'why', ...Object.entries(p.reasons).sort((x, y) => y[1] - x[1]).map(([k, n]) => row(reasons[k], n))),
      p.total > p.queue ? b('Open the conversations', () => open(p, 'chats'), 'primary') : null, p.queue ? b('Open those not contacted', () => open(p, 'queue')) : null].filter(Boolean));
  }
  // Aim at the middle of the part of the map the panels leave free.
  const fly = (center, zoom, pitch) => { const r = room(); map[still ? 'easeTo' : 'flyTo']({ center, zoom, pitch, bearing: pitch ? -20 : 0, offset: [(r.left - r.right) / 2, (r.top - r.bottom) / 2], ...(still ? { animate: false } : { duration: 2600 }) }); };
  map.on('click', 'dots', async (e) => {
    const f = e.features[0], at = f.geometry.coordinates;
    if (f.properties.cluster) return fly(at, Math.min(13, (await map.getSource('places').getClusterExpansionZoom(f.properties.cluster_id)) + 0.6), 0);
    chosen = f.properties.key; panel(); fly(at, data.places.find((p) => p.key === chosen).exact ? 16 : 12.5, 58);
  });
  for (const [t, c] of [['mouseenter', 'pointer'], ['mouseleave', '']]) map.on(t, 'dots', () => { map.getCanvas().style.cursor = c; });
  let seen = '';
  return { map, resize: () => map.resize(), set(next) { const key = JSON.stringify(next); if (key === seen) return; seen = key; data = next; draw(); } };
}
