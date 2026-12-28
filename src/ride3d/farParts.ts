/**
 * Buildings and other landmarks, simpler the farther off they are. Each is one mesh, merged from parts (kit.ts) with the
 * largest first, so to leave out what's too small to see, only the first so many need drawing. Nothing is modeled twice, and
 * the parts go one size at a time, when they're about a pixel big, so there's no moment when a whole house changes. How
 * many it is gets worked out where they're recorded (scenery.ts).
 *
 * A town has houses behind houses, and lighting a wall only to paint over it takes as long as lighting one you see. So
 * before anything else the largest parts, walls and roofs, are drawn without color, only for how far off they are: then
 * the graphics card can pass over what's behind them.
 */
import * as THREE from 'three/webgpu';

/** sizes go up by this much from one step to the next, from the smallest (m) */
const STEP = 1.15;
const SMALLEST_M = 0.03;
export const STEPS = 44;
export const LOG = Math.log(STEP);
/** the step for parts this big, and the least they may be there */
export const stepFor = (size: number) => Math.floor(Math.log(Math.max(size, 1e-6) / SMALLEST_M) / LOG);
/** a size at that step, well clear of the next */
export const sizeAt = (step: number) => SMALLEST_M * STEP ** (step + 0.5);

/** Where to stop drawing: after vertex `ends[i]`, to leave out the parts smaller than step i. */
export type Ends = Uint32Array;

/** A part's size, as the side of a square that covers as much of the view, on average over the ways it can face (m): `at` has its corners, and `of` which of them each triangle has. */
export function sizeOf(at: ArrayLike<number>, of?: ArrayLike<number>) {
  const n = of?.length ?? at.length / 3;
  let area = 0;
  for (let i = 0; i + 2 < n; i += 3) {
    // written out: this is asked of every triangle there is
    const a = (of ? of[i] : i) * 3;
    const b = (of ? of[i + 1] : i + 1) * 3;
    const c = (of ? of[i + 2] : i + 2) * 3;
    const ax = at[b] - at[a];
    const ay = at[b + 1] - at[a + 1];
    const az = at[b + 2] - at[a + 2];
    const bx = at[c] - at[a];
    const by = at[c + 1] - at[a + 1];
    const bz = at[c + 2] - at[a + 2];
    const x = ay * bz - az * by;
    const y = az * bx - ax * bz;
    const z = ax * by - ay * bx;
    area += Math.hypot(x, y, z) / 2;
  }
  // a closed shape shows a quarter of its surface
  return Math.sqrt(area / 4);
}

/** Puts parts in order, the largest first, and says where each size ends. */
export function largestFirst(geos: THREE.BufferGeometry[]): { geos: THREE.BufferGeometry[]; ends: Ends } {
  const parts = geos.map((g) => ({ g, size: sizeOf(g.getAttribute('position').array), count: g.getAttribute('position').count })).sort((a, b) => b.size - a.size);
  return { geos: parts.map((p) => p.g), ends: endsOf(parts) };
}

/** Where each size ends, in parts with the largest first. */
export function endsOf(parts: { size: number; count: number }[]): Ends {
  const ends = new Uint32Array(STEPS);
  let [n, i] = [0, 0];
  for (let s = STEPS - 1; s >= 0; s--) {
    const least = SMALLEST_M * STEP ** s;
    while (i < parts.length && parts[i].size >= least) n += parts[i++].count;
    ends[s] = n;
  }
  return ends;
}

/** Where to stop drawing to leave out parts smaller than `size`; undefined to draw them all. */
export function endFor(ends: Ends, size: number): number | undefined {
  const step = Math.min(STEPS - 1, stepFor(size));
  return step < 0 ? undefined : ends[step];
}

const sizes = new WeakMap<THREE.BufferGeometry, number>();
/** How big a shape is, as a part's size (sizeOf). */
export function shapeSize(g: THREE.BufferGeometry) {
  let size = sizes.get(g);
  if (size === undefined) sizes.set(g, (size = sizeOf(g.getAttribute('position').array, g.index?.array)));
  return size;
}
/** How big one of a shape drawn many times is, the largest of them, as a part's size (sizeOf). */
export function itemSize(many: THREE.InstancedMesh) {
  const { geometry, count } = many;
  const size = shapeSize(geometry);
  const m = new THREE.Matrix4();
  let scale = 0;
  // some of them say enough
  for (let i = 0; i < count; i += Math.ceil(count / 64)) {
    many.getMatrixAt(i, m);
    scale = Math.max(scale, m.getMaxScaleOnAxis());
  }
  return size * scale * many.matrixWorld.getMaxScaleOnAxis();
}

/**
 * The same ground in squares of several sizes, the largest first: which of its corners to draw for each, how far off its shape
 * is from the real one (m), and how near it may be drawn (m), as its light and shade change with it.
 */
export type Levels = { start: number; count: number; error: number; from: number }[];
/** a level may be this far off, in pixels */
const OFF_PX = 0.7;

/** Which level will do at a distance, counting from 1. The last one always does. */
export function levelFor(levels: Levels, away: number, least: number) {
  const i = levels.findIndex((l) => away >= l.from && l.error <= away * least * OFF_PX);
  return i < 0 ? levels.length : i + 1;
}

/** Parts have to look this many times as big as the smallest drawn to be worth drawing first, and nearer than this (m) */
export const BIG = 40;
export const FIRST_M = 400;

export const solid = (o: THREE.Object3D) => {
  const { material: m, isInstancedMesh } = o as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  return !!m?.isMeshLambertMaterial && !isInstancedMesh && !m.transparent && !m.alphaTest;
};
