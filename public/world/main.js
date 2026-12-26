// Camera, page controls, and the link between the live conversation and the street.
import * as THREE from '/vendor/three.module.js';
import { loadArt } from './art.js';
import { materials } from './kit.js';
import { breathe } from './city.js';
import { buildStreet, PLACES } from './street.js';
import { daylight } from './daylight.js';
import { story } from './story.js';
import { answers } from './witness.js';

const $ = (id) => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)').matches, small = () => innerWidth < 820;
const { hub, desk, home } = PLACES, HOURS = { morning: 9, afternoon: 14, evening: 18.2 };

// Every stop: where the camera stands, what it looks at, the hour, and what is happening there.
const STOPS = {
  area: { cam: [265, 205, 285], look: [25, 0, -40], phone: { cam: [330, 330, 400], look: [40, 0, -60] }, hour: 15.6, act: 'round', reach: 230, haze: [700, 2100], free: true, title: 'Failed deliveries, saved in one chat', text: 'When a cash-on-delivery parcel fails, this agent messages the customer in their language, fixes the problem and books the next visit. The street is Sector 17C Road, Gurugram, from OpenStreetMap; floors are estimated and the delivery is staged.' },
  town: { cam: [84, 21, 9.5], look: [6, 1, -3.5], hour: 16.2, act: 'round', reach: 70, free: true, title: 'One street, one failed delivery', text: 'Every parcel here is cash on delivery. When nobody answers the door, it usually goes back to the seller. Follow one that doesn’t.' },
  hub: { cam: [hub + 11.5, 3.2, -9.1], look: [hub - 3.5, 1.2, -13.6], hour: 10, act: 'round', reach: 34, title: 'The hub', text: 'Parcels are sorted and loaded here. A failed one comes back to these racks and waits, and each extra day makes a return more likely.' },
  ride: { ride: true, cam: [0, 0, 0], look: [0, 0, 0], hour: 15.5, act: 'round', reach: 34, title: 'Ride along', text: 'The van heads for the customer’s door. The courier has a few minutes at each door before the next drop.' },
  // Not on the route bar: the second attempt, once it is booked.
  visit: { cam: [home + 4.4, 2.3, -1.0], look: [home - 0.5, 1.2, -6.8], reach: 26 },
  door: { cam: [home + 3.6, 2.2, -1.9], look: [home - 0.3, 1.25, -7.4], hour: 16.8, act: 'fail', reach: 26, title: 'Nobody answers', text: 'The courier records a failed attempt with a reason code. That record in the transport system (TMS) is what wakes the agent.' },
  customer: { cam: [home + 7.4, 5.5, -2.1], look: [home + 4.1, 4.1, -7.3], hour: 17.3, act: 'chat', reach: 22, title: 'The customer gets a message', text: 'The agent writes in the customer’s own language, works out what went wrong, reads the plan back and waits for a clear yes.' },
  two: { cam: [home + 9.6, 4.3, 3.7], look: [home - 0.4, 2.0, -6.4], phone: { cam: [home + 8.5, 5.4, 3.9], look: [home + 1.6, 2.6, -7] }, hour: 17.0, act: 'twoStories', reach: 30, title: 'One visit, two stories', text: 'The record says the courier knocked. The customer says the van drove past. Today only the record counts, so the agent asks the customer too.' },
  pattern: { cam: [118, 46, 44], look: [38, 6, -4], hour: 15.4, act: 'chat', reach: 90, haze: [160, 900], wide: true, title: 'When a whole stretch agrees', text: 'One customer can be mistaken. When neighbours keep saying nobody came (rings), the desk is told to check GPS and call logs there. These answers are made up: nobody here was asked.' },
  desk: { cam: [desk + 5.6, 2.35, -8.3], look: [desk - 1.4, 1.05, -13.6], hour: 12, act: 'round', reach: 26, title: 'The NDR desk', text: 'Anything the agent shouldn’t decide comes here. A person can read the whole chat, take over, and book the slot themselves.' },
};
const NAMES = { area: 'Map', town: 'Street', hub: 'Hub', ride: 'Ride', door: 'Doorstep', customer: 'Customer', two: 'Two stories', pattern: 'Pattern', desk: 'NDR desk' };
const ORDER = Object.keys(STOPS).filter((id) => id !== 'visit');
const REASONS = { CUSTOMER_NOT_REACHABLE: 'Nobody answered the door or the phone.', ADDRESS_ISSUE: 'The courier couldn’t find the address.', COD_NOT_READY: 'The customer didn’t have the cash ready.', CUSTOMER_REFUSED: 'The parcel was refused at the door.', FUTURE_DELIVERY_REQUESTED: 'The customer asked for another day.' };

