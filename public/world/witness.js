// What customers say, drawn over the street: a parcel above every home whose delivery failed.
import * as THREE from '/vendor/three.module.js';
import { parcel } from './actors.js';

export const CAME = 0x12a066, NEVER = 0xffa51f;
/** Position along the street and an answer. Made up, and the page says so: they are not what these households said. */
const HOMES = [[-90, 1], [-34, 1], [3, 1], [18, 0], [47, 0], [61, 0], [74, 0], [100, 1], [122, 1]];
const ACROSS = [[-86, 1], [-52, 1], [-35, 0], [-18, 1], [-1, 1], [16, 1], [33, 0], [48, 0], [73, 1], [91, 1]];

export function answers(scene, still, rows) {
  const group = new THREE.Group(), beams = [CAME, NEVER].map((color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 })), marks = [];
  const pole = new THREE.CylinderGeometry(0.16, 0.16, 1, 10).translate(0, 0.5, 0), cap = new THREE.SphereGeometry(1.25, 24, 16), ring = new THREE.TorusGeometry(1.35, 0.32, 12, 28);
  for (const [list, north] of [[HOMES, true], [ACROSS, false]]) for (const [want, came] of list) {
    const { x, z, top: roof } = rows.filter((r) => r.north === north).reduce((a, r) => (Math.abs(r.x - want) < Math.abs(a.x - want) ? r : a));
    const m = new THREE.Group(), mat = beams[came ? 0 : 1], stem = new THREE.Mesh(pole, mat), box = parcel(1.7); m.position.set(x, roof + 0.2, z); stem.scale.y = came ? 4 : 7;
    // Shape carries the answer as well as colour: a solid ball for "they came", an empty ring for "nobody came".
    const head = new THREE.Mesh(came ? cap : ring, mat); head.position.y = stem.scale.y + 1.2; box.position.y = head.position.y + 2.5; m.add(stem, head, box); group.add(m); marks.push({ m, box, delay: (x + 90) / 200 });
  }
  group.visible = false; scene.add(group); let want = 0, t = 0;
  return {
    show(on) { want = on ? 1 : 0; if (still) t = want; if (on) group.visible = true; },
    update(dt, clock) {
      t = Math.max(0, Math.min(1, t + (want ? dt / 1.8 : -dt / 0.5))); group.visible = t > 0; if (!group.visible) return;
      for (const { m, box, delay } of marks) { const k = Math.max(0.001, Math.min(1, t * 1.9 - delay * 0.9)); m.scale.setScalar(k * (2 - k)); if (!still) box.rotation.y = clock * 0.5 + delay * 9; }
    },
  };
}
