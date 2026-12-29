/**
 * The airfield's ground: a mown lawn, the runway and where planes stand, and what's painted on those. All of it is laid on the
 * land as that's drawn (laid.ts), so that nowhere does it float or sink in, from close by or from far off.
 */
import * as THREE from 'three/webgpu';
import { wornPaint } from '../asphalt';
import { cutOut, type Cut } from '../cutout';
import type { Cover, LandPieces } from '../ground';
import { cover as noise } from '../groundCover';
import type { Col } from '../kit';
import { HIGHER_M, Laid, SIZES } from '../laid';
import { onTop } from '../roadSurface';
import { asLand, extend } from '../shaders';
import { slopeOn } from '../slopes';
import type { Stage, StageBase } from '../stage';
import type { TerrainGrid } from '../terrain';
import { abs, attribute, cameraPosition, diffuseColor, distance, dot, exp, float, floor, fract, fwidth, max, min, mix, positionWorld, sin, smoothstep, turned, varying, vec2 } from '../tsl';
import type { Area } from '../lot';
import { APRON, FIELD, RUNWAY, STANDS, TAXIWAYS, TERMINAL_SIDE, type Airfield } from './land';
import { strokesOf } from './strokes';

/** what stands on the apron stands this far over the ground (m); the lawn lies under that, and paint on it */
export const PAVED_UP_M = 0.05;
const [LAWN_UP_M, PAINT_UP_M] = [0.02, 0.06];
/** the lawn's stripes, and the slabs of concrete: how wide (m) */
const [STRIPE_M, SLAB_M] = [2.6, 6];

const ASPHALT = '#63666a';
const CONCRETE = '#b3aea1';
const WHITE = '#ebe8dd';
const YELLOW = '#dfab2a';

/** Mown up and down, every other stripe a little lighter. `uv` says where on the field it is: along it, and out from the road (m). */
const mown = <M extends THREE.Material>(mat: M) =>
  extend(mat, 'mown', {
    colored() {
      const across = varying(attribute('uv', 'vec2')).y.div(STRIPE_M * 2).toVar();
      const pixel = fwidth(across).toVar();
      const light = smoothstep(float(0.5).sub(pixel.mul(1.5).add(0.04)), pixel.mul(1.5).add(0.54), abs(fract(across).sub(0.5)).mul(2));
      diffuseColor.rgb.mulAssign(mix(light, 0.5, smoothstep(0.25, 0.7, pixel)).mul(0.3).add(0.88));
    },
  });

/** Asphalt, or concrete in slabs where `more.x` is 1: grainy up close, weathered in patches, with the black of tires on the runway, where `more.y` is 1. */
const paved = <M extends THREE.Material>(mat: M) =>
  extend(mat, 'paved', {
    colored() {
      const spot = positionWorld;
      const lay = varying(attribute('uv', 'vec2')).toVar();
      const what = varying(attribute('more', 'vec4')).toVar();
      const near = smoothstep(30, 120, distance(spot, cameraPosition)).oneMinus();
      const broad = noise(turned(spot.xz, 0.8, 0.6, -0.6, 0.8).div(23)).toVar();
      const light = float(1).add(broad.a.sub(0.5).mul(0.3)).add(near.mul(0.4).mul(noise(spot.xz.div(2.1)).g.sub(0.5))).toVar();
      // no two slabs are quite the same shade, and there's a dark joint between them
      const on = lay.div(SLAB_M).toVar();
      const dice = fract(sin(dot(floor(on), vec2(12.9898, 78.233))).mul(43758.5453));
      const pixel = fwidth(lay).toVar();
      const wide = max(pixel, 0.06).toVar();
      const joint = smoothstep(vec2(SLAB_M / 2).sub(wide), vec2(SLAB_M / 2), abs(fract(on).sub(0.5)).mul(SLAB_M)).mul(float(0.06).div(wide)).toVar();
      const fine = smoothstep(1, 4, max(pixel.x, pixel.y)).oneMinus();
      light.mulAssign(what.x.mul(dice.sub(0.5).mul(0.11).mul(fine).sub(max(joint.x, joint.y).mul(0.5))).add(1));
      // what has dripped out of engines
      light.mulAssign(what.x.mul(smoothstep(0.6, 0.74, noise(spot.xz.div(9.3)).a)).mul(0.13).oneMinus());
      // black streaks where wheels touch down, to either side of the middle
      const end = min(lay.x.sub(RUNWAY.from), float(RUNWAY.to).sub(lay.x));
      const off = abs(lay.y.sub((RUNWAY.near + RUNWAY.far) / 2)).sub(2).div(1.3).toVar();
      const streaks = noise(vec2(lay.x.div(140), lay.y.div(3.1))).a.mul(1.3);
      light.mulAssign(what.y.mul(smoothstep(24, 48, end)).mul(smoothstep(80, 150, end).oneMinus()).mul(exp(off.mul(off).negate())).mul(streaks).mul(0.5).oneMinus());
      diffuseColor.rgb.mulAssign(light);
    },
  });

