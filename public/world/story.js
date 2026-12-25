// The delivery itself: the van, the courier and the customer, and what each of them does next.
import * as THREE from '/vendor/three.module.js';
import { auto, car, ghost, parcel, person, van } from './actors.js';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), smooth = (t) => t * t * (3 - 2 * t);
const ROAD_START = -44, WALK = 1.5;

export function story(scene, mats, street, still) {
  const truck = van(mats), courier = person({ shirt: 0x0b7a4b, trouser: 0x29313c, skin: 0x8d5c3f, cap: 0x0b7a4b, bag: 0x1c2321 }), box = parcel(), { home, belt } = street;
  const customer = person({ shirt: 0xc2415a, skin: 0xa0694a, saree: 0xf0b93a }), handset = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.01), new THREE.MeshStandardMaterial({ color: 0x101312, emissive: 0xbfe8d0, emissiveIntensity: 0.9 }));
  scene.add(truck.group, courier.group, customer.group); customer.arms[1].el.add(handset); handset.position.set(0, -0.32, 0.06); handset.rotation.x = -0.9;
  const porch = new THREE.PointLight(0xffc27a, 0, 11, 1.6); porch.position.set(home.doorstep.x, 2.5, home.doorstep.z + 0.25); scene.add(porch);
  const traffic = [auto(mats), car(mats, 'suv', 0xb9bdc0), auto(mats), car(mats, 'car', 0x8b1c1c), van(mats)].map((v, i) => { v.group.rotation.y = Math.PI; v.group.position.set(-70 + i * 48, 0, 1.2); v.speed = 7; scene.add(v.group); return v; });
  const crowd = [[0xe8e2d4, 0x55606e], [0x4f7f6a, 0x2d3440], [0xc98a2f, 0x3c3a36], [0x7a4a86, 0x7a4a86, 0xe9b949]].map(([shirt, trouser, saree], i) => { const p = person({ shirt, trouser, saree, skin: [0x8d5c3f, 0xa87350, 0x7c4f35, 0x9a6847][i] }); p.dir = i % 2 ? 1 : -1; p.group.position.set(-30 + i * 27, 0.14, i < 2 ? 5.2 : -4.75 - (i % 2) * 0.3); p.group.rotation.y = (p.dir * Math.PI) / 2; p.phase = i; scene.add(p.group); return p; });

  // The visit as the courier recorded it: the same courier at the same door, drawn as a claim and not as a fact.
  const claim = person({ shirt: 0x0b7a4b, trouser: 0x29313c, skin: 0x8d5c3f, cap: 0x0b7a4b, bag: 0x1c2321 }), claimed = ghost(claim.group); claim.group.visible = false; scene.add(claim.group); claim.carry();
  let telling = 0;

  // Only one act plays at a time. Starting another one cancels whatever is still moving.
  let act = 0; const moves = new Set();
  const STOPPED = Symbol('stopped');
  const tween = (seconds, fn, mine) => new Promise((done, stop) => { if (mine !== act) return stop(STOPPED); if (still || seconds <= 0) { fn(1); return done(); } moves.add({ t: 0, seconds, fn, mine, done, stop }); });
  const play = (scenes) => { const mine = ++act; telling = 0; return scenes(mine).catch((e) => { if (e !== STOPPED) throw e; }); };

  const spin = (v, metres) => { for (const w of v.wheels) w.rotation.z -= metres / v.radius; };
  const parkAt = (x, z = -2.5) => { truck.group.position.set(x, 0, z); truck.group.rotation.y = 0; };
  const drive = (to, seconds, mine) => { const from = truck.group.position.x; return tween(seconds, (t) => { const x = from + (to - from) * ease(t); spin(truck, x - truck.group.position.x); truck.group.position.x = x; }, mine); };
  const face = (who, to) => { who.group.rotation.y = Math.atan2(to.x - who.group.position.x, to.z - who.group.position.z); };
  async function walk(who, points, mine) {
    for (const p of points) {
      const from = who.group.position.clone(), metres = from.distanceTo(p); face(who, p);
      await tween(metres / WALK, (t) => { who.group.position.lerpVectors(from, p, t); who.stride(t * metres * 4.4, t < 1 ? 1 : 0); }, mine);
    }
    who.stride(0, 0);
  }
  const hold = (who) => { who.hold.add(box); box.position.set(0, 0, 0); box.rotation.set(0, 0, 0); who.carry(); };
  const door = (open) => { home.door.rotation.y = open * 1.75; };
  const step = home.doorstep, path = [new THREE.Vector3(step.x - 0.4, 0.14, -4.9), step];
  const kerb = new THREE.Vector3(step.x - 1.2, 0, -3.95);
  const atDoor = () => { parkAt(home.van.x); courier.group.visible = true; courier.group.position.copy(step); courier.group.rotation.y = Math.PI; courier.stride(0, 0); hold(courier); };
  const onBalcony = () => { door(0); customer.group.visible = true; customer.group.position.copy(home.balcony); customer.group.rotation.y = 0.35; customer.stride(0, 0); customer.phone(); handset.visible = true; };

  async function knock(mine) { courier.pose(1.9, 0.7, 1); await tween(1.1, (t) => { courier.arms[1].el.rotation.x = -0.7 - Math.abs(Math.sin(t * 9.4)) * 0.45; }, mine); }
  const api = {
    truck, courier, customer, box,
    /** The usual run: hub to doorstep, again and again. */
    round: () => play(async (mine) => { onBalcony(); for (;;) { courier.group.visible = false; parkAt(ROAD_START); await tween(0.8, () => {}, mine); await drive(home.van.x, 17, mine); courier.group.visible = true; courier.group.position.copy(kerb); hold(courier); await walk(courier, path, mine); await knock(mine); if (still) return; await tween(4, () => {}, mine); } }),
    /** Nobody opens. The courier knocks, waits, and looks around. */
    fail: () => play(async (mine) => { onBalcony(); atDoor(); if (still) return; for (;;) { await knock(mine); await tween(2.6, (t) => { courier.head.rotation.y = Math.sin(t * 6.28) * 0.7; }, mine); } }),
    /** The parcel goes back to the van while the agent messages the customer. */
    wait: () => play(async (mine) => { onBalcony(); atDoor(); await walk(courier, [path[0], kerb], mine); courier.group.visible = false; await tween(0.8, () => {}, mine); await drive(100, 9, mine); }),
    chat: () => play(async () => { onBalcony(); courier.group.visible = false; parkAt(100); }),
    /** Second attempt, at the hour the customer chose. */
    deliver: () => play(async (mine) => {
      courier.group.visible = false; parkAt(home.van.x - 34); customer.group.visible = false; handset.visible = false; hold(courier);
      await drive(home.van.x, 5.2, mine); courier.group.visible = true; courier.group.position.copy(kerb); await walk(courier, path, mine); await knock(mine);
      customer.group.position.set(step.x, 0.27, step.z - 1.35); customer.group.rotation.y = 0; customer.head.rotation.x = 0; customer.pose(0.1, 0.2); customer.group.visible = true;
      await tween(0.9, (t) => door(smooth(t)), mine); await walk(customer, [new THREE.Vector3(step.x, 0.27, step.z - 0.78)], mine);
      courier.carry(); customer.carry(); const a = new THREE.Vector3(), z = new THREE.Vector3(); courier.hold.getWorldPosition(a); customer.hold.getWorldPosition(z); scene.add(box); box.rotation.set(0, 0, 0);
      await tween(1.1, (t) => { box.position.lerpVectors(a, z, smooth(t)); }, mine); hold(customer); courier.pose(0.05, 0.15);
      await tween(0.8, (t) => { courier.head.rotation.x = Math.sin(t * 3.14) * 0.35; }, mine); courier.pose(2.5, 0.4, 1); await tween(1.3, (t) => { courier.arms[1].sh.rotation.z = 0.1 + Math.sin(t * 12) * 0.2; }, mine); courier.pose(0.05, 0.15);
      await walk(courier, [path[0], kerb], mine);
    }),
    /** One failed visit, two accounts: the record says the courier knocked; the customer saw the van drive past. */
    twoStories: () => play(async (mine) => {
      onBalcony(); telling = 1; courier.group.visible = false; claim.group.position.copy(step); claim.group.rotation.y = Math.PI;
      if (still) { parkAt(home.van.x + 9); return; }
      for (;;) { parkAt(home.van.x - 30); await tween(0.6, () => {}, mine); await drive(home.van.x + 46, 8.5, mine); await tween(2.2, () => {}, mine); }
    }),
    /** The customer said no, so the parcel travels back to the brand. */
    goBack: () => play(async (mine) => { onBalcony(); atDoor(); await walk(courier, [path[0], kerb], mine); courier.group.visible = false; await drive(110, 9, mine); }),
    update(dt, clock, night) {
      for (const m of [...moves]) { if (m.mine !== act) { moves.delete(m); m.stop(STOPPED); continue; } m.t = Math.min(1, m.t + dt / m.seconds); m.fn(m.t); if (m.t === 1) { moves.delete(m); m.done(); } }
      const seen = claimed.opacity + (telling * (still ? 0.68 : 0.66 + Math.sin(clock * 2.1) * 0.12) - claimed.opacity) * Math.min(1, dt * 3); claimed.set(seen); claim.group.visible = seen > 0.01;
      if (telling && !still) { claim.arms[1].sh.rotation.x = -1.9; claim.arms[1].el.rotation.x = -0.7 - Math.abs(Math.sin(clock * 5)) * 0.4; }
      porch.intensity = night * 7; truck.night(night); for (const v of traffic) { v.night(night); if (still) continue; v.group.position.x -= v.speed * dt; spin(v, v.speed * dt); if (v.group.position.x < -120) v.group.position.x += 240; }
      if (still) return;
      for (const p of crowd) { p.group.position.x += p.dir * 1.1 * dt; p.phase += 1.1 * dt * 4.4; p.stride(p.phase); if (Math.abs(p.group.position.x) > 95) { p.dir *= -1; p.group.rotation.y = (p.dir * Math.PI) / 2; } }
      for (const p of belt.belt) { p.position.x += dt * 0.75; if (p.position.x > belt.end) p.position.x = belt.start; }
      belt.staff.forEach((p, i) => p.pose(0.7 + Math.sin(clock * 1.6 + i * 2) * 0.35, 0.9)); street.office.staff.forEach((p, i) => { p.arms[1].el.rotation.x = -0.75 + Math.sin(clock * 9 + i) * 0.04; p.head.rotation.y = Math.sin(clock * 0.5 + i * 2) * 0.35; });
      if (customer.group.position.y > 2) customer.head.rotation.z = Math.sin(clock * 0.8) * 0.05;
    },
  };
  return api;
}
