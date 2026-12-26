// The street's tools: weather, light, camera and replay. main.js hands over the running world.
import { table } from '../handy.js';
import { aloud, copy, el, full, keys, panel, rows, save, toast, toolbox } from '../tools.js';

export const LIST = table(`
# Light and weather
hour | Set the hour | A slider from midnight to midnight, with real sun and street lamps | H
as_now | The same light as India now | Uses the clock in Gurugram
day | Let a day go by | Morning to night and back in half a minute
rain | Rain | The day a courier is most often late | R
fog | Winter fog | North India in January: the house number is hard to see | F
# Camera
tour | Show me everything | Visits every stop by itself | T
follow | Walk with the courier | Stays behind the courier’s shoulder | C
eyes | Through the customer’s eyes | What the customer sees from the balcony | E
above | Plan view | The whole street from straight above | P
# The story
pause | Pause | Holds the street still while you talk | Space
slow | Slow motion | A quarter of the speed, to explain a step | S
replay_fail | Replay the failed visit | Knock, wait, look around, leave
replay_good | Replay a good delivery | Knock, door word, parcel, goodbye
replay_back | Replay a return | What happens when the customer says no
# On screen
names | Hide the labels | A clean street, for a picture or a film
clean | Only the street | Hides every panel
picture | Save a picture | What you see now, with the map credit
aloud | Read this stop aloud | Speaks the text on the card
big | Larger text | Easier to read from the back of a room | B
light | Save battery | Fewer pixels, for older laptops and phones
smooth | How smoothly does it run? | Pictures a second, and what is being drawn
link | Copy a link to this stop | Opens the street at the same place
full | Full screen | Hides the browser’s own bars
keys | Keyboard shortcuts | All keys on one page | ?
`);