type At = [a: number, l: number];

/** Shapes that lie `up` meters over the ground, on whatever is in the layers below. */
class Layer {
  private laid: Laid;
  private slope: ReturnType<typeof slopeOn>;
  private c = new THREE.Color();

  constructor(
    private field: Airfield,
    private grid: TerrainGrid,
    land: LandPieces,
    private up: number,
    private order: number,
  ) {
    this.laid = new Laid(land);
    this.slope = slopeOn(grid);
  }

  /** a convex shape, by its corners: along the field, and out from the road */
  shape(corners: At[], color: Col, more?: number[]) {
    const { field, grid, up, order } = this;
    const thing = {};
    this.c.set(color);
    const key = (q: Cut) => Math.round((q.x - grid.minX) * 50) * 2 ** 22 + Math.round((q.z - grid.minZ) * 50);
    for (const n of SIZES)
      cutOut(grid, corners.map(([a, l]) => field.at(a, l)), n, (cuts, i, j) => {
        const shape = this.laid.shape(i, j, n);
        if (!shape) return;
        const all = cuts.map((q) =>
          shape.corner(thing, key(q), () => {
            const [{ a, l }, { x, z }] = [field.on(q.x, q.z), this.slope(q.x, q.z)];
            shape.put([q.x, q.y + up + (n - 1) * HIGHER_M * order, q.z], this.c, [-x, 1, -z], [a, l], more);
          }),
        );
        for (let k = 2; k < all.length; k++) shape.of.push(all[0], all[k - 1], all[k]);
      });
  }

  rect({ from, to, near, far }: Area, color: Col, more?: number[]) {
    this.shape([[from, near], [to, near], [to, far], [from, far]], color, more);
  }

  /** a line so wide from one spot to the next */
  line(at: At[], wide: number, color: Col) {
    for (let i = 1; i < at.length; i++) {
      const [[a0, l0], [a1, l1]] = [at[i - 1], at[i]];
      const long = Math.hypot(a1 - a0, l1 - l0);
      const [u, v] = [((l0 - l1) / long) * (wide / 2), ((a1 - a0) / long) * (wide / 2)];
      this.shape([[a0 - u, l0 - v], [a1 - u, l1 - v], [a1 + u, l1 + v], [a0 + u, l0 + v]], color);
    }
  }

  showOn(stage: Stage<StageBase>, mat: THREE.Material) {
    for (const mesh of this.laid.meshes(asLand(mat))) stage.put(mesh, { casts: false });
  }
}

/** A quarter of a circle from one spot to another, round the corner (a, l) between them. */
const round = ([a0, l0]: At, [a, l]: At, [a1, l1]: At): At[] =>
  Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    const [p, q, r] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
    return [a0 * p + a * q + a1 * r, l0 * p + l * q + l1 * r];
  });

