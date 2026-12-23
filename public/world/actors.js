// Things that move: the delivery van, autorickshaws and people.
import * as THREE from '/vendor/three.module.js';
import { Batch, fuse, rounded, sign } from './kit.js';

function wheel(r, w = 0.2) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 24), new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.9 }));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.56, r * 0.56, w + 0.02, 12), new THREE.MeshStandardMaterial({ color: 0xb9bec2, metalness: 0.8, roughness: 0.35 }));
  for (const m of [tyre, hub]) { m.rotation.x = Math.PI / 2; m.castShadow = true; g.add(m); }
  return g;
}
function lamps(parent, x, y, spread, color, size = 0.13) {
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.15, roughness: 0.3 });
  for (const z of [-spread, spread]) { const l = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 10), mat); l.scale.x = 0.4; l.position.set(x, y, z); parent.add(l); }
  return mat;
}

/** A small Indian delivery truck. It faces +x; its origin is on the road between the wheels. */
export function van(mats) {
  const g = new THREE.Group(), b = new Batch(mats), white = 0xf3f1ea, green = 0x0b7a4b, dark = 0x24282a;
  b.add('paint', rounded(1.25, 1.0, 1.62, 0.16), white, 1.52, 0.92, 0);                 // lower cab
  b.add('paint', rounded(1.0, 0.86, 1.52, 0.2), white, 1.38, 1.72, 0);                  // upper cab
  b.add('glass', new THREE.BoxGeometry(0.03, 0.56, 1.3), 0x33424a, 1.885, 1.7, 0, 0, 0, 0.06);
  for (const z of [-0.765, 0.765]) { b.box('glass', 0x33424a, 0.62, 0.48, 0.02, 1.38, 1.46, z); b.box('plain', dark, 0.1, 0.2, 0.16, 1.92, 1.5, z * 1.2); b.box('plain', dark, 0.16, 0.04, 0.02, 1.2, 1.12, z * 1.07); }
  b.box('plain', dark, 0.08, 0.26, 1.5, 2.14, 0.42, 0); b.box('plain', dark, 0.03, 0.16, 0.8, 2.165, 0.9, 0); b.box('plain', 0xf2d34a, 0.02, 0.14, 0.5, 2.19, 0.48, 0);
  b.box('plain', dark, 3.9, 0.18, 1.1, 0, 0.42, 0);                                     // chassis
  b.add('paint', rounded(2.75, 1.75, 1.78, 0.07), white, -0.6, 1.5, 0);                  // cargo box
  b.box('paint', green, 2.77, 0.3, 1.8, -0.6, 0.72, 0);
  b.box('metal', 0x9aa0a3, 0.03, 1.5, 0.03, -1.99, 0.75, 0); b.box('plain', dark, 0.1, 0.14, 1.6, -2.0, 0.42, 0);
  b.build(g, { whole: true });
  for (const [z, ry] of [[0.905, 0], [-0.905, Math.PI]]) { const s = sign('DELLIVERY', 2.1, 0.62, { bg: '#f3f1ea', ink: '#0b7a4b', font: 800 }); s.position.set(-0.6, 1.72, z); s.rotation.y = ry; g.add(s); }
  const wheels = [[1.35, 0.72], [1.35, -0.72], [-1.15, 0.72], [-1.15, -0.72]].map(([x, z]) => { const w = wheel(0.34); w.position.set(x, 0.34, z); g.add(w); return w; });
  const head = lamps(g, 2.14, 0.82, 0.6, 0xfff1cf), tail = lamps(g, -2.0, 0.78, 0.74, 0xd83a2b, 0.09);
  return { group: g, wheels, radius: 0.34, night(n) { head.emissiveIntensity = 0.15 + n * 4; tail.emissiveIntensity = 0.15 + n * 2; } };
}

