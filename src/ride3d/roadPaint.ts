/**
 * Your ride, painted on the road.
 *
 * - Ahead of you: climbs and descents in the colors of their gradient, with arrows on the climbs. Flat road is left as it
 *   is, so there's only something to see when there's something coming. The road is all but bare by your wheels and the color builds
 *   up further on, where it tells you something you can't feel yet.
 * - Along both edges: a workout's steps to come.
 * - Behind your wheel: a block for each power zone, which light up as you push harder. The one to aim for is outlined.
 *
 * Everything is in one mesh, laid out afresh each frame.
 */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import type { CameraMode } from '../settings';
import { ZONES } from '../game/zones';
import { AHEAD_M, isFlat, type GradeSeg, type GuideSeg } from './guide';
import { onTop, PAINT_M, ROAD_UP_M, warps } from './roadSurface';

/** how strong the paint is, 0…1 */
const STRENGTH = 0.3;
/** the paint reaches this far from the middle of the road, just inside the white lines, and lies this high (m) */
const HALF_M = 3.05;
const LIFT_M = ROAD_UP_M + PAINT_M.ride;
/** where flat road turns into a climb or descent, the paint comes in over this distance (m) */
const LEAD_M = 16;
/** the steps' stripes along the edges are this wide (m) */
const EDGE_M = 0.55;
/** pieces no longer than this follow the road round a bend (m) */
const PIECE_M = 4;
/** an arrow every this many meters on climbs of 2% and up, out to where they'd run together; how long, how wide to each side and how thick (m) */
const ARROW = { every: 12, to: 170, grade: 2, long: 4, half: 1.83, thick: 0.17 };
/** the blocks start this far behind the rider and reach this far to each side (m) */
const BLOCKS = { back: 1.45, half: 1.25 };
/** from one block to the next, in each view: they all fit between you and the camera (m) */
const BLOCK_M: Record<CameraMode, number> = { flow: 1.02, low: 0.42, heli: 1.5 };
/** the blocks follow your power this quickly (s) */
const EASE_SEC = 0.25;
const MAX_QUADS = 1500;

const ramp = (x: number, from: number, to: number) => Math.min(1, Math.max(0, (x - from) / (to - from)));

/** How strongly the gradient is painted `ahead` meters in front of the rider, before STRENGTH: next to nothing by your wheels. */
const build = (ahead: number) => 0.12 + 1.23 * ramp(ahead, 8, 78);
/** everything starts just in front of the wheel, and ends before the end of what's known */
const fade = (ahead: number) => ramp(ahead, 2, 8) * ramp(AHEAD_M - ahead, 0, 120);
/** a workout's stripes come in from beside the rider's front wheel */
const stripeAt = (ahead: number) => ramp(ahead, 0, 14) * ramp(AHEAD_M - ahead, 0, 120);
export const tintAt = (ahead: number) => STRENGTH * build(ahead) * fade(ahead);
const arrowAt = (ahead: number) => (STRENGTH * 1.4 + 0.15) * Math.min(1, build(ahead) + 0.3) * ramp(ahead, 8, 16) * ramp(ARROW.to - ahead, 0, 30);

/** a block for each zone, the hardest two in one */
const BLOCK_ZONES = ZONES.slice(0, 6);
const BLOCK_TO = [...BLOCK_ZONES.map((z) => z.maxPct / 100)];

/** How many blocks are lit at a fraction of FTP: 2.5 is two and a half. */
export function blocksLit(frac: number): number {
  let from = 0;
  for (let i = 0; i < BLOCK_TO.length; i++) {
    if (frac < BLOCK_TO[i]) return i + Math.max(0, frac - from) / (BLOCK_TO[i] - from);
    from = BLOCK_TO[i];
  }
  return BLOCK_TO.length;
}

/** Which block a target is in. */
export const blockOf = (frac: number) => Math.min(BLOCK_TO.length - 1, Math.floor(blocksLit(frac)));

