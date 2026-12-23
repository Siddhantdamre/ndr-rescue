// The static neighbourhood. One unit is one metre. The street runs along x; south is +z, so the sun
// crosses the sky in front of the buildings on the north side, where the story happens.
import * as THREE from '/vendor/three.module.js';
import { Batch, canvas, pick, rnd, sign } from './kit.js';
import { parcel, person } from './actors.js';

export const PLACES = { hub: -58, desk: -14, home: 34 };
const WALLS = [0xe9c9a0, 0xd98f73, 0x9fc4bd, 0xf0dfb8, 0xc7d3b0, 0xe3b7ad, 0xa9bdd0, 0xe8e2d4, 0xd9ab5f];
const TRIM = 0xf1ece0, CONCRETE = 0xb9b4a8, WOOD = 0x6d452c, DARK = 0x2a2d2e;

/** One apartment block. `face` is +1 when the front looks south, -1 when it looks north. */
function house(b, x, front, w, d, floors, wall, face, { shop, balconies = true, clear } = {}) {
  const H = 3.2, h = floors * H, cz = front - (face * d) / 2, at = (out) => front + face * out;
  b.box('plaster', wall, w, h, d, x, 0, cz);
  b.box('plaster', TRIM, w + 0.3, 0.16, d + 0.3, x, h, cz);
  for (const [pw, pd, px, pz] of [[w, 0.18, x, at(-0.09)], [w, 0.18, x, at(-d + 0.09)], [0.18, d, x - w / 2 + 0.09, cz], [0.18, d, x + w / 2 - 0.09, cz]]) b.box('plaster', wall, pw, 0.85, pd, px, h + 0.16, pz);
  b.box('plaster', TRIM, w + 0.06, 0.55, d + 0.06, x, 0, cz);
  const bays = Math.max(2, Math.round(w / 3.4)), step = w / bays;
  for (let f = shop ? 1 : 0; f < floors; f++) {
    if (f) b.box('plaster', TRIM, w + 0.12, 0.14, 0.12, x, f * H - 0.07, at(0.04));
    for (let i = 0; i < bays; i++) {
      const wx = x - w / 2 + step * (i + 0.5); if (clear?.(f, wx)) continue;
      const y = f * H + 1.0, lit = rnd() < 0.5, balcony = balconies && f > 0 && (i + f) % 2 === 0;
      if (balcony) balconyAt(b, wx, f * H, at(0), face, step * 0.8, lit);
      else windowAt(b, wx, y, at(0), face, 1.5, 1.35, lit);
      if (rnd() < 0.22 && !balcony) { b.box('plain', 0xe7e5df, 0.85, 0.55, 0.32, wx, y - 0.72, at(0.2)); b.tube('plain', DARK, 0.2, 0.2, 0.02, wx - 0.15, y - 0.44, at(0.37), 16, Math.PI / 2); }
    }
  }
  if (shop) shopFront(b, x, at(0), w, face);
  // Rooftop: the black water tank on every Indian terrace, a stair head, a dish.
  const tx = x + rnd(-w / 4, w / 4); b.box('plaster', wall, 2.6, 2.3, 2.6, tx, h, cz - face * d * 0.18);
  b.tube('plain', 0x222427, 0.75, 0.78, 1.3, tx, h + 3.1, cz - face * d * 0.18, 20); b.tube('plain', 0x222427, 0.28, 0.72, 0.28, tx, h + 3.88, cz - face * d * 0.18, 20);
  if (rnd() < 0.7) b.add('plain', new THREE.SphereGeometry(0.45, 16, 8, 0, 6.283, 0, 0.9), 0xcfd2d2, x - w / 3, h + 1.2, at(-1.2), face * 0.9);
  for (let i = 0; i < 7; i++) if (rnd() < 0.8) b.box('plain', pick([0xd8574a, 0xf2efe6, 0x3f7fae, 0xe9b949, 0x7f9c62]), 0.55, 0.8, 0.02, x - w * 0.35 + i * 0.66, h + 1.05, at(-2.2));
}
function windowAt(b, x, y, z, face, w, h, lit) {
  b.box('plain', TRIM, w + 0.2, h + 0.2, 0.1, x, y - 0.1, z + face * 0.03);
  b.box(lit ? 'lit' : 'glass', 0xffffff, w, h, 0.03, x, y, z + face * 0.09);
  b.box('plain', 0x57483b, 0.05, h, 0.05, x, y, z + face * 0.11); b.box('plain', 0x57483b, w, 0.05, 0.05, x, y + h * 0.66, z + face * 0.11);
  b.box('plaster', TRIM, w + 0.5, 0.09, 0.55, x, y + h + 0.16, z + face * 0.27);
  for (let i = 0; i < 7; i++) b.box('metal', 0x3d4143, 0.018, h, 0.018, x - w / 2 + (w * (i + 0.5)) / 7, y, z + face * 0.17);
}
function balconyAt(b, x, y, z, face, w, lit) {
  b.box('plaster', CONCRETE, w, 0.14, 1.35, x, y - 0.02, z + face * 0.67);
  b.box('plain', WOOD, 0.95, 2.2, 0.06, x - w / 4, y + 0.12, z + face * 0.03); b.box('plain', TRIM, 1.1, 1.4, 0.06, x + w / 4, y + 0.9, z + face * 0.01); b.box(lit ? 'lit' : 'glass', 0xffffff, 0.9, 1.2, 0.05, x + w / 4, y + 1.0, z + face * 0.04); b.box('plain', 0x57483b, 0.05, 1.2, 0.05, x + w / 4, y + 1.0, z + face * 0.06);
  rail(b, x, y + 0.12, z + face * 1.3, w);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.box('metal', 0x3d4143, 0.022, 0.92, 0.022, x + (s * w) / 2, y + 0.12, z + face * (0.2 + i * 0.2));
  for (const s of [-1, 1]) b.box('metal', 0x3d4143, 0.045, 0.045, 1.3, x + (s * w) / 2, y + 1.02, z + face * 0.65);
  pot(b, x + w / 2 - 0.3, y + 0.12, z + face * 1.05, 0.7);
}
function rail(b, x, y, z, w) {
  const n = Math.round(w / 0.13); for (let i = 0; i <= n; i++) b.box('metal', 0x3d4143, 0.022, 0.92, 0.022, x - w / 2 + (w * i) / n, y, z);
  b.box('metal', 0x3d4143, w, 0.045, 0.06, x, y + 0.9, z);
}
function pot(b, x, y, z, s = 1) {
  b.tube('plaster', 0xb5613f, 0.2 * s, 0.14 * s, 0.32 * s, x, y + 0.16 * s, z, 16); foliage(b, x, y + 0.6 * s, z, 0.42 * s, 14);
}
const SHOPS = [['Sri Ganesh Stores', '#a92a1f', '#ffe9b0'], ['चाय नाश्ता', '#1d4f91', '#fff'], ['Meena Tailors', '#f0c03a', '#4b1d12'], ['தமிழ் புத்தகம்', '#5b2a6e', '#fff'], ['New Bharat Medical', '#ffffff', '#0b7a4b'], ['Lakshmi Bakery', '#d9662b', '#fff']];
let shopNo = 0; const signs = [];
function shopFront(b, x, z, w, face) {
  const [name, bg, ink] = SHOPS[shopNo++ % SHOPS.length], open = shopNo % 3 !== 0, iw = w * 0.82;
  b.box('plain', DARK, iw, 2.5, 0.08, x, 0.1, z + face * 0.02);
  if (open) {
    for (let r = 0; r < 3; r++) for (let i = 0; i < iw / 0.42; i++) b.box('plain', pick([0xd8574a, 0xf2d06b, 0x3f7fae, 0x7f9c62, 0xf2efe6, 0xe08a3c]), 0.32, rnd(0.25, 0.42), 0.18, x - iw / 2 + 0.3 + i * 0.42, 1.05 + r * 0.55, z + face * 0.14);
    b.box('plain', 0x8a5b38, iw, 0.85, 0.6, x, 0.12, z + face * 0.5); b.box('lamp', 0xffffff, iw * 0.7, 0.05, 0.08, x, 2.5, z + face * 0.2);
  } else for (let i = 0; i < 16; i++) b.box('metal', 0x7f8b8f, iw, 0.13, 0.04, x, 0.12 + i * 0.152, z + face * (i % 2 ? 0.07 : 0.09));
  b.add('plain', new THREE.BoxGeometry(w * 0.9, 0.05, 1.5), new THREE.Color(bg).lerp(new THREE.Color(0xffffff), 0.25), x, 2.62, z + face * 0.75, face * 0.16);
  const s = sign(name, w * 0.84, 0.72, { bg, ink, glow: 0.05 }); s.position.set(x, 3.12, z + face * 0.22); s.rotation.y = face > 0 ? 0 : Math.PI; signs.push(s);
}