export function auto(mats) {
  const g = new THREE.Group(), b = new Batch(mats), yellow = 0xf0b71d, green = 0x1c6b3c, dark = 0x222526;
  b.add('paint', rounded(1.5, 0.6, 1.24, 0.12), green, -0.35, 0.68, 0); b.add('paint', rounded(0.55, 0.8, 0.8, 0.2), green, 0.75, 0.74, 0);
  b.add('plain', rounded(1.95, 0.28, 1.3, 0.12), yellow, -0.1, 1.68, 0); b.add('plain', rounded(0.5, 0.8, 1.26, 0.1), yellow, -0.85, 1.3, 0);
  b.add('glass', new THREE.BoxGeometry(0.03, 0.62, 1.0), 0x46565c, 0.84, 1.3, 0, 0, 0, 0.18); b.box('plain', dark, 0.5, 0.35, 1.05, -0.5, 0.95, 0);
  for (const z of [-0.58, 0.58]) b.box('plain', dark, 0.05, 0.75, 0.05, 0.4, 0.95, z);
  b.build(g, { whole: true });
  const driver = person({ shirt: 0xa58d5b, trouser: 0x5b5340 }); driver.group.position.set(0.2, 0.32, 0); driver.group.rotation.y = Math.PI / 2; driver.sit(); g.add(driver.group);
  const wheels = [[0.95, 0], [-0.75, 0.55], [-0.75, -0.55]].map(([x, z]) => { const w = wheel(0.23, 0.12); w.position.set(x, 0.23, z); g.add(w); return w; });
  const head = lamps(g, 1.03, 0.82, 0.12, 0xfff1cf, 0.08);
  return { group: g, wheels, radius: 0.23, night(n) { head.emissiveIntensity = 0.15 + n * 4; } };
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
  const mat = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const S = mat(shirt), T = mat(trouser), K = mat(skin, 0.6), H = mat(hair, 0.7);
  const add = (parent, geo, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; parent.add(o); return o; };
  const pivot = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
  add(body, new THREE.CapsuleGeometry(0.17, 0.32, 6, 16), S, 0, 1.17, 0, 1.1, 1, 0.72);
  add(body, new THREE.CapsuleGeometry(0.15, 0.08, 6, 16), saree ? S : T, 0, 0.91, 0, 1.08, 1, 0.8);
  add(body, new THREE.CylinderGeometry(0.055, 0.065, 0.12, 12), K, 0, 1.47, 0);
  const head = pivot(body, 0, 1.52, 0);
  add(head, new THREE.SphereGeometry(0.115, 24, 18), K, 0, 0.09, 0.005, 0.88, 1.12, 0.98);
  add(head, new THREE.SphereGeometry(0.12, 24, 14, 0, 6.283, 0, 1.65), H, 0, 0.115, -0.015, 0.94, 1.08, 1);
  add(head, new THREE.SphereGeometry(0.02, 8, 6), K, 0, 0.075, 0.117);
  for (const x of [-0.04, 0.04]) add(head, new THREE.SphereGeometry(0.0115, 8, 6), mat(0x15110f, 0.2), x, 0.105, 0.103);
  if (saree) { add(head, new THREE.SphereGeometry(0.06, 14, 10), H, 0, 0.06, -0.13); add(body, new THREE.CylinderGeometry(0.17, 0.27, 0.86, 20), S, 0, 0.47, 0, 1, 1, 0.85); const fold = [[-0.15, 0.96, 0.1], [-0.04, 1.13, 0.125], [0.08, 1.29, 0.115], [0.14, 1.4, 0.01], [0.1, 1.28, -0.12], [0.05, 0.95, -0.17], [0.04, 0.55, -0.24]].map((p) => new THREE.Vector3(...p)); add(body, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fold), 40, 0.045, 8), mat(saree), 0, 0, 0); }
  if (cap) { const c = mat(cap, 0.7); add(head, new THREE.SphereGeometry(0.128, 20, 10, 0, 6.283, 0, 1.4), c, 0, 0.13, -0.008, 0.95, 1, 1); add(head, new THREE.CylinderGeometry(0.1, 0.1, 0.014, 18, 1, false, -1.57, 3.14), c, 0, 0.15, 0.08, 1, 1, 1.1); }
  if (bag) add(body, rounded(0.36, 0.44, 0.2, 0.05), mat(bag), 0, 1.18, -0.23);
  const leg = (x) => { const hip = pivot(body, x, 0.88, 0), knee = pivot(hip, 0, -0.42, 0); add(hip, new THREE.CapsuleGeometry(0.075, 0.3, 4, 12), T, 0, -0.2, 0); add(knee, new THREE.CapsuleGeometry(0.058, 0.3, 4, 12), T, 0, -0.18, 0); add(knee, rounded(0.1, 0.08, 0.25, 0.035), mat(0x26211e), 0, -0.41, 0.05); return { hip, knee }; };
  const arm = (x) => { const sh = pivot(body, x, 1.37, 0), el = pivot(sh, 0, -0.27, 0); add(sh, new THREE.CapsuleGeometry(0.05, 0.2, 4, 12), S, 0, -0.12, 0); add(el, new THREE.CapsuleGeometry(0.038, 0.2, 4, 12), K, 0, -0.12, 0); add(el, new THREE.SphereGeometry(0.047, 12, 8), K, 0, -0.27, 0); sh.rotation.z = x > 0 ? 0.1 : -0.1; return { sh, el }; };
  const legs = [leg(-0.09), leg(0.09)], arms = [arm(-0.235), arm(0.235)], hold = pivot(body, 0, 1.08, 0.36);
  if (saree) for (const l of legs) { l.hip.scale.setScalar(0.9); }
  fuse(g);
  const api = {
    group: g, head, hold, arms, walking: 0,
    pose(sh, el, i) { for (const k of i === undefined ? [0, 1] : [i]) { arms[k].sh.rotation.x = -sh; arms[k].el.rotation.x = -el; } },
    carry() { api.pose(0.55, 1.05); },
    phone() { api.pose(0.35, 1.75, 1); api.pose(0.1, 0.15, 0); arms[1].sh.rotation.z = -0.12; head.rotation.x = 0.32; },
    sit() { for (const l of legs) { l.hip.rotation.x = -1.45; l.knee.rotation.x = 1.4; } api.pose(0.9, 0.5); },
    /** `phase` advances with distance walked, so feet never slide. */
    stride(phase, amount = 1) {
      legs.forEach((l, i) => { const s = Math.sin(phase + i * Math.PI); l.hip.rotation.x = -s * 0.5 * amount; l.knee.rotation.x = Math.max(0, -Math.cos(phase + i * Math.PI)) * 0.8 * amount; });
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