let current = 'area', live = null, world = null;
const say = (title, text) => { $('title').textContent = title; $('text').textContent = text; };

// ---------------------------------------------------------------- the 3D world
/** No graphics card, or one the browser may not use: then the processor draws every picture, and only a plain, smaller one is quick enough. */
function drawnByProcessor() {
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info'), name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext(); return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}
async function createWorld(place) {
  const weak = drawnByProcessor(), renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: !weak, powerPreference: 'high-performance' });
  let ratio = weak ? 0.5 : Math.min(devicePixelRatio, small() ? 1.6 : 2), rarely = 5; renderer.setPixelRatio(ratio);
  // The sharpest picture worth drawing: finer than the screen, so thin edges do not crawl. It is reached in steps, and only while every frame is on time.
  let best = weak ? 0.5 : small() ? Math.min(2, devicePixelRatio) : Math.min(2, devicePixelRatio * 1.6), before = 0, calm = 0;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.86; renderer.shadowMap.enabled = !weak; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 0.1, 3600), mats = materials(), street = await buildStreet(scene, mats, place); await breathe();
  const sky = daylight(scene, renderer, mats, small() ? 1024 : 2048); await breathe(); const play = story(scene, mats, street, still), said = answers(scene, still, street.rows);

  // tools.js may slow the story down, look from somewhere else, thicken the air, or draw something of its own.
  const mod = { speed: 1, eye: null, fog: null, each: null };
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), turn = { yaw: 0, pitch: 0, zoom: 1 }, V = new THREE.Vector3(), S = new THREE.Spherical();
  let ceiling = 0, drawn = 0, flight = null, hourMove = null, stop = STOPS.area; const CLEAR = [110, 1000], haze = [...STOPS.area.haze];
  const ridePos = () => new THREE.Vector3(play.truck.group.position.x - 8.2, 3.1, 0.7), rideLook = () => new THREE.Vector3(play.truck.group.position.x + 5, 1.3, -3.2);
  const goalPos = () => (stop.ride ? ridePos() : V.fromArray((small() && stop.phone || stop).cam).clone()), goalLook = () => (stop.ride ? rideLook() : V.fromArray((small() && stop.phone || stop).look).clone());
  const move = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function hourTo(hour, seconds) { if (still || !seconds) { hourMove = null; sky.set(hour); } else hourMove = { from: sky.hour, to: hour, t: 0, seconds }; }
  function goTo(next, seconds) {
    const far = pos.distanceTo(V.fromArray(next.ride ? [play.truck.group.position.x, 3, 0] : next.cam)); stop = next; said.show(!!next.wide); turn.yaw = turn.pitch = 0; turn.zoom = 1;
    const time = seconds ?? Math.min(4.2, 1.5 + far * 0.028);
    flight = still || !time ? null : { t: 0, time, pos: pos.clone(), look: look.clone(), lift: Math.min(14, Math.max(0, far - 14) * 0.13), haze: [...haze] };
    if (!flight) { haze.splice(0, 2, ...(next.haze ?? CLEAR)); pos.copy(goalPos()); look.copy(goalLook()); }
    if (next.hour) hourTo(next.hour, time);
  }

  // Drag to look around, wheel or pinch to move closer.
  const view = $('view'), fingers = new Map(); let spread = 0;
  view.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, e); view.setPointerCapture(e.pointerId); spread = 0; });
  view.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId); if (!was) return;
    if (fingers.size === 1) { turn.yaw = clamp(turn.yaw - (e.clientX - was.clientX) * 0.0035, stop.free ? 2.4 : 0.6); turn.pitch = clamp(turn.pitch - (e.clientY - was.clientY) * 0.0025, 0.32); }
    fingers.set(e.pointerId, e);
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (spread) zoom(spread / d); spread = d; }
  });
  for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, (e) => { fingers.delete(e.pointerId); spread = 0; });
  view.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0008)); }, { passive: false });
  const clamp = (v, m) => Math.max(-m, Math.min(m, v)), zoom = (k) => { turn.zoom = Math.max(stop.free ? 0.3 : 0.55, Math.min(1.35, turn.zoom * k)); };

  // Labels. In the town view they open each place; at the two stories they name each account.
  const tag = (cls, text) => { const b = document.createElement('span'); b.className = 'pin ' + cls; b.textContent = text; $('pins').append(b); return b; };
  const tags = [
    { b: tag('claim', 'Courier’s record: “Knocked, no answer”'), at: new THREE.Vector3(home, 2.75, -6.6), when: 'two' },
    { b: tag('said', 'Customer: “I was home. Nobody came.”'), at: new THREE.Vector3(home + 4.3, 5.6, -7.0), when: 'two' },
  ];
  for (const [cls, text, ...at] of [['claim', 'Ring: “nobody came”', 73, 24.5, -11], ['check', 'Check GPS and call logs here', 40, 1, -3]]) tags.push({ b: tag(cls, text), at: new THREE.Vector3(...at), when: 'pattern' });
  const spoken = { b: tag('said', ''), at: new THREE.Vector3(home - 0.4, 2.5, -6.4), when: 'visit', shown: () => !!spoken.b.textContent && play.courier.group.visible && play.courier.group.position.distanceTo(spoken.at) < 2.9 }; tags.push(spoken);
  const pins = [['hub', hub, 17, -7], ['door', home, 14.4, -7.5], ['desk', desk, 11.4, -7.5]].map(([id, ...at]) => { const b = document.createElement('button'); b.className = 'pin'; b.type = 'button'; b.textContent = { hub: 'Hub', door: 'The customer', desk: 'NDR desk' }[id]; b.onclick = () => go(id); $('pins').append(b); return { b, at: new THREE.Vector3(...at), when: 'town' }; }).concat(tags);
  { const b = document.createElement('button'); b.className = 'pin here'; b.type = 'button'; b.textContent = 'The delivery is here'; b.onclick = () => go('town'); $('pins').append(b); pins.push({ b, at: new THREE.Vector3(home, 16, -10), when: 'area' }); }
  for (const [name, x, z] of place.names) pins.push({ b: tag('place', name), at: new THREE.Vector3(x, 14, z), when: 'area' });

  function size() {
    const w = innerWidth, h = innerHeight, panel = $('panel').getBoundingClientRect(); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 58 : 42;
    // Shift the picture so its subject sits in the part of the window the panels leave free.
    const dx = small() ? 0 : panel.width / 2 + 10, dy = small() ? (h - panel.top - (ceiling = $('caption').parentElement.getBoundingClientRect().bottom)) / 2 : (ceiling = 0); camera.zoom = small() ? Math.max(0.5, Math.min(1, (panel.top - ceiling) / (h * 0.3))) : 1; camera.setViewOffset(w, h, dx, dy, w, h); camera.updateProjectionMatrix();
  }
  size(); addEventListener('resize', size); const watch = new ResizeObserver(size); watch.observe($('panel')); watch.observe($('caption'));

  const keep = (x, margin) => Math.max(margin, Math.min(innerWidth - margin, x));
  let last = performance.now(), clock = 0, slow = 0, frames = 0;
  function frame(now) {
    const raw = (now - last) / 1000, dt = Math.max(0, Math.min(raw, 0.25)); last = now; clock += dt; step(dt); renderer.render(scene, camera);
    // If the machine struggles, trade sharpness for smoothness instead of stuttering.
    // The slowest machines are the ones that need it most, so a very long frame counts too; `run` starts afresh after the page was hidden.
    if (++frames <= (raw > 0.1 ? 3 : 20)) return; slow = slow * 0.95 + Math.min(raw, 0.5) * 0.05;
    if (before && slow > 0.0195) { best = ratio = before; before = calm = 0; renderer.setPixelRatio(ratio); size(); slow = 0.0167; frames = 0; return; }
    calm = slow < 0.0178 && !flight ? calm + 1 : 0;
    if (calm > 90 && ratio < best) { before = ratio; ratio = Math.min(best, ratio * 1.2); renderer.setPixelRatio(ratio); size(); calm = 0; slow = Math.min(slow, 0.0167); frames = 0; return; }
    if (slow > 0.026 && ratio > 0.5) { best = ratio * 0.85; before = 0; ratio = Math.max(0.5, ratio * 0.85); if (ratio < 0.8) rarely = 12; renderer.setPixelRatio(ratio); size(); slow = 0.02; frames = 0; }
  }
  function step(dt) {
    play.update(dt * mod.speed, clock, sky.night); said.update(dt, clock); if (!still) sky.clock.value = clock;
    if (hourMove) { hourMove.t = Math.min(1, hourMove.t + dt / hourMove.seconds); sky.set(hourMove.from + (hourMove.to - hourMove.from) * move(hourMove.t)); if (hourMove.t === 1) hourMove = null; }
    const gp = goalPos(), gl = goalLook();
    if (flight) { flight.t = Math.min(1, flight.t + dt / flight.time); const k = move(flight.t), clear = stop.haze ?? CLEAR; haze[0] = flight.haze[0] + (clear[0] - flight.haze[0]) * k; haze[1] = flight.haze[1] + (clear[1] - flight.haze[1]) * k; pos.lerpVectors(flight.pos, gp, k); pos.y += Math.sin(k * Math.PI) * flight.lift; look.lerpVectors(flight.look, gl, k); if (flight.t === 1) flight = null; } else { pos.copy(gp); look.copy(gl); }
    S.setFromVector3(V.copy(pos).sub(look)); S.theta += turn.yaw + (still || stop.ride ? 0 : Math.sin(clock * 0.12) * (stop.free ? 0.05 : 0.03)); S.phi = Math.max(0.3, Math.min(1.56, S.phi + turn.pitch)); S.radius *= turn.zoom;
    camera.position.setFromSpherical(S).add(look); camera.position.y = Math.max(0.6, camera.position.y); camera.lookAt(look); if (mod.eye) { const e = mod.eye(play, clock); camera.position.copy(e.from); camera.lookAt(e.to); }
    sky.follow(mod.eye ? mod.eye(play, clock).to : look, stop.reach); sky.haze(...(mod.fog ?? haze), camera.position); mod.each?.(dt * mod.speed, camera);
    // From high up the depth buffer needs a nearer limit further away, or distant roads flicker.
    const near = Math.max(0.1, Math.min(6, camera.position.y * 0.02)); if (Math.abs(near - camera.near) > 0.02) { camera.near = near; camera.updateProjectionMatrix(); }
    // From high up nobody can see a shadow lag by a few frames, and skipping them saves a third of the work.
    renderer.shadowMap.needsUpdate = ++drawn % (stop.free && !flight ? rarely : rarely > 5 ? 3 : 1) === 0;
    for (const { b, at, when, shown } of pins) { V.copy(at).project(camera); b.hidden = stop !== STOPS[when] || (shown && !shown()) || !!flight || Math.abs(V.x) > 0.95 || Math.abs(V.y) > 0.9 || ((1 - V.y) / 2) * innerHeight < ceiling + (when === 'two' ? 34 : 60); if (!b.hidden) b.style.transform = `translate(-50%,-100%) translate(${keep(((V.x + 1) / 2) * innerWidth, b.offsetWidth / 2 + 8)}px,${((1 - V.y) / 2) * innerHeight}px)`; }
  }
  const run = () => { last = performance.now(); renderer.setAnimationLoop(document.hidden ? null : frame); };
  document.addEventListener('visibilitychange', run);
  goTo(STOPS.area, 0); sky.set(STOPS.area.hour); play.round(); step(0);
  // The graphics driver prepares every material beside the page, and the pictures go over one at a time. Doing both in the first frame would freeze the page.
  await Promise.race([renderer.compileAsync(scene, camera), new Promise((ok) => setTimeout(ok, 8000))]);
  const pictures = new Set(); scene.traverse((o) => { for (const m of [o.material].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture && v.image) pictures.add(v); });
  for (const t of pictures) { renderer.initTexture(t); await breathe(); }
  run();
  return { goTo, hourTo, play, renderer, mod, sky, scene, camera, home, speed: () => slow, courierSays(word) { spoken.b.textContent = word ? `Courier: “${word}”` : ''; }, step(seconds) { for (let t = 0; t < seconds; t += 0.04) { clock += 0.04; step(0.04); } renderer.render(scene, camera); } };
}

