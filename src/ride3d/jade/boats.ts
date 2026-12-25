/** Flat boats on the pond and the moat, each with a ferryman in a big straw hat who stands at the back and poles it along. */
import * as THREE from 'three/webgpu';
import { BLOB, cyl, CYL8, Kit, SLAB } from '../kit';
import { moves } from '../scenery';
import { TALL_M, Weebles } from '../weeble';
import { MOAT } from './land';
import { DARK_WOOD, paperLantern } from './parts';
import type { JadeStage, Move } from './stage';

/** along the boat (its bow at +): how far from its middle, half as wide as it is there, and the heights of its rail and its bottom (m) */
const RIBS: [number, number, number, number][] = [
  [-3.9, 0.42, 1, 0.72],
  [-2.9, 0.74, 0.56, 0.1],
  [-1.2, 0.95, 0.42, -0.12],
  [1.2, 0.95, 0.42, -0.12],
  [2.9, 0.66, 0.62, 0.12],
  [4.3, 0.16, 1.25, 0.95],
];
const DECK_M = 0.16;
/** where the ferryman stands: this far behind the middle, and this high (m) */
const STERN = { z: -2.75, y: 0.42 };
/** they're drawn, and move, while you're this near (m) */
const SEEN_M = 620;

function faces(lines: [number, number, number][][]) {
  const pos: number[] = [];
  for (let i = 0; i + 1 < lines.length; i++)
    for (let j = 0; j + 1 < lines[i].length; j++) pos.push(...lines[i][j], ...lines[i][j + 1], ...lines[i + 1][j], ...lines[i][j + 1], ...lines[i + 1][j + 1], ...lines[i + 1][j]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function sampan(dusk: boolean) {
  const [k, g] = [new Kit(), new Kit()];
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const s of [-1, 1]) {
    k.add(faces(RIBS.map(([z, w, top, low]) => [[s * w, top, z], [s * w * 0.72, low, z], [0, low - 0.04, z]])), '#7a5238');
    k.add(faces(RIBS.map(([z, w, top]) => [[s * (w + 0.05), top + 0.04, z], [s * (w + 0.05), top - 0.09, z], [s * w * 0.9, top + 0.02, z]])), '#a8764c');
  }
  k.add(faces(RIBS.map(([z, w, top]) => [[w, top - DECK_M, z], [-w, top - DECK_M, z]])), '#b98f62');
  const [z, w, top, low] = RIBS[0];
  k.add(faces([[[w, top, z], [w * 0.72, low, z]], [[-w, top, z], [-w * 0.72, low, z]]]), '#6b4632');
  // a roof of woven mats, on hoops
  k.add(new THREE.CylinderGeometry(0.98, 0.98, 2.3, 10, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateZ(0), '#cdb078', { y: 0.62, z: 0.3 });
  for (const at of [-0.85, 0.3, 1.45]) k.add(new THREE.TorusGeometry(1, 0.045, 4, 10, Math.PI), '#7a5a3a', { y: 0.62, z: at });
  k.add(SLAB, '#a8322a', { y: 0.5, z: 0.3, sx: 1.2, sy: 0.12, sz: 1.6 });
  // a lantern over the bow, and the pole in the ferryman's hand
  k.tube(cyl(5), DARK_WOOD, v(0, 0.7, 3.4), v(0, 2, 3.9), 0.07);
  paperLantern(k, g, dusk, 0, 1.98, 3.9, 0.75);
  k.tube(cyl(5), '#b8a05e', v(-0.5, 2.55, -2.35), v(-0.95, -1.4, -3.7), 0.07);
  k.add(BLOB, '#b8a05e', { x: -0.5, y: 2.55, z: -2.35, sx: 0.09, sy: 0.09, sz: 0.09 });
  k.add(CYL8, '#cdb078', { x: 0.35, y: 0.42, z: 2.35, sx: 0.5, sy: 0.36, sz: 0.5 });
  return { k, g };
}

export function buildBoats(stage: JadeStage): Move {
  const { jade, dusk, low } = stage.o;
  const pond = jade.pools[1];
  const v = (p: { x: number; z: number }) => new THREE.Vector2(p.x, p.z);
  /** the moat's two ends, clear of its corners */
  const [a, b] = [v(jade.beside(MOAT.from + 104, MOAT.out)), v(jade.beside(MOAT.to - 34, MOAT.out))];
  const long = a.distanceTo(b);
  const [way, off] = [b.clone().sub(a).divideScalar(long), 4.3];
  const right = new THREE.Vector2(-way.y, way.x);
  const bend = Math.PI * off;
  /** up one side of the moat and back down the other */
  const moat = (s: number, to: THREE.Vector2) => {
    const at = ((s % (2 * (long + bend))) + 2 * (long + bend)) % (2 * (long + bend));
    if (at < long) return to.copy(a).addScaledVector(way, at).addScaledVector(right, off);
    if (at < long + bend) {
      const u = (at - long) / off;
      return to.copy(b).addScaledVector(right, Math.cos(u) * off).addScaledVector(way, Math.sin(u) * off);
    }
    if (at < 2 * long + bend) return to.copy(b).addScaledVector(way, -(at - long - bend)).addScaledVector(right, -off);
    const u = (at - 2 * long - bend) / off;
    return to.copy(a).addScaledVector(right, -Math.cos(u) * off).addScaledVector(way, -Math.sin(u) * off);
  };
  /** round the pond, `r` from its middle */
  const round = (r: number, dir: 1 | -1) => (s: number, to: THREE.Vector2) => to.set(pond.x + Math.cos((dir * s) / r) * r, pond.z + Math.sin((dir * s) / r) * r);
  const lap = 2 * (long + bend);
  const boats = [
    { path: round(37, 1), from: 0, speed: 0.95 },
    { path: round(22, -1), from: 60, speed: 0.8 },
    { path: moat, from: 20, speed: 1 },
    { path: moat, from: lap * 0.42, speed: 1 },
    { path: moat, from: lap * 0.74, speed: 1 },
  ].slice(0, low ? 3 : 5);

  const { k, g } = sampan(dusk);
  const [hull, lamp] = [k.build(stage.solid)!, g.build(dusk ? stage.glow : stage.solid)!];
  const n = boats.length;
  const [hulls, lamps] = [hull, lamp].map((m) => {
    const all = moves(new THREE.InstancedMesh(m.geometry, m.material, n));
    all.frustumCulled = false;
    all.castShadow = m === hull && !low;
    all.receiveShadow = !low && m === hull;
    return all;
  });
  // a ferryman and somebody to take across, two by two
  const crew = new Weebles(Array.from({ length: n * 2 }, (_, i) => (i % 2 ? ['#d98ab0', '#7fa65a', '#e0a84a'][(i >> 1) % 3] : '#3a5878')), 1801, Array.from({ length: n * 2 }, (_, i) => (i % 2 ? 'kimono' : 'ferryman') as 'kimono' | 'ferryman'));
  stage.group.add(hulls, lamps, crew.group);
  const [p, q, m, turn, e, spot] = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Vector3()];
  const row = (t: number) => {
    boats.forEach(({ path, from, speed }, i) => {
      // it goes a little faster with every push
      const s = from + t * speed + Math.sin(t * 1.3 + i) * 0.22;
      path(s - 0.5, p);
      path(s + 0.5, q);
      const ry = Math.atan2(q.x - p.x, q.y - p.y);
      path(s, p);
      const roll = Math.sin(t * 1.3 + i * 2) * 0.035;
      const y = jade.level + 0.06 + Math.sin(t * 0.9 + i) * 0.03;
      m.compose(spot.set(p.x, y, p.y), turn.setFromEuler(e.set(0, ry, roll)), ONE);
      hulls.setMatrixAt(i, m);
      lamps.setMatrixAt(i, m);
      const [sin, cos] = [Math.sin(ry), Math.cos(ry)];
      crew.place(i * 2, p.x + sin * STERN.z, y + STERN.y, p.y + cos * STERN.z, { ry, tall: TALL_M * 1.08, roll: roll * 2, tip: 0.1 + Math.sin(t * 1.3 + i) * 0.13 });
      crew.place(i * 2 + 1, p.x + sin * 2.1, y + 0.32, p.y + cos * 2.1, { ry: ry + Math.sin(t * 0.3 + i) * 0.7, tall: TALL_M * 0.9, roll });
    });
    hulls.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
  };
  row(0);
  const here = { x: (pond.x + a.x + b.x) / 3, z: (pond.z + a.y + b.y) / 3 };
  return (time, x, z) => {
    const near = Math.hypot(here.x - x, here.z - z) < SEEN_M;
    for (const o of [hulls, lamps, crew.group]) o.visible = near;
    if (near) row(time);
  };
}
const ONE = new THREE.Vector3(1, 1, 1);