const V = new THREE.Vector3();
/** Leaves are cards scattered on a shell. Their normals point outwards, so the crown shades like a soft volume. */
function foliage(b, x, y, z, r, cards, squash = 0.8) {
  for (let i = 0; i < cards; i++) {
    const a = rnd(0, 6.283), u = rnd(-0.75, 1), k = Math.sqrt(1 - u * u), q = r * rnd(0.55, 0.95), size = r * rnd(0.8, 1.15), g = new THREE.PlaneGeometry(size, size);
    g.rotateX(rnd(-1.2, 1.2)); g.rotateY(rnd(0, 6.283)); V.set(Math.cos(a) * k, u, Math.sin(a) * k);
    for (let v = 0; v < 4; v++) g.attributes.normal.setXYZ(v, V.x, V.y * 0.8 + 0.35, V.z);
    b.add('leaf', g, new THREE.Color().setHSL(0.24, 0.2, rnd(0.75, 1)), x + V.x * q, y + V.y * q * squash, z + V.z * q);
  }
}
function tree(b, x, z, s = 1) {
  const lean = rnd(-0.06, 0.06); b.tube('plaster', 0x7a604a, 0.13 * s, 0.24 * s, 3.4 * s, x, 1.7 * s, z, 10, 0, lean);
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd(0, 1); b.tube('plaster', 0x7a604a, 0.05 * s, 0.1 * s, 1.9 * s, x + Math.cos(a) * 0.6 * s, 3.9 * s, z + Math.sin(a) * 0.6 * s, 7, Math.sin(a) * 0.7, -Math.cos(a) * 0.7); foliage(b, x + Math.cos(a) * 1.25 * s, 5.0 * s + rnd(-0.3, 0.5), z + Math.sin(a) * 1.25 * s, 1.5 * s, 34); }
  foliage(b, x, 5.9 * s, z, 1.7 * s, 44);
}
function palm(b, x, z, h) {
  for (let i = 0; i < 8; i++) b.tube('plaster', 0x8b7760, 0.13 - i * 0.004, 0.16 - i * 0.004, h / 8 + 0.03, x + (i / 8) ** 2 * 0.8, (h * (i + 0.5)) / 8, z, 9, 0, -0.03 * i);
  for (let i = 0; i < 16; i++) {
    const g = new THREE.PlaneGeometry(3.4, 0.95, 8, 1), p = g.attributes.position, droop = rnd(0.28, 0.62); g.rotateX(-Math.PI / 2);
    for (let v = 0; v < p.count; v++) { const t = (p.getX(v) + 1.7) / 3.4; p.setY(v, Math.sin(t * 1.9) * 0.85 - t * t * 3 * droop); p.setX(v, t * 2.9); }
    g.computeVertexNormals(); b.add('frond', g, 0xffffff, x + 0.7, h, z, 0, i * 0.3927 * 1.02 + rnd(-0.1, 0.1), rnd(-0.15, 0.3));
  }
  for (let i = 0; i < 5; i++) b.add('plain', new THREE.SphereGeometry(0.15, 10, 8), 0x7d8b3c, x + 0.7 + Math.cos(i * 1.26) * 0.24, h - 0.15, z + Math.sin(i * 1.26) * 0.24);
}