export interface PaintState {
  /** the rider's distance (m) */
  d: number;
  grades: GradeSeg[];
  /** a workout's steps to come, along the edges */
  guide: GuideSeg[];
  /** the power to ride at now, as a fraction of FTP, if there is one */
  target: number | null;
  /** power as a fraction of FTP; null when there's no ride on */
  powerFrac: number | null;
  camera: CameraMode;
}

export class RoadPaint {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private pos = new THREE.BufferAttribute(new Float32Array(MAX_QUADS * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private col = new THREE.BufferAttribute(new Float32Array(MAX_QUADS * 4 * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private quads = 0;
  private power = 0;
  private colors = new Map<string, THREE.Color>();
  private light = new Map<string, number[]>();
  private road: THREE.Color;

  constructor(
    public route: Route,
    roadColor: string,
  ) {
    const idx = new Uint16Array(MAX_QUADS * 6);
    for (let i = 0; i < MAX_QUADS; i++) idx.set([0, 1, 2, 1, 3, 2].map((k) => i * 4 + k), i * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos).setAttribute('color', this.col).setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    // drawn on top of the road's own lines
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, ...onTop(3) });
    // the fourth part of its colors is how much of it shows (shaders.ts)
    mat.userData.trueAlpha = true;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    // under everything else you can see through
    this.mesh.renderOrder = -1;
    this.road = new THREE.Color(roadColor);
  }

  /** `inLight`: is it mixed with the road as light (the effects' buffer), rather than as colors on the screen? */
  update(dt: number, s: PaintState, inLight: boolean) {
    this.quads = 0;
    const { d } = s;
    s.grades.forEach((g, i) => {
      if (isFlat(g.grade)) return;
      const bare = (o?: GradeSeg) => !!o && isFlat(o.grade);
      const [first, last] = [bare(s.grades[i - 1]), bare(s.grades[i + 1])];
      const lead = (m: number) => (first ? ramp(m - g.fromM, 0, LEAD_M) : 1) * (last ? ramp(g.toM - m, 0, LEAD_M) : 1);
      this.strip(d, g.fromM, g.toM, -HALF_M, HALF_M, g.color, (ahead) => tintAt(ahead) * lead(d + ahead), inLight);
      if (g.grade < ARROW.grade) return;
      for (let m = Math.ceil(g.fromM / ARROW.every) * ARROW.every; m < Math.min(g.toM, d + ARROW.to); m += ARROW.every) this.arrow(m, arrowAt(m - d) * lead(m), inLight);
    });
    for (const g of s.guide) for (const l of [-HALF_M, HALF_M - EDGE_M]) this.strip(d, g.fromM, g.toM, l, l + EDGE_M, g.color, stripeAt, inLight, 0);

    if (s.powerFrac == null) this.power = 0;
    else {
      this.power += (s.powerFrac - this.power) * (1 - Math.exp(-dt / EASE_SEC));
      this.blocks(d, s.target, BLOCK_M[s.camera], inLight);
    }
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, this.quads * 6);
    for (const a of [this.pos, this.col]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.quads * 4 * a.itemSize);
      a.needsUpdate = true;
    }
  }

  private blocks(d: number, target: number | null, long: number, inLight: boolean) {
    const lit = blocksLit(this.power);
    const { back, half } = BLOCKS;
    BLOCK_ZONES.forEach((z, i) => {
      const from = d - back - i * long;
      const to = from - long * 0.78;
      this.quad(from, to, -half, half, '#120c1e', 0.27, 0.27, inLight);
      this.quad(from, to, -half, half, z.color, 0.12, 0.12, inLight);
      const share = Math.min(1, Math.max(0, lit - i));
      if (share > 0) this.quad(from, from + (to - from) * share, -half, half, z.color, STRENGTH * 1.7, STRENGTH * 1.7, inLight);
    });
    if (target == null) return;
    const from = d - back - blockOf(target) * long;
    const to = from - long * 0.78;
    const w = Math.min(0.09, long * 0.11);
    this.quad(from + w, from, -half - w, half + w, '#ffffff', 1, 1, inLight);
    this.quad(to, to - w, -half - w, half + w, '#ffffff', 1, 1, inLight);
    for (const l of [-half - w, half]) this.quad(from, to, l, l + w, '#ffffff', 1, 1, inLight);
  }

