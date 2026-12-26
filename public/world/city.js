// The real neighbourhood around the street: building outlines, roads, parks and water from OpenStreetMap
// (place.json, made by scripts/build-map.ts). Outlines are real. Floors are mostly estimated, because few are mapped.
import * as THREE from '/vendor/three.module.js';
import { Batch, pick, rnd } from './kit.js';

// What most of the town is painted: cream, sand, brick and concrete.
const EARTH = [0xe6dcc8, 0xd9c7a6, 0xcfc8ba, 0xc49a7c, 0xe9e4d8, 0xbfb5a2];
const FLOOR = 3.2, BAY = 3.3, ROW = 150;
/** Undoes the packing: steps in tenths of a metre become points in metres. */
const points = (d, from = 0) => { const out = []; let a = 0, b = 0; for (let i = from; i < d.length; i += 2) out.push(new THREE.Vector2((a += d[i]) / 10, (b += d[i + 1]) / 10)); return out; };
const bounds = (p) => { const b = new THREE.Box2().setFromPoints(p); return { x0: b.min.x, x1: b.max.x, z0: b.min.y, z1: b.max.y }; };
const areaOf = (p) => THREE.ShapeUtils.area(p);

function geometry(pos, uv, normal) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); else g.computeVertexNormals(); return g;
}
/** A flat area at height y, for roofs, parks and water. */
function flat(p, y, tile = 6) {
  const pos = [], uv = [], up = [];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(p, [])) {
    const ccw = (p[b].x - p[a].x) * (p[c].y - p[a].y) - (p[b].y - p[a].y) * (p[c].x - p[a].x) > 0;
    for (const i of ccw ? [a, c, b] : [a, b, c]) { pos.push(p[i].x, y, p[i].y); uv.push(p[i].x / tile, p[i].y / tile); up.push(0, 1, 0); }
  }
  return geometry(pos, uv, up);
}
/** A road of one width along its real centre line. */
function ribbon(p, width, y) {
  const pos = [], uv = [], up = [], side = p.map((q, i) => { const t = new THREE.Vector2().subVectors(p[Math.min(i + 1, p.length - 1)], p[Math.max(i - 1, 0)]).normalize(); return new THREE.Vector2(-t.y, t.x).multiplyScalar(width / 2); });
  for (let i = 0, s = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1], l = a.distanceTo(b), q = [[a, 1, 0], [b, 1, l], [b, -1, l], [a, 1, 0], [b, -1, l], [a, -1, 0]];
    for (const [v, k, m] of q) { const o = side[v === a ? i : i + 1]; pos.push(v.x + o.x * k, y, v.y + o.y * k); uv.push((k * width) / 8, (s + m) / 4); up.push(0, 1, 0); }
    s += l;
  }
  return geometry(pos, uv, up);
}
/** The same line moved sideways, for the paint along a road's edge. */
const shift = (p, by) => p.map((q, i) => { const t = new THREE.Vector2().subVectors(p[Math.min(i + 1, p.length - 1)], p[Math.max(i - 1, 0)]).normalize(); return new THREE.Vector2(q.x - t.y * by, q.y + t.x * by); });
/** Cuts a line into dashes of `on` metres with `off` metres between them. */
function broken(p, on, off) {
  const out = []; let s = 0;
  for (let i = 0; i < p.length - 1; i++) { const l = p[i].distanceTo(p[i + 1]); for (; s < l; s += on + off) out.push([p[i].clone().lerp(p[i + 1], s / l), p[i].clone().lerp(p[i + 1], Math.min(1, (s + on) / l))]); s -= l; }
  return out;
}
/** Walls: whole bays and whole floors, so the painted windows are never cut. */
function walls(p, h, floors) {
  // The picture holds four bays by four floors. Each building starts somewhere else in it, so neighbours differ.
  const pos = [], uv = [], v = Math.floor(rnd(0, 4)) / 4;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], bays = Math.max(1, Math.round(a.distanceTo(b) / BAY)) / 4, v0 = v, v1 = v + floors / 4, u = Math.floor(rnd(0, 4)) / 4;
    pos.push(a.x, 0, a.y, b.x, 0, b.y, b.x, h, b.y, a.x, 0, a.y, b.x, h, b.y, a.x, h, a.y); uv.push(u, v0, u + bays, v0, u + bays, v1, u, v0, u + bays, v1, u, v1);
  }
  return geometry(pos, uv);
}