function ground(b) {
  const plane = (mat, color, w, d, x, y, z, tile) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * d) / tile); b.add(mat, g, color, x, y, z); };
  plane('plaster', 0xc4b698, 700, 700, 0, -0.03, 0, 9);
  plane('asphalt', 0x7b7a78, 330, 8.4, 0, 0, 0, 4); plane('asphalt', 0x7b7a78, 7, 240, 60, 0.004, 0, 4);
  for (const s of [-1, 1]) for (const [x0, x1] of [[-130, 56], [64, 130]]) {
    b.box('paver', 0xc9bda6, x1 - x0, 0.14, 3.4, (x0 + x1) / 2, 0, s * 5.9, 0, 1.6);
    for (let x = x0; x < x1; x += 1.5) b.box('plain', Math.round(x / 1.5) % 2 ? 0xe9d25a : 0x2b2c2d, 1.48, 0.16, 0.16, x + 0.75, 0, s * 4.22);
  }
  for (let x = -128; x < 128; x += 4.6) if (Math.abs(x - 60) > 5) b.box('plain', 0xe9e6dc, 2, 0.012, 0.13, x, 0, 0);
  for (let i = 0; i < 8; i++) b.box('plain', 0xe9e6dc, 2.6, 0.012, 0.48, 52, 0, -3.6 + i * 1.02);
}
function poles(b, wires) {
  for (let x = -122; x < 125; x += 21) {
    b.tube('plaster', CONCRETE, 0.1, 0.16, 8.4, x, 4.2, 5.0, 8); b.box('metal', 0x5a5f61, 0.1, 0.1, 1.8, x, 7.7, 5.0);
    b.box('metal', 0x5a5f61, 0.07, 0.07, 2.2, x, 6.6, 3.95); b.box('lamp', 0xffffff, 0.24, 0.07, 0.62, x, 6.5, 2.95);
    for (const z of [4.2, 5, 5.8]) { const sag = rnd(0.5, 0.9), pts = []; for (let i = 0; i < 10; i++) for (const t of [i / 10, (i + 1) / 10]) pts.push(new THREE.Vector3(x + t * 21, 7.8 - Math.sin(t * Math.PI) * sag, z)); wires.push(...pts); }
  }
}