function paintRunway(p: Layer) {
  const { from, to, near, far } = RUNWAY;
  const mid = (near + far) / 2;
  const bar = (a0: number, a1: number, l: number, wide: number) => p.rect({ from: Math.min(a0, a1), to: Math.max(a0, a1), near: l - wide / 2, far: l + wide / 2 }, WHITE);
  for (const l of [near + 0.9, far - 0.9]) bar(from + 2, to - 2, l, 0.45);
  for (let a = from + 44; a < to - 50; a += 19) bar(a, a + 11, mid, 0.55);
  for (const [end, on, name] of [[from, 1, '13'], [to, -1, '31']] as const) {
    // bars across the end, its number, to be read as you come in over it, and where to touch down
    for (let i = 0; i < 8; i++) bar(end + on * 4, end + on * 16, mid + (i - 3.5) * 1.95 + Math.sign(i - 3.5) * 0.4, 1.1);
    const high = 9;
    const at = (u: number, v: number): At => [end + on * (24.5 + v * high), mid + on * u * high];
    for (const [[v0, l0, r0], [v1, l1, r1]] of strokesOf(name)) p.shape([at(l0, v0), at(r0, v0), at(r1, v1), at(l1, v1)], WHITE);
    for (const l of [-4.6, 4.6]) bar(end + on * 62, end + on * 76, mid + l, 1.9);
  }
}

/** the lane behind the planes, from one way to the runway to the other (m from the road), and how far before a corner its line begins to turn */
const LANE_L = 67;
const TURN_M = 7;

function paintApron(p: Layer) {
  const [one, other] = TAXIWAYS.map((t) => (t.from + t.to) / 2);
  const end = RUNWAY.near + 5;
  p.line([[one, end], ...round([one, LANE_L + TURN_M], [one, LANE_L], [one + TURN_M, LANE_L]), ...round([other - TURN_M, LANE_L], [other, LANE_L], [other, LANE_L + TURN_M]), [other, end]], 0.3, YELLOW);
  // where to stop before the runway
  for (const { from, to } of TAXIWAYS) for (const l of [80, 80.7]) p.rect({ from: from + 0.6, to: to - 0.6, near: l, far: l + 0.3 }, YELLOW);
  // from the lane to where each plane stands, and a bar across under its wheels
  for (const [kind, { a, l, way }] of Object.entries(STANDS)) {
    if (kind === 'glider') continue;
    const back: At = [-Math.cos(way), Math.sin(way)];
    const far = (LANE_L - l) / back[1];
    const at = (m: number, aside = 0): At => [a + back[0] * m - back[1] * aside, l + back[1] * m + back[0] * aside];
    p.line([at(0), at(far)], 0.2, YELLOW);
    const half = kind === 'airliner' ? 4 : 1.7;
    p.line([at(0, -half), at(0, half)], 0.2, YELLOW);
  }
  // the edge people keep behind
  p.rect({ from: APRON.from + 0.8, to: APRON.to - 0.8, near: APRON.near + 0.8, far: APRON.near + 1 }, WHITE);
}

export interface PavementOpts {
  field: Airfield;
  /** the ground as it's drawn, how that's cut up (ground.ts), and what it's covered with */
  grid: TerrainGrid;
  land: LandPieces;
  cover: Cover;
}

export function buildPavement(stage: Stage<StageBase>, { field, grid, land, cover }: PavementOpts) {
  const [lawn, paving, paint] = [LAWN_UP_M, PAVED_UP_M, PAINT_UP_M].map((up, i) => new Layer(field, grid, land, up, 1 + i * 0.25));
  lawn.rect({ ...FIELD, near: FIELD.near + 1 }, '#ffffff');
  paving.rect(RUNWAY, ASPHALT, [0, 1, 0, 0]);
  for (const t of TAXIWAYS) paving.rect(t, ASPHALT, [0, 0, 0, 0]);
  for (const area of [APRON, TERMINAL_SIDE]) paving.rect(area, CONCRETE, [1, 0, 0, 0]);
  paintRunway(paint);
  paintApron(paint);
  lawn.showOn(stage, cover.on(mown(new THREE.MeshLambertMaterial({ flatShading: true, ...onTop(1) }))));
  paving.showOn(stage, paved(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...onTop(2) })));
  paint.showOn(stage, wornPaint(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...onTop(3) })));
}
