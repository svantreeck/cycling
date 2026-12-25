/**
 * Buildings and other landmarks, simpler the farther off they are. Each is one mesh, merged from parts (kit.ts) with the
 * largest first, so to leave out what's too small to see, only the first so many need drawing. Nothing is modeled twice, and
 * the parts go one size at a time, when they're about a pixel big, so there's no moment when a whole house changes.
 *
 * A town has houses behind houses, and lighting a wall only to paint over it takes as long as lighting one you see. So
 * before anything else the largest parts, walls and roofs, are drawn without color, only for how far off they are: then
 * the graphics card can pass over what's behind them.
 */
import * as THREE from 'three/webgpu';

/** sizes go up by this much from one step to the next, from the smallest (m) */
const STEP = 1.15;
const SMALLEST_M = 0.03;
const STEPS = 44;
const LOG = Math.log(STEP);
/** the step for parts this big, and the least they may be there */
const stepFor = (size: number) => Math.floor(Math.log(Math.max(size, 1e-6) / SMALLEST_M) / LOG);

/** Where to stop drawing: after vertex `ends[i]`, to leave out the parts smaller than step i. */
export type Ends = Uint32Array;

/** a part's size, as the side of a square that covers as much of the view, on average over the ways it can face (m) */
export function sizeOf(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position').array;
  let area = 0;
  for (let i = 0; i + 8 < p.length; i += 9) {
    const [ax, ay, az] = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]];
    const [bx, by, bz] = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    area += Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2;
  }
  // a closed shape shows a quarter of its surface
  return Math.sqrt(area / 4);
}

/** Puts parts in order, the largest first, and says where each size ends. */
export function largestFirst(geos: THREE.BufferGeometry[]): { geos: THREE.BufferGeometry[]; ends: Ends } {
  const parts = geos.map((g) => ({ g, size: sizeOf(g) })).sort((a, b) => b.size - a.size);
  const ends = new Uint32Array(STEPS);
  let [n, i] = [0, 0];
  for (let s = STEPS - 1; s >= 0; s--) {
    const least = SMALLEST_M * STEP ** s;
    while (i < parts.length && parts[i].size >= least) n += parts[i++].g.getAttribute('position').count;
    ends[s] = n;
  }
  return { geos: parts.map((p) => p.g), ends };
}

/** Where to stop drawing to leave out parts smaller than `size`; undefined to draw them all. */
export function endFor(ends: Ends, size: number): number | undefined {
  const step = Math.min(STEPS - 1, stepFor(size));
  return step < 0 ? undefined : ends[step];
}

/** Parts have to look this many times as big as the smallest drawn to be worth drawing first, and nearer than this (m) */
export const BIG = 40;
export const FIRST_M = 400;
/** What's drawn first is on this layer: only a camera that sees it bothers. */
export const FIRST_LAYER = 6;

export const solid = (o: THREE.Object3D) => {
  const { material: m, isInstancedMesh } = o as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  return !!m?.isMeshLambertMaterial && !isInstancedMesh && !m.transparent && !m.alphaTest;
};

/** Everything in a scene that can be drawn without its smallest parts. */
export class FarParts {
  private all: { mesh: THREE.Mesh; ends: Ends; ball: THREE.Sphere; scale: number; count: number; lit: boolean; first?: THREE.Mesh }[] = [];
  private at = new THREE.Vector3();
  // a little further off than the real thing, which then always passes for being in front
  private depths = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide].map((side) => new THREE.MeshBasicMaterial({ colorWrite: false, fog: false, side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }));

  /** `hides`: draw the largest parts first? */
  constructor(private hides = false) {}

  /** a mesh's shape without its color, to draw first */
  private firstOf(mesh: THREE.Mesh) {
    const g = new THREE.BufferGeometry().setAttribute('position', mesh.geometry.getAttribute('position'));
    g.boundingSphere = mesh.geometry.boundingSphere;
    const first = new THREE.Mesh(g, this.depths.find((d) => d.side === (mesh.material as THREE.Material).side));
    first.renderOrder = -1;
    first.matrixAutoUpdate = false;
    first.layers.set(FIRST_LAYER);
    mesh.add(first);
    return first;
  }

  /** Take in what's been added to `o`, once it's in its place. */
  add(o: THREE.Object3D) {
    const found: THREE.Mesh[] = [];
    o.traverse((x) => {
      if (x.userData.ends && !(x as THREE.InstancedMesh).isInstancedMesh) found.push(x as THREE.Mesh);
    });
    for (const mesh of found) {
      const hides = this.hides && solid(mesh);
      this.all.push({ mesh, ends: mesh.userData.ends as Ends, ball: mesh.geometry.boundingSphere!, scale: 1, count: mesh.geometry.getAttribute('position').count, lit: !!(mesh.material as THREE.MeshBasicMaterial).isMeshBasicMaterial, first: hides ? this.firstOf(mesh) : undefined });
    }
    o.updateMatrixWorld();
    for (const a of this.all) a.scale = a.mesh.matrixWorld.getMaxScaleOnAxis();
  }

  /**
   * Leave out what looks smaller than `least`: a size (m) for each meter it's away. Meshes left with nothing aren't drawn
   * at all. Lamps and lit windows show up however small they are, so they may have a limit of their own.
   */
  update(from: THREE.Vector3, least: number, leastLit = least) {
    for (const { mesh, ends, ball, scale, count, lit, first } of this.all) {
      const away = Math.max(0, this.at.copy(ball.center).applyMatrix4(mesh.matrixWorld).distanceTo(from) - ball.radius * scale);
      const upTo = (size: number) => endFor(ends, size / scale) ?? count;
      const drawn = upTo(away * (lit ? leastLit : least));
      mesh.geometry.setDrawRange(0, drawn);
      // on no layer at all when there's nothing left of it, as three.js would still get ready to draw it
      mesh.layers.mask = drawn ? 1 : 0;
      if (!first) continue;
      // up close, whatever is as big as it would have to be a few meters away
      const big = away < FIRST_M ? upTo(Math.max(away, 10) * least * BIG) : 0;
      first.geometry.setDrawRange(0, big);
      first.visible = big > 0;
    }
  }

  dispose() {
    for (const d of this.depths) d.dispose();
  }
}