function hub(b, moving) {
  const x = PLACES.hub, w = 28, front = -8.4, d = 17, back = front - d, h = 7.4, cz = front - d / 2;
  b.box('plaster', 0xa8a69e, w, 0.16, d + 1.4, x, 0, cz + 0.7);
  b.box('plaster', 0xe4e2da, w, h, 0.3, x, 0, back); for (const s of [-1, 1]) b.box('plaster', 0xe4e2da, 0.3, h, d, x + (s * w) / 2, 0, cz);
  b.box('metal', 0xa9b1b3, w + 1.4, 0.22, d + 2.2, x, h, cz + 0.3);
  for (let i = 0; i <= 4; i++) { const px = x - w / 2 + (w * i) / 4; b.box('metal', 0x0b7a4b, 0.34, h, 0.34, px, 0, front); b.box('metal', 0x82898b, 0.16, 0.36, d, px, h - 0.4, cz); }
  for (let i = 0; i < 6; i++) b.box('metal', 0x82898b, w, 0.14, 0.14, x, h - 0.2, back + 1.6 + i * 2.7);
  for (let i = 0; i < 4; i++) for (const z of [-12, -19]) b.box('lamp', 0xffffff, 3.2, 0.08, 0.22, x - 10.5 + i * 7, h - 0.75, z);
  b.box('paint', 0x0b7a4b, w + 1.4, 1.6, 0.24, x, h - 0.2, front + 1.0);
  const s = sign('DELLIVERY  LAST-MILE HUB', 15, 1.25, { glow: 0.12 }); s.position.set(x, h + 0.6, front + 1.14); signs.push(s);
  // Racking with parcels waiting for a second attempt.
  for (let r = 0; r < 4; r++) for (let k = 0; k < 2; k++) {
    const rx = x - 10 + r * 6.6, rz = back + 1.5 + k * 4.4;
    for (const [px, pz] of [[-2.7, -0.5], [2.7, -0.5], [-2.7, 0.5], [2.7, 0.5]]) b.box('metal', 0x2f5f94, 0.1, 5, 0.1, rx + px, 0.16, rz + pz);
    for (let l = 0; l < 4; l++) {
      const y = 0.5 + l * 1.35; b.box('metal', 0xd97a2b, 5.5, 0.12, 0.08, rx, y, rz - 0.5); b.box('metal', 0xd97a2b, 5.5, 0.12, 0.08, rx, y, rz + 0.5); b.box('plain', 0xa58a63, 5.4, 0.04, 1.02, rx, y + 0.12, rz);
      for (let px = -2.5; px < 2.3;) { const pw = rnd(0.32, 0.8), ph = rnd(0.22, 0.75); if (rnd() < 0.86) { b.box('plain', pick([0xb98a56, 0xc79a66, 0xa87a48, 0xd2ab78, 0xe5e1d6]), pw, ph, rnd(0.5, 0.85), rx + px + pw / 2, y + 0.16, rz); b.box('plain', 0xe9d6b0, 0.07, ph + 0.004, 0.86, rx + px + pw / 2, y + 0.16, rz); } px += pw + 0.06; }
    }
  }
  // Conveyor: only its parcels move.
  const by = 0.86, bz = -11.6; b.box('plain', 0x2d3032, 20, 0.08, 0.95, x - 1, by, bz); for (const z of [-0.52, 0.52]) b.box('metal', 0xc9ced0, 20, 0.2, 0.07, x - 1, by - 0.06, bz + z);
  for (let i = 0; i < 9; i++) for (const z of [-0.42, 0.42]) b.box('metal', 0x7d8587, 0.08, by, 0.08, x - 10.6 + i * 2.4, 0.12, bz + z);
  b.box('paint', 0xf0b71d, 1.5, 1.7, 1.3, x + 1.5, by - 0.1, bz); b.box('plain', 0x141617, 1.52, 0.75, 0.96, x + 1.5, by + 0.09, bz);
  const belt = Array.from({ length: 11 }, (_, i) => { const p = parcel(rnd(0.34, 0.6)); p.position.set(x - 11 + i * 1.82, by + 0.3, bz + rnd(-0.12, 0.12)); p.rotation.y = rnd(-0.3, 0.3); moving.add(p); return p; });
  const staff = [[-7.5, 0xe08a3c, 0x7c4f35], [-3.2, 0xe08a3c, 0xa87350], [5.6, 0xe08a3c, 0x8d5c3f]].map(([dx, shirt, skin], i) => { const p = person({ shirt, skin, cap: i % 2 ? 0x0b7a4b : undefined }); p.group.position.set(x + dx, 0.16, bz + 1.0); p.group.rotation.y = Math.PI; p.carry(); moving.add(p.group); return p; });
  for (const [dx, dz, n] of [[-12, 2.0, 5], [10.5, 1.2, 8], [11.6, 2.2, 4]]) for (let i = 0; i < n; i++) b.box('plain', pick([0xb98a56, 0xc79a66, 0xa87a48]), rnd(0.5, 0.75), 0.5, rnd(0.5, 0.7), x + dx + (i % 2) * 0.72, 0.16 + Math.floor(i / 2) * 0.51, bz + dz, rnd(-0.15, 0.15));
  b.box('asphalt', 0x8a8987, w, 0.05, 4.2, x, 0.11, -6.3, 0, 4);
  return { belt, staff, start: x - 11, end: x + 9 };
}