/** `house` draws a detailed front for the plots beside the road; `staged` lists the stretches where the story's own buildings stand. */
/** Lets the page answer taps between two pieces of heavy work. */
export const breathe = () => new Promise((ok) => setTimeout(ok));
export async function buildCity(scene, mats, place, { house, staged, walls: colours }) {
  const b = new Batch(mats), rows = [], roads = place.roads.map(([w, d]) => ({ w, p: points(d) }));
  const add = (batch, mat, geo, colour) => batch.add(mat, geo, colour);
  const edge = [[-1700, -1700], [1700, -1700], [1700, 1700], [-1700, 1700]].map(([x, z]) => new THREE.Vector2(x, z)); add(b, 'soil', flat(edge, -0.3, 7), 0xffffff);
  for (const d of place.green) add(b, 'grass', flat(points(d), -0.12, 8), 0xffffff);
  for (const d of place.water) add(b, 'glass', flat(points(d), -0.08), 0x7fa3ae);
  for (const { w, p } of roads) add(b, 'asphalt', ribbon(p, w, w > 9 ? -0.01 : w === 8.4 ? 0 : -0.03), w > 9 ? 0xb4b2af : 0xc0beb9);
  // Lane paint on the wide roads: solid at the edges, broken in the middle.
  for (const { w, p } of roads) if (w > 9) { for (const k of [-1, 1]) add(b, 'plain', ribbon(shift(p, k * (w / 2 - 0.5)), 0.18, 0.05), 0xd8d5cb); for (const q of broken(p, 3, 6)) add(b, 'plain', ribbon(q, 0.18, 0.05), 0xd8d5cb); }
  // Under the street itself the paving is one straight piece, so no bare ground shows between the mapped road and the kerbs.
  b.box('asphalt', 0xc0beb9, 355, 0.05, 8.5, 27.5, -0.065, 0, 0, 4);

  // A coarse grid of what is built on, so that no tree is planted inside a house or on a road.
  const taken = new Set(), cellOf = (x, z) => `${Math.round(x / 2)},${Math.round(z / 2)}`;
  for (const { w, p } of roads) for (const q of broken(p, 1.5, 0)) for (let k = -w / 2; k <= w / 2; k += 1.5) { const [a, c] = q, l = a.distanceTo(c) || 1; taken.add(cellOf(a.x - ((c.y - a.y) / l) * k, a.y + ((c.x - a.x) / l) * k)); }
  const far = new Batch(mats), detail = new Batch(mats);
  let since = performance.now(); await breathe();
  for (const d of place.buildings) {
    if (performance.now() - since > 30) { await breathe(); since = performance.now(); }
    let p = points(d, 1); const f = d[0], box = bounds(p), w = box.x1 - box.x0, dz = box.z1 - box.z0, x = (box.x0 + box.x1) / 2, z = (box.z0 + box.z1) / 2, h = f * FLOOR;
    for (let i = box.x0 - 1; i <= box.x1 + 1; i += 1.5) for (let k = box.z0 - 1; k <= box.z1 + 1; k += 1.5) taken.add(cellOf(i, k));
    // Two or three plots make room for the hub, the desk and the customer's house, which are part of the story.
    if (staged.some(([a, c]) => box.x1 > a + 0.8 && box.x0 < c - 0.8 && box.z1 > -26 && z < 0 && z > -26)) continue;
    const north = z < 0, front = north ? box.z1 : box.z0, edge = Math.abs(front), colour = new THREE.Color(pick(colours)).lerp(new THREE.Color(pick(EARTH)), rnd(0.35, 0.85));
    if (Math.abs(x) < ROW && edge > 3.8 && edge < 9.8 && w > 4.5 && w < 19 && Math.abs(areaOf(p)) / (w * dz) > 0.82) {
      const at = Math.max(5.95, edge); house(detail, x, north ? -at : at, w - 0.06, dz - (at - edge), f, colour, north ? 1 : -1);
      // The detailed front has plain sides, so the back gets ordinary painted windows.
      const back = north ? -at - (dz - (at - edge)) - 0.02 : at + dz - (at - edge) + 0.02, l = x - w / 2 + 0.05, r = x + w / 2 - 0.05, q = walls([new THREE.Vector2(north ? r : l, back), new THREE.Vector2(north ? l : r, back)], h, f);
      const one = new THREE.BufferGeometry(); for (const k of ['position', 'uv', 'normal']) { const s = q.attributes[k]; one.setAttribute(k, new THREE.BufferAttribute(s.array.slice(0, 6 * s.itemSize), s.itemSize)); } add(detail, 'facade', one, colour);
      rows.push({ x, north, top: h, z }); continue;
    }
    if (areaOf(p) > 0) p = p.reverse(); // walls must face outwards
    const away = Math.hypot(x, z), g = walls(p, h, f); add(far, 'facade', g, colour); add(far, 'roof', flat(p, h, 13), new THREE.Color(colour).lerp(new THREE.Color(0xffffff), 0.75));
    if (away < 480 && w > 5 && dz > 5 && Math.abs(areaOf(p)) / (w * dz) > 0.6) { far.tube('plain', 0x24282c, 0.75, 0.78, 1.4, x + w * 0.12, h + 1.1, z, 9); if (rnd() < 0.7) far.box('plaster', colour, 2.6, 2.3, 2.6, x - w * 0.12, h, z + dz * 0.12); }
  }
  await breathe(); detail.build(scene, { cell: 80 }); await breathe(); far.build(scene, { cell: 240 }); await breathe(); b.build(scene, { cell: 1e6, shadow: false });

  // Where side roads meet the street, so the footpath can stop there.
  const main = roads.filter((r) => r.w === 8.4).flatMap((r) => r.p.map((q) => q.x + ',' + q.y)), gaps = { '-1': [], 1: [] };
  for (const { w, p } of roads) if (w !== 8.4) for (const [end, next] of [[p[0], p[1]], [p.at(-1), p.at(-2)]]) if (Math.abs(end.y) < 5 && Math.abs(end.x) < 220 && main.includes(end.x + ',' + end.y)) gaps[next.y < end.y ? -1 : 1].push([end.x - w / 2 - 0.4, end.x + w / 2 + 0.4]);
  return { rows, gaps, roads, blocked: (x, z) => taken.has(cellOf(x, z)) };
}