  /** A strip along the road, as strong as `at` says so far ahead of the rider, from `near` meters in front of them. */
  private strip(d: number, from: number, to: number, l0: number, l1: number, color: string, at: (ahead: number) => number, inLight: boolean, near = 2) {
    // the pieces' ends stay put on the road as you ride
    const { stepM } = this.route;
    const piece = stepM / Math.ceil(stepM / PIECE_M);
    const end = Math.min(to, d + AHEAD_M);
    for (let m = Math.max(from, d + near); m < end - 0.001; ) {
      const next = Math.min(end, (Math.floor(m / piece + 1e-4) + 1) * piece);
      const [a, b] = [at(m - d), at(next - d)];
      if (warps(this.route, m, next, l1 - l0)) {
        const mid = (l0 + l1) / 2;
        this.quad(m, next, l0, mid, color, a, b, inLight);
        this.quad(m, next, mid, l1, color, a, b, inLight);
      } else this.quad(m, next, l0, l1, color, a, b, inLight);
      m = next;
    }
  }

  private arrow(m: number, a: number, inLight: boolean) {
    if (a <= 0) return;
    const { long, half, thick } = ARROW;
    // along the road, a line this much on the slant is this much thicker
    const deep = thick * Math.hypot(1, long / half);
    for (const l of [-half, half]) this.corners([[m, l], [m + long, 0], [m + deep, l], [m + long + deep, 0]], '#ffffff', a, a, inLight);
  }

  private quad(d0: number, d1: number, l0: number, l1: number, color: string, a0: number, a1: number, inLight: boolean) {
    this.corners([[d0, l0], [d1, l0], [d0, l1], [d1, l1]], color, a0, a1, inLight);
  }

  /** Four corners, each a distance along the road and to its right; the 1st and 3rd are as strong as `a0`, the others `a1`. */
  private corners(at: [number, number][], color: string, a0: number, a1: number, inLight: boolean) {
    if (this.quads === MAX_QUADS) return;
    let c = this.colors.get(color);
    if (!c) this.colors.set(color, (c = new THREE.Color(color)));
    const [b0, b1] = inLight ? [this.asLight(color, a0), this.asLight(color, a1)] : [a0, a1];
    at.forEach(([d, l], k) => {
      const p = routeAt(this.route, d);
      const i = this.quads * 4 + k;
      this.pos.setXYZ(i, p.x - p.dz * l, p.y + LIFT_M, p.z + p.dx * l);
      this.col.setXYZW(i, c.r, c.g, c.b, k % 2 ? b1 : b0);
    });
    this.quads++;
  }

  /** The strength that looks the same when it's mixed as light: thin paint comes out much stronger there. */
  private asLight(color: string, a: number) {
    let table = this.light.get(color);
    if (!table) this.light.set(color, (table = lightTable(this.road, new THREE.Color(color))));
    const at = Math.min(1, Math.max(0, a)) * TABLE;
    const i = Math.min(TABLE - 1, Math.floor(at));
    return table[i] + (table[i + 1] - table[i]) * (at - i);
  }
}

const TABLE = 64;

/** For paint of color `c` on the road, at each of TABLE + 1 strengths as mixed on the screen: how strong is that as light? */
function lightTable(road: THREE.Color, c: THREE.Color) {
  const [from, to] = [road.toArray(), c.toArray()];
  const [r, k] = [road.clone().convertLinearToSRGB(), c.clone().convertLinearToSRGB()];
  const len = from.reduce((sum, x, i) => sum + (to[i] - x) ** 2, 0);
  return Array.from({ length: TABLE + 1 }, (_, n) => {
    const mixed = r.clone().lerp(k, n / TABLE).convertSRGBToLinear().toArray();
    return len ? from.reduce((sum, x, i) => sum + (mixed[i] - x) * (to[i] - x), 0) / len : n / TABLE;
  });
}