export function buildStreet(scene, mats) {
  const b = new Batch(mats), moving = new THREE.Group(), wires = []; scene.add(moving);
  ground(b); poles(b, wires);
  const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wires), new THREE.LineBasicMaterial({ color: 0x25282a })); scene.add(line);
  const belt = hub(b, moving), office = deskOffice(b, moving), home = homeBlock(b, moving);
  // Neighbours on both sides of the street.
  for (const [x, w, f, shop] of [[-122, 13, 3, 1], [-106, 14, 4, 0], [-88, 15, 3, 1], [-33.5, 13, 4, 1], [3, 14, 3, 1], [18, 12.5, 4, 0], [49.5, 10.5, 3, 1], [73, 14, 4, 1], [90, 14, 3, 0], [107, 15, 5, 1]]) house(b, x, -7.8, w, 10, f, pick(WALLS), 1, { shop: !!shop });
  for (const [x, w, f, shop] of [[-120, 14, 3, 0], [-103, 15, 3, 1], [-86, 14, 4, 0], [-69, 15, 3, 1], [-52, 14, 3, 1], [-35, 14, 4, 0], [-18, 15, 3, 1], [-1, 14, 3, 1], [16, 14, 4, 0], [33, 14, 3, 1], [48, 11, 3, 0], [73, 14, 3, 1], [91, 15, 4, 0], [108, 14, 3, 1]]) house(b, x, 7.8, w, 10, f, pick(WALLS), -1, { shop: !!shop });
  // The rest of the town: simple blocks with roof tanks, softened by haze.
  for (let i = 0; i < 260; i++) {
    const x = rnd(-230, 230), side = rnd() < 0.6 ? -1 : 1, z = side * rnd(34, 190), w = rnd(9, 16), h = Math.round(rnd(2, 6)) * 3.2, d = rnd(9, 14); if (Math.abs(x - 60) < 12) continue;
    const wall = pick(WALLS); b.box('plaster', wall, w, h, d, x, 0, z); b.box('plaster', TRIM, w + 0.3, 0.3, d + 0.3, x, h, z); b.tube('plain', 0x222427, 0.8, 0.8, 1.5, x + w / 4, h + 1, z, 10);
    if (Math.abs(z) < 110) for (let f = 0; f < h / 3.2; f++) for (let k = 0; k < 3; k++) for (const s of [-1, 1]) b.box(rnd() < 0.45 ? 'lit' : 'glass', 0xffffff, 1.5, 1.3, 0.05, x - w / 3 + (k * w) / 3, f * 3.2 + 1, z + (s * d) / 2);
  }
  for (const s of [-1, 1]) for (const [z, w, h] of [[-15, 15, 13], [1, 14, 16], [16, 14, 10]]) { b.box('plaster', pick(WALLS), 12, h, w, s * 158, 0, z); for (let f = 0; f < h / 3.2 - 1; f++) for (let k = -1; k < 2; k++) b.box(rnd() < 0.4 ? 'lit' : 'glass', 0xffffff, 0.06, 1.4, 1.6, s * 152, f * 3.2 + 1.1, z + k * 4); tree(b, s * 146, z + 7, 1.2); }
  for (const [x, s] of [[-95, 1], [-39.6, 0.8], [-24.5, 0.8], [-4.8, 1], [10.2, 0.9], [25.2, 1], [81, 1.1], [98, 1]]) tree(b, x, -5.6, s);
  for (const [x, s] of [[-111, 1], [-77, 1], [-43.5, 0.95], [-9.5, 0.9], [7.5, 1], [24.5, 0.95], [82, 1]]) tree(b, x, 5.9, s);
  for (const [x, z, h] of [[-75.5, -9, 10], [-74, -14, 12], [-41, -13, 11], [66.6, -11, 11], [67.6, 10, 10], [55.8, 11, 12], [-60, 24, 12], [-26, 24, 11], [25, 25, 12], [41, 22, 11], [10, -23, 13]]) palm(b, x, z, h);
  for (let i = 0; i < 90; i++) { const s = rnd() < 0.5 ? -1 : 1; tree(b, rnd(-190, 190), s * rnd(22, 90), rnd(0.9, 1.5)); }
  b.build(scene); for (const s of signs) scene.add(s);
  return { belt, office, home, signs };
}