export function start({ THREE, world, STOPS, ORDER, go, still, stop }) {
  const { mod, play, sky, scene, renderer, home } = world, $ = (id) => document.getElementById(id), V = (...a) => new THREE.Vector3(...a), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // ---- rain: thin lines that fall around the camera and start again at the top
  const N = 4200, box3 = [30, 15, 30], at = new Float32Array(N * 6), drops = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)), new THREE.LineBasicMaterial({ color: 0xc9d8e6, transparent: true, opacity: 0.5 })); drops.frustumCulled = false; drops.visible = false; scene.add(drops);
  const seeds = Array.from({ length: N }, () => [Math.random(), Math.random(), Math.random(), 0.8 + Math.random() * 0.4]); let fallen = 0;
  mod.each = (dt, camera) => {
    if (!drops.visible) return; fallen += dt; const c = camera.position, wrap = (v, size, mid) => mid - size / 2 + ((((v - mid + size / 2) % size) + size) % size);
    seeds.forEach(([x, y, z, k], i) => { const X = wrap(x * box3[0], box3[0], c.x), Y = wrap(y * box3[1] - fallen * 17 * k, box3[1], c.y), Z = wrap(z * box3[2], box3[2], c.z); at.set([X, Y, Z, X + 0.05, Y + 0.62, Z], i * 6); }); drops.geometry.attributes.position.needsUpdate = true;
  };
  // ---- places to look from. Only one at a time.
  const eyes = {
    follow: () => { const c = play.courier.group, t = play.truck.group.position, p = c.position, a = c.rotation.y; if (!c.visible) return { from: V(t.x - 8.2, 3.1, 0.7), to: V(t.x + 5, 1.3, -3.2) }; return { from: V(p.x - Math.sin(a) * 3.4 + Math.cos(a) * 0.9, p.y + 2.35, p.z - Math.cos(a) * 3.4 - Math.sin(a) * 0.9), to: V(p.x + Math.sin(a) * 2.5, p.y + 1.25, p.z + Math.cos(a) * 2.5) }; },
    eyes: () => ({ from: V(home + 4.1, 5.3, -6.2), to: V(home - 4.5, 1.4, -1.5) }), above: () => ({ from: V(18, 120, 3), to: V(18, 0, -4) }),
  };
  const seen = (id) => async (on) => { for (const other of Object.keys(eyes)) if (on && other !== id && box.is(other)) await box.go(other); mod.eye = on ? eyes[id] : null; if (id === 'follow' && on) play.round(); return on ? 'Choose it again to go back.' : 'Back to the usual view.'; };
  const act = (name, id) => async () => { for (const x of Object.keys(eyes)) if (box.is(x)) await box.go(x); go(id); await wait(still ? 0 : 900); play[name](); };
  let days = 0, tours = 0; const wet = [], sky2 = () => { const rain = drops.visible, fog = mod.fog && !rain; sky.cloud = rain ? 1 : fog ? 0.75 : 0; sky.set(sky.hour); if (rain && !wet.length) scene.traverse((o) => { const m = o.material; if (m?.map && m.roughness > 0.6 && o.receiveShadow && !wet.some((w) => w.m === m)) wet.push({ m, r: m.roughness, c: m.color.clone() }); }); for (const w of wet) { w.m.roughness = rain ? w.r * 0.62 : w.r; w.m.color.copy(w.c).multiplyScalar(rain ? 0.72 : 1); } };
  const run = {
    hour: () => { const r = el('input', 'wide'), t = el('div', 'huge'), set = () => { const h = +r.value; t.textContent = `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`; world.hourTo(h, 0); }; Object.assign(r, { type: 'range', min: 0, max: 24, step: 0.25 }); r.value = sky.hour; r.setAttribute('aria-label', 'Hour of the day'); r.oninput = set; panel('Set the hour', t, r).classList.add('see-through'); set(); },
    as_now: () => { const d = new Date(Date.now() + 5.5 * 3600e3), h = d.getUTCHours() + d.getUTCMinutes() / 60; world.hourTo(h, 2); return `It is ${d.toISOString().slice(11, 16)} in Gurugram.`; },
    replay_fail: act('fail', 'door'), replay_good: act('deliver', 'door'), replay_back: act('goBack', 'door'),
    picture: async () => { world.step(0.04); const a = renderer.domElement, c = el('canvas'); c.width = a.width; c.height = a.height; const g = c.getContext('2d'); g.drawImage(a, 0, 0); const k = a.width / innerWidth; g.font = `${12 * k}px sans-serif`; const t = 'Map data © OpenStreetMap contributors', w = g.measureText(t).width; g.fillStyle = '#ffffffd9'; g.fillRect(c.width - w - 16 * k, c.height - 22 * k, w + 16 * k, 22 * k); g.fillStyle = '#22332b'; g.fillText(t, c.width - w - 8 * k, c.height - 7 * k); return save('street.png', await new Promise((ok) => c.toBlob(ok, 'image/png'))); },
    aloud: () => aloud([$('title').textContent, $('text').textContent]), link: () => copy(`${location.origin}/#${stop()}`, 'Link copied.'), full, keys: () => keys([...LIST, { key: '← →', name: 'Previous or next stop' }]),
    smooth: async () => { let n = 0; const from = performance.now(); await new Promise((ok) => { (function tick() { n++; if (performance.now() - from > 1000) ok(); else requestAnimationFrame(tick); })(); }); const i = renderer.info.render; panel('How smoothly it runs', rows([['Pictures a second', Math.round((n * 1000) / (performance.now() - from))], ['Triangles drawn', i.triangles.toLocaleString('en-IN')], ['Sharpness', `${Math.round(renderer.getPixelRatio() * 100)}% of the window`]])); },
  };
  const flip = {
    day: (on) => { const mine = ++days; if (!on) return; let last = 0; (function tick(now) { if (mine !== days) return; if (last && now) world.hourTo((sky.hour + ((now - last) / 1000) * 0.8) % 24, 0); last = now; requestAnimationFrame(tick); })(0); },
    rain: (on) => { drops.visible = on; mod.fog = on ? [18, 150] : box.is('fog') ? [2, 62] : null; sky2(); }, fog: (on) => { mod.fog = on ? [2, 62] : box.is('rain') ? [18, 150] : null; sky2(); },
    tour: (on) => { const mine = ++tours; if (on) (async () => { for (const id of ORDER) { if (mine !== tours) return; go(id); await wait(9000); } if (mine === tours) box.go('tour'); })(); }, ...Object.fromEntries(Object.keys(eyes).map((id) => [id, seen(id)])),
    pause: (on) => { mod.speed = on ? 0 : box.is('slow') ? 0.25 : 1; }, slow: (on) => { mod.speed = box.is('pause') ? 0 : on ? 0.25 : 1; },
    names: (on) => { $('pins').hidden = on; }, clean: (on) => { document.body.classList.toggle('t-clean', on); if (on) toast('Press Ctrl + K to bring the tools back.'); return on ? 'Press Ctrl + K to bring the tools back.' : ''; }, big: (on) => { document.body.classList.toggle('t-big', on); }, light: (on) => { renderer.setPixelRatio(on ? 0.75 : Math.min(devicePixelRatio, 2)); dispatchEvent(new Event('resize')); },
  };
  // Only comfort settings come back on the next visit; the story always starts fresh.
  for (const id of Object.keys(flip)) if (!['big', 'light'].includes(id)) { try { localStorage.removeItem('ndr:street:' + id); } catch { /* private window */ } }
  const list = LIST.map((x) => ({ ...x, key: x.key === 'Space' ? ' ' : x.key })), box = toolbox({ page: 'street', list, run, flip, title: 'Street tools', top: ['tour', 'replay_fail', 'replay_good', 'eyes', 'big', 'light'], button: $('tools') });
  Object.assign(box, { rain: () => drops.visible, mod, sky });
}