// ---------------------------------------------------------------- moving between stops
const mark = (id) => { for (const b of $('route').children) b.setAttribute('aria-current', String(b.dataset.stop === id)); const b = $('route').querySelector('[aria-current=true]'); $('route').scrollTo({ left: b.offsetLeft - ($('route').clientWidth - b.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' }); };
function go(id, { act = STOPS[id].act } = {}) {
  current = id; const s = STOPS[id]; say(s.title, s.text);
  mark(id);
  if (!world) return;
  const same = act === world.act && ['area', 'town', 'hub', 'ride', 'desk'].includes(id); world.act = act; if (!same) world.play[act]();
  world.goTo(s);
}
for (const id of ORDER) { const b = document.createElement('button'); b.type = 'button'; b.dataset.stop = id; b.textContent = NAMES[id]; b.onclick = () => go(id); $('route').append(b); }
addEventListener('keydown', (e) => { if (e.target.closest('input,select,textarea,iframe') || !['ArrowRight', 'ArrowLeft'].includes(e.key)) return; go(ORDER[(ORDER.indexOf(current) + (e.key === 'ArrowRight' ? 1 : ORDER.length - 1)) % ORDER.length]); });

// ---------------------------------------------------------------- a live delivery
const f = $('start'), err = $('err'), button = f.querySelector('button');
f.addEventListener('submit', async (e) => {
  e.preventDefault(); err.textContent = ''; button.disabled = true; button.textContent = 'Recording the failed attempt…';
  if (world) { go('door'); say('Attempt failed', REASONS[f.reason.value]); }
  try {
    const [r] = await Promise.all([fetch('/api/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reason: f.reason.value, language: f.language.value }) }), new Promise((ok) => setTimeout(ok, world && !still ? 3800 : 0))]);
    const d = await r.json(); if (!r.ok) throw new Error(d.error);
    if (!world) { location.href = d.url; return; }
    live = { key: '' }; $('chat').src = d.url; $('chat').hidden = false; f.hidden = true; $('again').hidden = false; $('panel').classList.add('chatting');  document.querySelector('.tour-offer')?.remove();
    go('customer', { act: 'wait' });
  } catch (x) { err.textContent = x.message || 'Could not reach the server.'; }
  button.disabled = false; button.textContent = 'Rescue a failed delivery';
});
$('again').onclick = () => { live = null; $('chat').src = 'about:blank'; $('chat').hidden = true; f.hidden = false; $('again').hidden = true; $('panel').classList.remove('chatting'); go('town'); };

const day = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
/** The chat page reports what the server says. The street only plays an outcome the TMS has accepted. */
addEventListener('message', (e) => {
  if (e.origin !== location.origin || e.source !== $('chat').contentWindow || !live || !e.data?.ndr) return;
  const s = e.data.ndr, key = JSON.stringify([s.outcome, s.booking, s.status, s.disputed]); if (key === live.key) return; const first = !live.key; live.key = key;
  // The customer has just contradicted the courier. Show it once, unless the rescue itself has news.
  if (s.disputed && !live.disputed) { live.disputed = true; if (!first) { go('two'); say('You contradicted the record', s.booking ? 'Your delivery is still booked. The desk now sees that the courier’s reason is in doubt.' : 'The agent has noted it for the desk, and is still fixing your delivery.'); return; } }
  if (s.booking && s.status === 'resolved') {
    world.play.deliver(); world.act = 'deliver'; mark(current = 'door');
    world.courierSays(s.doorWord); world.goTo(STOPS.visit); world.hourTo(HOURS[s.booking.slot], 3.4);
    say(`Booked for ${day(s.booking.date)}, ${s.booking.slot}`, s.doorWord ? 'The TMS has accepted it, with a door word in the courier’s note. The courier says it first, so you know who is asking before you pay.' : 'The TMS has accepted the new attempt. The street shows how that visit should go.');
  } else if (s.outcome === 'rto' && s.status === 'closed') { world.play.goBack(); world.act = 'goBack'; mark(current = 'door'); world.goTo(STOPS.door); say('Going back to the seller', 'The customer confirmed they don’t want it, so the TMS has a return instead of another wasted trip.'); }
  else if (s.status === 'opted_out') say('The customer opted out', 'The agent has stopped, and nobody can message this customer again about it.');
  else if (s.status === 'needs_human') { go('desk'); say('Handed to a person', 'This one needs judgement. It is now at the top of the NDR desk’s queue.'); }
  else if (s.status === 'human') { go('desk'); say('A person has taken over', 'The agent stays silent until the desk hands the chat back.'); }
  else if (!first && s.status === 'confirming') say('Reading it back', 'Nothing is written to the TMS until the customer says yes to this.');
  else if (s.status === 'awaiting_slot') say('Saved, slot still open', 'The change is in the TMS. The agent now needs a day and time.');
  else if (s.status === 'syncing') say('Saving to the TMS', 'The TMS hasn’t confirmed yet. The write is retried with the same key, so it can’t book twice.');
});

try { await document.fonts.load('700 40px "Anek Latin"').catch(() => {}); await Promise.all(['चाय', 'தமிழ்'].map((t, i) => document.fonts.load(`700 40px "Anek ${i ? 'Tamil' : 'Devanagari'}"`, t))).catch(() => {}); const [place] = await Promise.all([fetch('/world/place.json').then((r) => r.json()), loadArt()]); world = await createWorld(place); window.ndrWorld = world; document.body.classList.add('ready'); }
catch (e) { console.warn('3D view unavailable:', e.message); document.body.classList.add('flat'); }
go(Object.hasOwn(STOPS, location.hash.slice(1)) && location.hash !== '#visit' ? location.hash.slice(1) : 'area');
if (world) (await import('/world/tools.js')).start({ THREE, world, STOPS, ORDER, go, still, stop: () => current });
(await import('/tour.js')).street(go);
