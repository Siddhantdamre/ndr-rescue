// The world map's tools. earth.js hands over the map and what is on it. Every answer comes from the tiles on screen or from the route already found.
import { area, circle, COMPASS, gpx, heading, sun, table, tally } from './handy.js';
import { metresApart, plusCode } from './pluscode.js';
import { aloud, ask, copy, el, full, keys, mine, panel, print, rows, save, toolbox } from './tools.js';

export const LIST = table(`
# Look at it differently
above | From straight above | A flat view, as on a paper map | 2
street | From the street | Low beside the door, as the courier sees it | 3
north | Turn north up | So the map matches a compass | N
around | Circle the door | Slowly turns around the door to show every side | O
sure | Which heights are real? | Green roofs have a recorded height; the others are estimates | G
bare | Hide buildings | Shows the lanes that buildings cover | B
names | Hide names | A clean picture without labels | T
steep | Steeper hills | Doubles the height, so slopes are easy to see
as_now | Light as it is there now | Day, sunset or night from the real position of the sun
scale | Scale bar | Shows how long 100 metres are on screen
light | Save battery | Fewer pixels and no shadows, for older phones
clean | Only the map | Hides the panels
full | Full screen | Hides the browser’s own bars
# Measure
ruler | Measure a distance | Tap points along a lane or a wall | M
plot | Measure an area | Tap the corners of a plot or a yard
walk | Five minutes on foot | A 400 metre circle around the door
detour | Road against straight line | How much longer the road is than the direct way
height | How high is the door? | Metres above the sea
climb | Hills on the way | The highest and lowest point of the route, and the total climb
tallest | Tallest building nearby | A tower to look out for, within 500 metres
crowded | How crowded is it? | Buildings within 50, 100, 250 and 500 metres
mapped_by | Who mapped these buildings? | How many come from people, Google or Microsoft, and how many heights are estimates
dark | When does it get dark there? | Sunrise and sunset at the door today
# Help somebody find the door
landmarks | Landmarks near the door | Named places close by, with distance and direction | L
nearest_street | Which street is it on? | The nearest named street, and how far the door is from it
directions | Describe the way | A short text a courier can follow without a map
for_courier | Copy a message for the courier | Door code, landmark and link in one text
me | Where am I? | Your own position, and how far the door is
centre | Put the door in the middle | Moves the door to the centre of the screen
before | Back to the last place | Returns to where the map was before | Backspace
keep | Keep this place | Saves it under a name, in this browser | K
kept | My places | Everything you kept
# The route
swap | Drive it the other way | From the door back to the start
failed_trip | What does a failed visit cost? | Distance and time for one more attempt, there and back
speak_turns | Read the turns aloud | For the driver, one after another
copy_turns | Copy the turns | Turn by turn, as text
gpx | Save the route as a file | GPX, for a satnav or another map app
navigate | Start it in Google Maps | Opens live navigation on your phone
# Keep and share
link | Copy a link to this view | Opens the same place for somebody else | C
coordinates | Copy the coordinates | Latitude and longitude of the door
other_app | Open in another map app | Hands the door to the map app on your phone
picture | Save a picture | What you see now, with the map credits | S
print | Print it | Map, door code and turns on paper
keys | Keyboard shortcuts | All keys on one page | ?
`);

