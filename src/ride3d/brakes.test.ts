import * as THREE from 'three/webgpu';
import { defaultCosmetics, lookOf, SLOTS, type Gear } from '../game/look';
import { bikeGeometry } from './bikeGeometry';
import { BRAKES } from './brakes';
import { RiderModel } from './rider';

const frames = SLOTS.frame.options.map((o) => o.id) as Gear['frame'][];
/** one of each shape: the others are the same in other colors, or with thin plates of light within them */
const wheels: Gear['wheels'][] = ['box', 'deep', 'blades', 'five', 'bolt'];
const CELLS_PER_M = 1000;
/** how many cells off the middle there can be, to either side */
const SIDE = 100;

/**
 * What a thing takes up round an axle when it's turned once: cells of a millimeter, by how far they are from the axle
 * and off the middle of the bike. What shares none with a wheel is clear of it however the wheel stands. Only what's
 * between the two distances `near` and `far` (m) matters.
 */
function swept(things: THREE.Object3D[], axle: THREE.Vector3, near: number, far: number) {
  const cells = new Uint8Array(1000 * SIDE * 2);
  const [a, b, c] = Array.from({ length: 3 }, () => new THREE.Vector3());
  for (const o of things) {
    const g = (o as THREE.Mesh).geometry;
    const at = (g?.index ? g.toNonIndexed() : g)?.getAttribute('position');
    for (let i = 0; i < (at?.count ?? 0); i += 3) {
      [a, b, c].forEach((x, k) => x.fromBufferAttribute(at, i + k).sub(axle).multiplyScalar(CELLS_PER_M));
      // rows from the corner opposite the shortest side: most are long and thin
      const [tip, l, r] = [[a, b, c], [b, c, a], [c, a, b]].sort((p, q) => p[1].distanceTo(p[2]) - q[1].distanceTo(q[2]))[0];
      const size = Math.max(tip.distanceTo(l), tip.distanceTo(r));
      const out = [a, b, c].map((p) => Math.hypot(p.y, p.z));
      if (Math.max(...out) < near * CELLS_PER_M || Math.min(...out) - size > far * CELLS_PER_M) continue;
      const rows = Math.ceil(size * 1.1);
      const wide = l.distanceTo(r) * 1.1;
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        const n = Math.max(1, Math.ceil(wide * t));
        for (let k = 0; k <= n; k++) {
          const s = k / n;
          const x = tip.x + (l.x + (r.x - l.x) * s - tip.x) * t;
          const y = tip.y + (l.y + (r.y - l.y) * s - tip.y) * t;
          const z = tip.z + (l.z + (r.z - l.z) * s - tip.z) * t;
          cells[Math.round(Math.sqrt(y * y + z * z)) * SIDE * 2 + Math.round(x) + SIDE] = 1;
        }
      }
    }
  }
  return cells;
}
/** the first place that both take up: how far from the axle, and off the middle (mm) */
const shared = (a: Uint8Array, b: Uint8Array) => {
  const i = a.findIndex((x, i) => x > 0 && b[i] > 0);
  return i < 0 ? null : [Math.floor(i / (SIDE * 2)), (i % (SIDE * 2)) - SIDE];
};

/** its wheels, and all that keeps still, each still in pieces of its own */
const parts = (gear: Partial<Gear>) => {
  const rider = new RiderModel({ ...lookOf({ ...defaultCosmetics(), kitColor: '#c0392b' }, 12), ...gear }, true);
  const { raised, wheels } = rider as unknown as { raised: THREE.Object3D; wheels: THREE.Object3D[] };
  return { wheels, still: raised.children.filter((o) => (o as THREE.Mesh).isMesh && !(o as THREE.Mesh).geometry.hasAttribute('joint')) };
};

it.each(frames.filter((f) => BRAKES[f] !== 'none'))('keeps every kind of wheel clear of the brakes and what holds them on the %s bike', (frame) => {
  const { rear, front } = bikeGeometry(frame);
  const discs = BRAKES[frame] === 'disc';
  const [near, far] = discs ? [0.03, 0.1] : [0.29, 0.45];
  const standing = [rear, front].map((axle) => swept(parts({ frame }).still, axle, near, far));
  // the chain lies on the sprockets, on the right
  if (discs) for (const cells of standing) cells.forEach((_, i) => i % (SIDE * 2) < SIDE && (cells[i] = 0));
  expect(standing.every((cells) => cells.includes(1))).toBe(true);
  expect(swept(parts({ frame }).wheels[0].children, new THREE.Vector3(), near, far)).toContain(1);
  for (const kind of wheels)
    for (const disc of ['off', 'on'] as const) {
      const both = parts({ frame, wheels: kind, tanWalls: 'on', rearDisc: disc, frontDisc: disc }).wheels;
      expect([kind, disc, ...both.map((wheel, i) => shared(swept(wheel.children, new THREE.Vector3(), near, far), standing[i]))]).toEqual([kind, disc, null, null]);
    }
});
