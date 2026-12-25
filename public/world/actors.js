// Things that move: the delivery van, autorickshaws and people.
import * as THREE from '/vendor/three.module.js';
import { Batch, fuse, sign } from './kit.js';

const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
/** Models hung on one moving joint, as a single mesh. Each entry is a name, its tint, and where it goes. */
function hang(joint, ...list) { const b = new Batch({ solid }); for (const [name, tint, x = 0, y = 0, z = 0, o = {}] of list) b.model(name, x, y, z, { tint, as: 'solid', ...o }); return b.build(joint, { whole: true }); }

const wheel = (name) => hang(new THREE.Group(), [name]);
function lamps(parent, x, y, spread, color, size = 0.13) {
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.15, roughness: 0.3 });
  for (const z of [-spread, spread]) { const l = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 10), mat); l.scale.x = 0.4; l.position.set(x, y, z); parent.add(l); }
  return mat;
}

/** A small Indian delivery truck. It faces +x; its origin is on the road between the wheels. */
export function van(mats) {
  const g = new THREE.Group(); new Batch(mats).model('truck').build(g, { whole: true });
  for (const [z, ry] of [[0.888, 0], [-0.888, Math.PI]]) { const s = sign('DELLIVERY', 2.1, 0.6, { bg: '#0b7a4b', ink: '#f6f4ec', font: 800 }); s.position.set(-0.6, 1.72, z); s.rotation.y = ry; g.add(s); }
  const wheels = [[1.35, 0.7], [1.35, -0.7], [-1.15, 0.7], [-1.15, -0.7]].map(([x, z]) => { const w = wheel('wheel'); w.position.set(x, 0.33, z); g.add(w); return w; });
  const head = lamps(g, 2.13, 0.76, 0.6, 0xfff1cf, 0.09), tail = lamps(g, -2.035, 0.62, 0.74, 0xd83a2b, 0.05);
  return { group: g, wheels, radius: 0.33, night(n) { head.emissiveIntensity = 0.1 + n * 4; tail.emissiveIntensity = 0.1 + n * 2; } };
}

export function auto(mats) {
  const g = new THREE.Group(); new Batch(mats).model('auto').build(g, { whole: true });
  const driver = person({ shirt: 0xa58d5b, trouser: 0x5b5340 }); driver.group.position.set(0.16, -0.08, 0); driver.group.rotation.y = Math.PI / 2; driver.sit(); g.add(driver.group);
  const wheels = [[0.95, 0], [-0.75, 0.55], [-0.75, -0.55]].map(([x, z]) => { const w = wheel('smallwheel'); w.position.set(x, 0.21, z); g.add(w); return w; });
  const head = lamps(g, 1.1, 0.84, 0, 0xfff1cf, 0.06);
  return { group: g, wheels, radius: 0.21, night(n) { head.emissiveIntensity = 0.1 + n * 4; } };
}

/** An ordinary car. Its wheels are part of the body: at this size nobody sees them turn. */
export function car(mats, name, tint) {
  const g = new THREE.Group(); new Batch(mats).model(name, 0, 0, 0, { tint }).build(g, { whole: true }); const head = lamps(g, 1.785, 0.64, 0.6, 0xfff1cf, 0.05);
  return { group: g, wheels: [], radius: 1, night(n) { head.emissiveIntensity = 0.1 + n * 4; } };
}

export function parcel(size = 0.36) {
  const g = new THREE.Group(), kraft = new THREE.MeshStandardMaterial({ color: 0xb98a56, roughness: 0.9 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(size * 1.25, size * 0.8, size), kraft), tape = new THREE.Mesh(new THREE.BoxGeometry(size * 1.26, size * 0.81, size * 0.16), new THREE.MeshStandardMaterial({ color: 0xe2c79a, roughness: 0.4 }));
  const label = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.5, size * 0.34), new THREE.MeshStandardMaterial({ color: 0xf5f3ee, roughness: 0.7 }));
  label.position.set(size * 0.28, 0.02, size / 2 + 0.002); box.castShadow = true; g.add(box, tape, label);
  return fuse(g);
}

/** A person about 1.7 m tall, facing +z. Limbs are pivots, so walking is only four rotations. */
export function person({ shirt = 0x3b6ea5, trouser = 0x2d3440, skin = 0x9a6847, hair = 0x1d1714, cap, bag, saree } = {}) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const pivot = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
  hang(body, ['shirt', shirt], ...(saree ? [['skirt', saree], ['pallu', saree]] : [['hips', trouser], ['collar', shirt]]), ...(bag ? [['bag', bag]] : []));
  const head = pivot(body, 0, 1.5, 0); hang(head, ['head', skin], ['hair', hair], ...(saree ? [['bun', hair]] : []), ...(cap ? [['cap', cap]] : []));
  const leg = (x) => { const hip = pivot(body, x, 0.88, 0), knee = pivot(hip, 0, -0.42, 0); if (!saree) hang(hip, ['thigh', trouser]); hang(knee, saree ? ['shin', skin] : ['shin', trouser], ['shoe', saree ? 0x6b4a34 : 0x26211e]); return { hip, knee }; };
  // The left arm is the right one seen in a mirror.
  const arm = (x) => { const sh = pivot(body, x, 1.375, 0), el = pivot(sh, 0, -0.27, 0), sx = x > 0 ? 1 : -1; hang(sh, ['sleeve', shirt, 0, 0, 0, { sx }]); hang(el, ['forearm', skin, 0, 0, 0, { sx }]); sh.rotation.z = x > 0 ? 0.1 : -0.1; return { sh, el }; };
  const legs = [leg(-0.09), leg(0.09)], arms = [arm(-0.205), arm(0.205)], hold = pivot(body, 0, 1.08, 0.36);
  const api = {
    group: g, head, hold, arms, walking: 0,
    pose(sh, el, i) { for (const k of i === undefined ? [0, 1] : [i]) { arms[k].sh.rotation.x = -sh; arms[k].el.rotation.x = -el; } },
    carry() { api.pose(0.55, 1.05); },
    phone() { api.pose(0.35, 1.75, 1); api.pose(0.1, 0.15, 0); arms[1].sh.rotation.z = -0.12; head.rotation.x = 0.32; },
    sit() { for (const l of legs) { l.hip.rotation.x = -1.45; l.knee.rotation.x = 1.4; } api.pose(0.9, 0.5); },
    /** `phase` advances with distance walked, so feet never slide. */
    stride(phase, amount = 1) {
      legs.forEach((l, i) => { const s = Math.sin(phase + i * Math.PI); l.hip.rotation.x = -s * (saree ? 0.22 : 0.5) * amount; l.knee.rotation.x = Math.max(0, -Math.cos(phase + i * Math.PI)) * 0.8 * amount; });
      body.position.y = Math.abs(Math.cos(phase)) * 0.03 * amount;
    },
  };
  return api;
}

/** Turns a figure into a see-through one, for something that is only said to have happened. */
export function ghost(group) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xff9a1f, transparent: true, opacity: 0, depthWrite: false, fog: false });
  group.traverse((o) => { if (o.isMesh) { o.material = mat; o.castShadow = o.receiveShadow = false; } });
  return { get opacity() { return mat.opacity; }, set(v) { mat.opacity = v; } };
}