export function start(ctx) {
  const { map, km } = ctx, $ = (id) => document.getElementById(id), empty = { type: 'FeatureCollection', features: [] }, room = () => ({ left: innerWidth < 820 ? 0 : 400, right: 0, top: 0, bottom: 0 });
  const door = () => ctx.door() ?? fail('Choose a place first, close enough to see its buildings.'), fail = (t) => { throw new Error(t); }, way = () => ctx.way() ?? fail('Set a starting point under “Drive from” first.');
  const move = (to) => map.easeTo({ duration: ctx.still ? 0 : 1100, padding: room(), ...to }), at = (d) => [d.lon, d.lat], fixed = (d) => `${d.lat.toFixed(6)}, ${d.lon.toFixed(6)}`, link = () => location.href;
  const show = (test, on) => { for (const l of map.getStyle().layers) if (test(l)) map.setLayoutProperty(l.id, 'visibility', on ? 'visible' : 'none'); };
  for (const id of ['ring', 'ruler']) { map.addSource(id, { type: 'geojson', data: empty }); map.addLayer({ id: id + '-fill', type: 'fill', source: id, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#1457c0', 'fill-opacity': id === 'ring' ? 0.12 : 0.2 } }); map.addLayer({ id: id + '-line', type: 'line', source: id, paint: { 'line-color': '#1457c0', 'line-width': 3.5 } }); }
  map.addLayer({ id: 'ruler-dot', type: 'circle', source: 'ruler', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#1457c0', 'circle-stroke-width': 3 } });
  // ---- what is around the door
  const once = new Set(['building', 'part']);
  function buildings() {
    if (!ctx.homes()) fail('The buildings are still loading. Try again in a moment.'); const d = door(), seen = new Map();
    for (const k of once) for (const f of map.querySourceFeatures('homes', { sourceLayer: k })) { const [lon, lat] = ctx.first(f.geometry), id = `${lon.toFixed(5)},${lat.toFixed(5)}`, far = metresApart(d, { lat, lon }); if (far <= 500 && !seen.has(id)) seen.set(id, { ...f.properties, lat, lon, far }); }
    return seen.size ? [...seen.values()] : fail('No building is mapped within 500 metres.');
  }
  function landmarks() {
    const d = door(), seen = new Map(); for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'poi' })) { const p = f.properties, name = p['name:latin'] ?? p.name; if (!name || f.geometry.type !== 'Point') continue; const [lon, lat] = f.geometry.coordinates, far = metresApart(d, { lat, lon }); if (far < 1500 && !(seen.get(name)?.far <= far)) seen.set(name, { name, kind: String(p.subclass ?? p.class ?? '').replaceAll('_', ' '), lat, lon, far, way: heading({ lat, lon }, d) }); }
    // Places the street map does not know. Unsure ones are left out here, because a courier would look for them.
    for (const f of map.querySourceFeatures('named', { sourceLayer: 'place' })) { const p = f.properties; if (p.u || f.geometry.type !== 'Point') continue; const [lon, lat] = f.geometry.coordinates, far = metresApart(d, { lat, lon }); if (far < 1500 && !(seen.get(p.n)?.far <= far)) seen.set(p.n, { name: p.n, kind: String(p.k ?? '').replaceAll('_', ' '), lat, lon, far, way: heading({ lat, lon }, d) }); }
    return [...seen.values()].sort((a, b) => a.far - b.far);
  }
  function streets() {
    const d = door(), k = 111320 * Math.cos((d.lat * Math.PI) / 180), best = new Map();
    for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation_name' })) { const name = f.properties['name:latin'] ?? f.properties.name; if (!name || !/Line/.test(f.geometry.type)) continue; for (const l of f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates) for (let i = 1; i < l.length; i++) { const [ax, ay, bx, by] = [(l[i - 1][0] - d.lon) * k, (l[i - 1][1] - d.lat) * 111320, (l[i][0] - d.lon) * k, (l[i][1] - d.lat) * 111320], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), far = Math.hypot(ax + dx * t, ay + dy * t); if (far < (best.get(name)?.far ?? 1500)) best.set(name, { name, far }); } }
    return [...best.values()].sort((a, b) => a.far - b.far);
  }
  const words = () => { const s = streets()[0], l = landmarks().slice(0, 2), w = ctx.way(); return [w && `From ${ctx.begin().name}, ${km(w.metres)}: ${w.steps.filter((x) => x.metres > 60 || /Stop/.test(x.text)).map((x) => x.text).join('. ')}.`, s && `The door is ${s.far < 15 ? 'on' : km(Math.max(10, s.far)) + ' from'} ${s.name}.`, ...l.map((x) => `It is ${km(Math.max(10, x.far))} ${x.way} of ${x.name}.`), `Door code: ${plusCode(door().lat, door().lon)}`].filter(Boolean).join('\n'); };
  const said = (title, text) => { const b = el('button', 'primary', 'Copy'); b.onclick = () => copy(text).then((t) => { b.textContent = t; }); panel(title, ...text.split('\n').map((x) => el('p', '', x)), el('p', '', b)); };
  // ---- measuring by tapping
  let points = [], closed = false; const card = el('div'); card.id = 'ruler'; card.hidden = true; document.body.append(card);
  const drawRuler = () => {
    const ring = closed && points.length > 2, f = points.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } })); if (points.length > 1) f.push({ type: 'Feature', properties: {}, geometry: ring ? { type: 'Polygon', coordinates: [[...points, points[0]]] } : { type: 'LineString', coordinates: points } }); map.getSource('ruler').setData({ type: 'FeatureCollection', features: f });
    const long = points.slice(1).reduce((a, [lon, lat], i) => a + metresApart({ lon, lat }, { lon: points[i][0], lat: points[i][1] }), 0), m2 = area(points), undo = el('button', '', 'Undo'), done = el('button', 'primary', 'Done'); undo.onclick = () => { points.pop(); drawRuler(); }; done.onclick = () => box.go(closed ? 'plot' : 'ruler');
    card.replaceChildren(el('b', '', closed ? (ring ? `${Math.round(m2).toLocaleString('en-IN')} m²` : 'Tap 3 corners') : points.length > 1 ? (long < 1000 ? `${long.toFixed(long < 100 ? 1 : 0)} m` : `${(long / 1000).toFixed(2)} km`) : 'Tap two points'), closed && ring ? `${Math.round(m2 * 10.7639).toLocaleString('en-IN')} square feet` : 'Along the ground, without slopes', el('div', '', undo, done));
  };
  const measure = (id, other, ring) => async (on) => { if (on && box.is(other)) await box.go(other); closed = ring; points = []; ctx.tap(on ? ({ lng, lat }) => { points.push([lng, lat]); drawRuler(); } : null); card.hidden = !on; drawRuler(); map.getCanvas().style.cursor = on ? 'crosshair' : ''; return on ? 'Tap the map to measure. Press Done when finished.' : ''; };
  // ---- places visited, most recent last
  const seen = []; const go = ctx.goTo; let turning = 0;
  setInterval(() => { const p = ctx.place(); if (p && seen.at(-1) !== p) { if (!seen.length || metresApart(seen.at(-1), p) > 30) seen.push(p); else seen[seen.length - 1] = p; if (seen.length > 30) seen.shift(); } }, 500);
  let bar = null, here = null; const position = () => new Promise((ok, no) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, () => no(new Error('This browser did not give a position. Allow location for this site and try again.')), { enableHighAccuracy: true, timeout: 15000 }) : no(new Error('This browser has no position.'))));
  const clock = (t) => t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), offset = () => Math.round(door().lon / 15);
  /** A picture of the map with its credits on it, which the map's owners ask for. */
  const picture = () => new Promise((ok) => { map.once('render', () => { const a = map.getCanvas(), c = el('canvas'); c.width = a.width; c.height = a.height; const g = c.getContext('2d'); g.drawImage(a, 0, 0); const r = a.width / a.clientWidth, t = '© OpenStreetMap contributors · Overture Maps · OpenFreeMap · EOxCloudless (Copernicus Sentinel)'; g.font = `${12 * r}px sans-serif`; const w = g.measureText(t).width; g.fillStyle = '#ffffffd9'; g.fillRect(a.width - w - 16 * r, a.height - 22 * r, w + 16 * r, 22 * r); g.fillStyle = '#22332b'; g.fillText(t, a.width - w - 8 * r, a.height - 7 * r); ok(c); }); map.triggerRepaint(); });

  const roofs = () => { for (const k of once) map.setPaintProperty('top-' + k, 'fill-extrusion-color', ['case', ['==', ['get', 'e'], 1], '#cdbb9e', '#0f9a5f']); };

  const run = {
    above: () => { move({ pitch: 0 }); }, street: () => { move({ center: at(door()), zoom: 18.6, pitch: 78 }); }, north: () => { move({ bearing: 0 }); }, full, keys: () => keys(LIST),
    as_now: () => { const c = map.getCenter(), s = sun(c.lat, c.lng), k = s.height > 10 ? 'day' : s.height > -5 ? 'sunset' : 'night'; ctx.light(k); return s.height > 0 ? `The sun stands ${Math.round(s.height)}° high in the ${COMPASS[Math.round(s.from / 45) % 8]}.` : `The sun is ${Math.round(-s.height)}° below the horizon.`; },
    detour: () => { const w = way(), d = metresApart({ lon: w.line[0][0], lat: w.line[0][1] }, door()); panel('Road against straight line', rows([['By road', km(w.metres)], ['Straight line', km(d)], ['The road is', `${(w.metres / d).toFixed(1)} times as long`]])); },
    height: () => { const h = map.queryTerrainElevation(at(door())); if (h === null) fail('The heights are still loading. Try again in a moment.'); return `About ${Math.round(h / (box.is('steep') ? 2 : 1))} metres above the sea.`; },
    climb: () => { const w = way(), k = box.is('steep') ? 2 : 1, h = w.line.map((c) => map.queryTerrainElevation(c)).filter((x) => x !== null).map((x) => x / k); if (h.length < w.line.length * 0.8) fail('Zoom out until the whole route is on screen, then try again.'); let up = 0, from = h[0]; for (const x of h) { if (x > from + 5) { up += x - from; from = x; } else if (x < from) from = x; } panel('Hills on the way', rows([['Lowest point', `${Math.round(Math.min(...h))} m`], ['Highest point', `${Math.round(Math.max(...h))} m`], ['Climb in total', `about ${Math.round(up)} m`]])); },
    tallest: () => { const b = buildings().sort((x, y) => y.h - x.h)[0]; move({ center: [b.lon, b.lat], zoom: 17.2 }); return `${b.n || 'A building'}, ${b.e ? 'about ' : ''}${Math.round(b.h)} m${b.e ? ' (estimated)' : ''}, ${km(Math.max(10, b.far))} ${heading(door(), b)} of the door.`; },
    crowded: () => { const b = buildings(); panel('Buildings around the door', rows([50, 100, 250, 500].map((m) => [`Within ${m} m`, b.filter((x) => x.far <= m).length.toLocaleString('en-IN')]))); },
    mapped_by: () => { const b = buildings(), from = { g: 'Google Open Buildings', m: 'Microsoft', o: 'OpenStreetMap, by people' }; panel('Who mapped these buildings', rows([...tally(b, (x) => from[x.s] ?? 'Another source').map(([k, n]) => [k, n.toLocaleString('en-IN')]), ['Height recorded', b.filter((x) => !x.e).length.toLocaleString('en-IN')], ['Height estimated', b.filter((x) => x.e).length.toLocaleString('en-IN')]])); },
    dark: () => { const d = door(), noon = new Date(); noon.setUTCHours(12 - offset(), 0, 0, 0); const find = (from, by) => { for (let i = 0; i < 780; i++) { const t = new Date(+from + i * by * 60000); if (sun(d.lat, d.lon, t).height < -0.8) return t; } return null; }, up = find(noon, -1), down = find(noon, 1); if (!up || !down) return sun(d.lat, d.lon, noon).height > 0 ? 'The sun does not set there today.' : 'The sun does not rise there today.'; const left = (down - Date.now()) / 60000; panel('Daylight at the door', rows([['Sunrise', clock(up)], ['Sunset', clock(down)], ['Light left today', left > 0 && Date.now() > +up ? ctx.mins(left * 60) : left > 0 ? 'Not light yet' : 'Already dark']]), el('p', '', 'Shown in the time of your own clock.')); },
    landmarks: () => { const l = landmarks().slice(0, 12); if (!l.length) fail('No named place is mapped near this door.'); panel('Landmarks near the door', rows(l.map((x) => [x.name, x.kind, `${km(Math.max(10, x.far))}, the door is ${x.way} of it`]))); },
    nearest_street: () => { const s = streets(); if (!s.length) fail('No street with a name is mapped near this door.'); panel('Streets near the door', rows(s.slice(0, 5).map((x) => [x.name, x.far < 15 ? 'at the door' : km(Math.max(10, x.far))]))); },
    directions: () => { said('The way to the door', words()); }, for_courier: () => copy(`${words()}\n${link()}`, 'Message copied. Paste it to the courier.'),
    me: async () => { const { coords: c } = await position(), p = { lat: c.latitude, lon: c.longitude }; here?.remove(); here = new ctx.maplibre.Marker({ element: el('div', 'me') }).setLngLat(at(p)).addTo(map); const d = ctx.door(); if (!d) { move({ center: at(p), zoom: 16 }); return 'This is where you are.'; } const b = new ctx.maplibre.LngLatBounds(); b.extend(at(p)); b.extend(at(d)); map.fitBounds(b, { padding: { ...room(), left: room().left + 60, right: 60, top: 80, bottom: 80 }, maxZoom: 17, duration: ctx.still ? 0 : 1200 }); return `The door is ${km(Math.max(10, metresApart(p, d)))} ${heading(p, d)} of you, in a straight line.`; },
    centre: () => { move({ center: at(door()) }); }, before: () => { const p = seen.at(-2); if (!p) fail('This is the first place you opened.'); seen.splice(-2); go(p); return ''; },
    keep: async () => { const p = { ...ctx.place(), ...(ctx.door() ?? {}) }, name = (await ask('Keep this place as', p.name))?.trim(); if (!name) return ''; mine.set('places', [...mine.get('places', []).filter((x) => x.name !== name), { name, lat: p.lat, lon: p.lon, zoom: map.getZoom() }].slice(-60)); return `“${name}” is kept.`; },
    kept: () => { const all = mine.get('places', []); if (!all.length) fail('Nothing kept yet. Choose “Keep this place” first.'); const d = panel('My places', rows(all.toReversed().map((x) => { const b = el('button', '', x.name), r = el('button', '', 'Remove'); b.onclick = () => { d.close(); go({ ...x, detail: '' }); }; r.onclick = () => { mine.set('places', mine.get('places', []).filter((y) => y.name !== x.name)); r.closest('tr').remove(); }; return [b, `${x.lat.toFixed(4)}, ${x.lon.toFixed(4)}`, r]; }))); },
    swap: () => { way(); const d = door(), b = ctx.begin(); ctx.drive({ name: ctx.place().name || 'The door', ...d }, { lat: b.lat, lon: b.lon, name: b.name, detail: '' }); },
    failed_trip: () => { const w = way(); panel('One more attempt', rows([['There and back', km(w.metres * 2)], ['Driving time without traffic', ctx.mins(w.seconds * 2)], ['Three attempts in all', km(w.metres * 6)]]), el('p', '', 'A van delivers many parcels in one round, so the extra cost of one more stop is usually smaller than this. It is the whole cost when the parcel goes alone.')); },
    speak_turns: () => aloud(way().steps.map((x) => x.text + (x.metres ? `, ${km(Math.max(10, x.metres))}` : ''))), copy_turns: () => copy(way().steps.map((x, i) => `${i + 1}. ${x.text}${x.metres ? ` (${km(Math.max(10, x.metres))})` : ''}`).join('\n'), 'Turns copied.'), gpx: () => save('route-to-the-door.gpx', gpx(`To ${plusCode(door().lat, door().lon)}`, way().line), 'application/gpx+xml'),
    navigate: () => { window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(fixed(door()).replace(' ', ''))}&travelmode=driving`, '_blank', 'noopener'); return 'Google Maps opens in a new tab.'; },
    link: () => { const c = ctx.door() ?? { lat: map.getCenter().lat, lon: map.getCenter().lng }; return copy(`${location.origin}/earth#${c.lat.toFixed(5)},${c.lon.toFixed(5)},${map.getZoom().toFixed(1)}`, 'Link copied.'); }, coordinates: () => copy(fixed(door()), 'Coordinates copied.'), other_app: () => { const d = fixed(door()).replace(' ', ''); window.open(`geo:${d}?q=${d}`, '_self'); return 'If nothing opens, this device has no map app for it.'; },
    picture: async () => { const c = await picture(), b = await new Promise((ok) => c.toBlob(ok, 'image/png')); return save('map.png', b); },
    print: async () => { const c = await picture(), i = el('img'); i.style.width = '100%'; i.src = c.toDataURL('image/jpeg', 0.9); await i.decode(); const d = ctx.door(), w = ctx.way(); return print(ctx.place()?.name || 'Map', i, d ? el('p', '', words()) : '', w ? rows(w.steps.map((x, n) => [n + 1, x.text, x.metres ? km(Math.max(10, x.metres)) : ''])) : ''); },
  };
  const flip = {
    around: (on) => { const mineNow = ++turning; if (!on) return; const d = door(); map.easeTo({ center: at(d), zoom: Math.max(17, map.getZoom()), pitch: 60, padding: room(), duration: ctx.still ? 0 : 900 }); let last = 0; setTimeout(() => (function tick(now) { if (mineNow !== turning) return; if (last && now) map.setBearing(map.getBearing() + (now - last) * 0.012); last = now; requestAnimationFrame(tick); })(0), 950); map.once('dragstart', () => { if (box.is('around')) box.go('around'); }); },
    sure: (on) => { if (on) roofs(); else ctx.repaint(); return on ? 'Green roofs have a recorded height. The others are estimates.' : ''; }, bare: (on) => show((l) => l.type === 'fill-extrusion' && l.id !== 'van' || /^sha(dow|de)/.test(l.id), !on), names: (on) => show((l) => l.type === 'symbol', !on), steep: (on) => ctx.hills(on ? 2 : 1),
    scale: (on) => { if (bar) map.removeControl(bar); bar = on ? new ctx.maplibre.ScaleControl({ maxWidth: 140 }) : null; if (bar) map.addControl(bar, 'bottom-right'); }, light: (on) => { map.setPixelRatio(on ? 0.8 : Math.min(2, devicePixelRatio)); show((l) => /^sha(dow|de)/.test(l.id), !on); }, clean: (on) => { document.body.classList.toggle('t-clean', on); },
    ruler: measure('ruler', 'plot', false), plot: measure('plot', 'ruler', true), walk: (on) => { map.getSource('ring').setData(on ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(door(), 400)] } } : empty); if (on) move({ center: at(door()), zoom: 15.4, pitch: 30 }); },
  };
  // These belong to the moment, not to the next visit.
  for (const id of ['around', 'ruler', 'plot', 'walk', 'clean', 'bare', 'names']) mine.set('earth:' + id, null);
  // On a slow connection the map is still arriving when somebody presses. Wait for it instead of saying that nothing is there.
  const arrived = async () => { for (let i = 0; i < 40 && (!ctx.homes() || !map.areTilesLoaded()); i++) await new Promise((r) => setTimeout(r, 200)); };
  for (const id of ['tallest', 'crowded', 'mapped_by', 'landmarks', 'nearest_street', 'directions', 'print']) if (run[id]) { const go = run[id]; run[id] = async () => { await arrived(); return go(); }; }
  const box = toolbox({ page: 'earth', list: LIST, run, flip, title: 'Map tools', top: ['directions', 'for_courier', 'landmarks', 'walk', 'link', 'me'], button: $('tools') });
  ctx.relit(() => { if (box.is('sure')) roofs(); });
}