/** The desk where people take over from the agent: open glass front, three seats, a wall screen. */
function deskOffice(b, moving) {
  const x = PLACES.desk, w = 14, front = -7.8, d = 10, cz = front - d / 2, h = 3.3;
  b.box('plaster', 0xcfc6b4, w, 0.18, d, x, 0, cz); b.box('plaster', 0xdfe6e0, w, h, 0.2, x, 0.1, front - d + 0.1);
  for (const s of [-1, 1]) b.box('plaster', 0xe8e2d4, 0.25, h, d, x + s * (w / 2 - 0.12), 0, cz);
  b.box('plaster', 0xf4f1e8, w, 0.25, d, x, h, cz);
  for (let i = 0; i <= 4; i++) b.box('metal', DARK, 0.09, h, 0.12, x - w / 2 + 0.06 + ((w - 0.12) * i) / 4, 0.1, front); b.box('metal', DARK, w, 0.1, 0.12, x, 2.75, front);
  for (let i = 0; i < 3; i++) b.box('lamp', 0xffffff, 2.6, 0.05, 0.3, x - 4.3 + i * 4.3, h - 0.08, cz + 0.8);
  const upper = new Batch(b.mats); house(upper, x, front, w, d, 2, 0xa9bdd0, 1, { balconies: true });
  for (const [mat, list] of Object.entries(upper.parts)) for (const p of list) { p.g.translate(0, h + 0.25, 0); (b.parts[mat] ??= []).push(p); }
  const s = sign('NDR DESK', 5.4, 0.78, { bg: '#14241d', glow: 0.12 }); s.position.set(x, h + 0.02, front + 0.14); signs.push(s);
  const screen = (sw, sh, sx, sy, sz, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: consoleTexture(), toneMapped: false })); m.position.set(sx, sy, sz); m.rotation.y = ry; moving.add(m); b.add('plain', new THREE.BoxGeometry(sw + 0.08, sh + 0.08, 0.05), DARK, sx - Math.sin(ry) * 0.03, sy, sz - Math.cos(ry) * 0.03, 0, ry); };
  screen(5.2, 1.9, x, 1.95, front - d + 0.28);
  const staff = [-4.2, 0, 4.2].map((dx, i) => {
    const px = x + dx, pz = front - 4.6;
    b.box('plain', 0xc39a68, 2.5, 0.06, 1.0, px, 0.84, pz - 0.2); for (const k of [-1.15, 1.15]) b.box('metal', DARK, 0.07, 0.68, 0.8, px + k, 0.16, pz - 0.2);
    for (const k of [-0.42, 0.42]) { screen(0.74, 0.44, px + k, 1.26, pz - 0.42, -k * 0.5); b.box('metal', DARK, 0.06, 0.2, 0.06, px + k, 0.88, pz - 0.46); }
    b.box('plain', DARK, 0.5, 0.03, 0.17, px, 0.9, pz + 0.08); b.box('plain', 0x3a5a4c, 0.52, 0.08, 0.5, px, 0.58, pz + 0.78); b.box('plain', 0x3a5a4c, 0.5, 0.62, 0.07, px, 0.74, pz + 1.05); b.tube('metal', DARK, 0.04, 0.04, 0.4, px, 0.38, pz + 0.78, 8); b.tube('plain', DARK, 0.28, 0.3, 0.05, px, 0.2, pz + 0.78, 12);
    const p = person({ shirt: [0x3b6ea5, 0xb5485a, 0xe0b04a][i], skin: [0x8d5c3f, 0xa87350, 0x7c4f35][i] }); p.group.position.set(px, -0.27, pz + 0.72); p.group.rotation.y = Math.PI; p.sit(); p.pose(0.75, 0.75); moving.add(p.group); return p;
  });
  pot(b, x - 6.2, 0.18, front - 1, 1.5); pot(b, x + 6.2, 0.18, front - 1, 1.5);
  return { staff };
}
let consoleTex; function consoleTexture() {
  return (consoleTex ??= canvas(1024, 400, (g, W, H) => { // the layout of the real ops console, with no invented figures
    g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, W, H); g.fillStyle = '#14241d'; g.fillRect(0, 0, W, 44); g.fillStyle = '#fff'; g.font = '600 24px "Anek Latin",sans-serif'; g.fillText('NDR desk', 20, 31);
    for (let i = 0; i < 7; i++) { g.fillStyle = i === 2 ? '#dff0e6' : '#fff'; g.fillRect(12, 56 + i * 48, 300, 42); g.fillStyle = '#26352d'; g.fillRect(24, 66 + i * 48, 120 + (i * 37) % 60, 8); g.fillStyle = '#a5b0a9'; g.fillRect(24, 82 + i * 48, 180, 6); g.fillStyle = ['#0b7a4b', '#c98412', '#0b7a4b', '#b3372a', '#0b7a4b', '#1d4f91', '#0b7a4b'][i]; g.fillRect(252, 66 + i * 48, 48, 14); }
    for (let i = 0; i < 6; i++) { const me = i % 2; g.fillStyle = me ? '#cfeeda' : '#fff'; g.fillRect(me ? 520 : 336, 62 + i * 54, 220, 40); g.fillStyle = '#7c8a82'; g.fillRect(me ? 534 : 350, 74 + i * 54, 170 - i * 9, 6); g.fillRect(me ? 534 : 350, 86 + i * 54, 110, 6); }
    g.strokeStyle = '#0b7a4b'; g.lineWidth = 4; g.beginPath(); g.moveTo(790, 70); g.lineTo(790, 370); g.stroke(); for (let i = 0; i < 6; i++) { g.fillStyle = '#0b7a4b'; g.beginPath(); g.arc(790, 78 + i * 56, 9, 0, 7); g.fill(); g.fillStyle = '#26352d'; g.fillRect(816, 70 + i * 56, 150, 7); g.fillStyle = '#a5b0a9'; g.fillRect(816, 84 + i * 56, 100, 6); }
  }));
}

/** The customer's building: a front door the courier knocks on, and a first-floor balcony. */
function homeBlock(b, moving) {
  const x = PLACES.home, w = 15, front = -8.2, d = 10, wall = 0xe7b58c;
  house(b, x, front, w, d, 4, wall, 1, { balconies: false, clear: (f, wx) => (f === 0 && Math.abs(wx - x) < 3) || (f === 1 && wx > x + 3) });
  // Entrance porch, laid over the ground-floor windows in the middle.
  b.box('plaster', 0xf3e6cf, 4.4, 3.2, 0.35, x, 0, front + 0.16); b.box('plaster', CONCRETE, 3.6, 0.17, 1.5, x, 0.1, front + 1.0); b.box('plaster', CONCRETE, 4.2, 0.1, 2.0, x, 0.04, front + 1.2);
  b.box('plain', 0x4b2f1f, 1.36, 2.42, 0.1, x, 0.27, front + 0.32); b.box('plain', 0x120e0b, 1.12, 2.24, 0.06, x, 0.27, front + 0.37);
  b.box('plaster', 0xc96f4a, 4.6, 0.14, 1.9, x, 3.0, front + 0.95); for (const s of [-1, 1]) b.tube('plaster', 0xf3e6cf, 0.13, 0.15, 2.75, x + s * 1.95, 1.62, front + 1.65, 14);
  b.box('lamp', 0xffffff, 0.22, 0.24, 0.22, x, 2.74, front + 0.9); b.box('plain', 0x8d3b2c, 1.1, 0.03, 0.6, x, 0.27, front + 0.95);
  for (let i = 0; i < 9; i++) b.add('plain', new THREE.SphereGeometry(0.065, 8, 6), i % 2 ? 0xf0932b : 0xf4c430, x - 0.7 + i * 0.175, 2.73 - Math.sin((i / 8) * Math.PI) * 0.16, front + 0.45); // marigold toran
  pot(b, x - 1.3, 0.27, front + 1.3, 1.1); pot(b, x + 1.35, 0.27, front + 1.35, 1);
  const door = new THREE.Group(), leafMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2a, roughness: 0.55 }), slab = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.24, 0.06), leafMat); slab.position.set(0.56, 1.12, 0); slab.castShadow = slab.receiveShadow = true; door.add(slab);
  for (const [px, py] of [[0.3, 0.6], [0.82, 0.6], [0.3, 1.62], [0.82, 1.62]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.8, 0.03), new THREE.MeshStandardMaterial({ color: 0x693c21, roughness: 0.6 })); p.position.set(px, py, 0.03); door.add(p); }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.9, roughness: 0.25 })); knob.position.set(1.0, 1.08, 0.07); door.add(knob);
  door.position.set(x - 0.56, 0.27, front + 0.44); moving.add(door);
  const no = sign('14', 0.42, 0.3, { bg: '#1d4f91' }); no.position.set(x + 1.05, 1.95, front + 0.36); signs.push(no);
  // First-floor balcony, wide enough for a person, a chair and a plant.
  const bx = x + 4.6; balconyAt(b, bx, 3.22, front, 1, 3.7, true);
  return { door, doorstep: new THREE.Vector3(x, 0.27, front + 1.35), balcony: new THREE.Vector3(bx - 0.35, 3.34, front + 0.95), van: new THREE.Vector3(x - 5.2, 0, -2.5) };
}
