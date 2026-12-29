/**
 * What grows on Hollowbrook's plots (patchwork.ts), further from the road than you'd make out single plants: each is as
 * high as its crop, and cut out of the ground as that's drawn (cutout.ts). You look between its rows where they run away
 * from you, so that they open up and close again as you ride past. Hay has been mown up and down, and lies there in bales.
 */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import { clad, SPAN_M } from './coverings';
import { cutOut, inFrom, sidesOf, type Cut } from './cutout';
import type { Levels } from './farParts';
import type { LandPiece, LandPieces } from './ground';
import { Kit, rng } from './kit';
import type { Plot, PlotCrop } from './patchwork';
import { bale } from './roadside';
import { asLand, extend } from './shaders';
import { forgetful, packed } from './slim';
import { slopeOn } from './slopes';
import type { Stage, StageBase } from './stage';
import type { Steps } from './steps';
import type { TerrainGrid } from './terrain';
import { abs, attribute, cameraPosition, cameraViewMatrix, diffuseColor, dot, float, floor, fract, fwidth, length, max, mix, normalize, positionWorld, select, sin, smoothstep, sqrt, varying, vec3, vec4, type Val } from './tsl';

interface Look {
  /** how high it stands (m) */
  high: number;
  /** it's somewhere between these two all over the plot */
  tops: [string, string];
  sides: string;
  /** from one row to the next (m), and how much of that is the gap; or from one mown stripe to the next, where every other one is lighter */
  every: number;
  gap: number;
  mown?: boolean;
  /** how dark it is in there, at most 1 */
  dark: number;
}
const LOOKS: Record<PlotCrop, Look> = {
  maize: { high: 1.75, tops: ['#527f34', '#76933f'], sides: '#4d7f38', every: 1.8, gap: 0.46, dark: 1 },
  beans: { high: 0.7, tops: ['#cfae42', '#b4ac48'], sides: '#a39c42', every: 1.7, gap: 0.5, dark: 0.95 },
  // sown so close that all you see is where the tractor goes
  barley: { high: 0.75, tops: ['#dfc274', '#d0ae60'], sides: '#b9964a', every: 9, gap: 0.09, dark: 0.7 },
  hay: { high: 0.24, tops: ['#8eae50', '#a3b95c'], sides: '#8aa64e', every: 10, gap: 0.5, mown: true, dark: 1 },
  plowed: { high: 0.14, tops: ['#84603f', '#775639'], sides: '#6a4c33', every: 1.6, gap: 0.5, dark: 0.75 },
};

/** the sizes of the ground's squares, as many times as wide as they are up close, that anything is drawn on: the next is 5 km off (ground.ts) */
const SIZES = [1, 2, 4];
/** near the road a plot's edge is rounded off over so much, down to so much of its height (m) */
const EDGE = { wide: 0.5, high: 0.62, within: 70 };
/** what's lower than this has no sides, but slopes down into the ground, so far (m), and in larger squares the same goes for what's that much higher */
const SIDES_FROM_M = 0.5;
const UNDER_M = 0.1;
/** nobody sees the back of what's further from the road than this (m) */
const BACK_WITHIN_M = 70;
/** how much darker the sides are at the ground */
const BELOW = 0.68;
/** its plants stand out from the sides one more than the other: the light on top of them comes down by up to this much of their height, and it's this dark between them */
const RAGGED = { down: 0.42, light: 0.62, dark: 0.42 };
/** drawn in larger squares, from far off, it stands higher by this for each time they're wider: or how near it is to the ground would be too fine to tell there (m) */
const HIGHER_M = 0.12;
/** a plot bends with the road, but for this much near it (m), and in larger squares or this far from it that much more; in lengths of no more than this (m) */
const BOW = { off: 0.3, by: 40, longest: 120 };
/** one bale for so much hay (m²), and how large they are (m) */
const BALE_M2 = 1100;
const BALE_R = 0.95;

/** what the gaps between rows and the darker of the mown stripes do to the color of the crop */
const [DARK, DARKER_HAY] = [vec3(0.42, 0.38, 0.36), vec3(0.86, 0.91, 0.82)];
/** what an attribute `rows` is about */
const [TOP, MOWN, SIDE] = [0, 1, 2];

/** 0…1, at random from one to the next and gradually in between; all of it the same once it's too fine to see */
const uneven = (x: Val): Val => {
  const at = floor(x).toVar();
  const chance = (n: Val) => fract(sin(n.mul(12.9898)).mul(43758.5453));
  return mix(mix(chance(at), chance(at.add(1)), smoothstep(0, 1, fract(x))), 0.5, smoothstep(0.3, 0.8, fwidth(x)));
};

/**
 * Rows, as each corner says in `rows`. On top: how many of them it is along; what they are, and how much of each is a gap;
 * and which way they run in the world, times how dark that is. At the side: how far along it (m); that it is one; how far
 * the light on top comes down it, and how far from the top it is (m).
 */
const rowed = <M extends THREE.Material>(mat: M) =>
  extend(mat, 'rowed', {
    faces: () => normalize(cameraViewMatrix.mul(vec4(normalize(varying(attribute('facing', 'vec4')).xyz), 0)).xyz),
    colored() {
      const row: Val = varying(attribute('rows', 'vec4')).toVar();
      const lit = smoothstep(0.1, -0.1, row.w.sub(uneven(row.x.mul(1.3)).mul(row.z)));
      const plants = float(1).sub(uneven(row.x.mul(2.3).add(row.w)).mul(RAGGED.dark)).mul(lit.mul(RAGGED.light).add(1));
      const facing = normalize(varying(attribute('facing', 'vec4')).xyz).toVar();
      const to = normalize(cameraPosition.sub(positionWorld)).toVar();
      const up = max(dot(to, facing), 0).toVar();
      const along = normalize(to.sub(facing.mul(up))).toVar();
      const dark = length(row.zw).toVar();
      // how steeply you look down into them, for the way they run: across them you see only their tops
      const across = abs(along.x.mul(row.w).sub(along.z.mul(row.z))).div(max(dark, 0.01));
      const open = smoothstep(0.1, 1.1, up.div(sqrt(max(float(1).sub(up.mul(up)), 0.001))).div(across.add(0.06)));
      const what = floor(row.y).toVar();
      const mown = what.equal(MOWN).toVar();
      const share = fract(row.y).toVar();
      const pixel = fwidth(row.x).toVar();
      const off = abs(fract(row.x).sub(0.5)).mul(2);
      const soft = max(pixel.mul(1.5), select(mown, 0.05, 0.16));
      const gap = smoothstep(share.oneMinus().sub(soft), share.oneMinus().add(soft), off);
      // too fine to tell apart, they're all one shade
      const much = mix(gap, share, smoothstep(0.35, 0.9, pixel)).mul(dark).mul(select(mown, 1, open));
      diffuseColor.rgb.mulAssign(select(what.equal(SIDE), vec3(plants), mix(vec3(1), select(mown, DARKER_HAY, DARK), much)));
    },
  });

/** a shape as it's put together, of one plot after another */
class Shape {
  at: number[] = [];
  color: number[] = [];
  facing: number[] = [];
  uv: number[] = [];
  rows: number[] = [];
  of: number[] = [];
  private plot?: Plot;
  private had = new Map<number, number>();

  /** The corner known by that number: if this plot has none yet, `add` puts one in. */
  corner(p: Plot, key: number, add: () => void) {
    if (p !== this.plot) [this.plot, this.had] = [p, new Map()];
    let n = this.had.get(key);
    if (n === undefined) {
      this.had.set(key, (n = this.at.length / 3));
      add();
    }
    return n;
  }

  put([x, y, z]: number[], c: THREE.Color, facing: number[], uv: number[], rows: number[]) {
    const long = Math.hypot(...facing);
    this.at.push(x, y, z);
    this.color.push(c.r, c.g, c.b);
    this.facing.push(...facing.map((k) => Math.round((k / long) * 127)), 0);
    this.uv.push(...uv);
    this.rows.push(...rows);
  }
}

/** What grows on a piece of the land: a shape for each of its levels, in one mesh that's drawn as the land is. */
function drawnAs({ levels, ball }: LandPiece, shapes: Shape[], mat: THREE.Material) {
  const corners = shapes.reduce((n, s) => n + s.at.length / 3, 0);
  const all = (k: 'at' | 'color' | 'uv' | 'rows', size: number) => {
    const to = new Float32Array(corners * size);
    shapes.reduce((n, s) => (to.set(s[k], n), n + s[k].length), 0);
    return to;
  };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(all('at', 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(packed(all('color', 3)), 4, true));
  g.setAttribute('facing', new THREE.BufferAttribute(new Int8Array(shapes.flatMap((s) => s.facing)), 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(all('uv', 2), 2));
  g.setAttribute('rows', new THREE.BufferAttribute(all('rows', 4), 4));
  const of = new Uint32Array(shapes.reduce((n, s) => n + s.of.length, 0));
  let [start, first] = [0, 0];
  const own: Levels = levels.map(({ error, from }, k) => {
    const { of: those, at } = shapes[k];
    those.forEach((n, i) => (of[start + i] = n + first));
    const level = { start, count: those.length, error, from };
    [start, first] = [start + those.length, first + at.length / 3];
    return level;
  });
  g.setIndex(new THREE.BufferAttribute(corners > 65_535 ? of : new Uint16Array(of), 1));
  g.boundingSphere = ball.clone();
  g.setDrawRange(own.at(-1)!.start, own.at(-1)!.count);
  forgetful(g);
  const mesh = new THREE.Mesh(g, mat);
  Object.assign(mesh.userData, { levels: own, onLand: true });
  return mesh;
}

/** a corner of a part of a plot: so far along the road and from it, and as much of the crop's height as it has there */
type Corner = [d: number, l: number, up: number];
interface Part {
  /** along the side by the road, and back along the other */
  corners: [Corner, Corner, Corner, Corner];
  /** which of its sides are the plot's own, as bits (cutout.ts) */
  own: number;
}

/** A plot in parts, each between straight lines: `ds` is where they meet along the road. `edge`: they're rounded off, to so much of its height. */
function partsOf(p: Plot, near: number, ds: number[], edge?: number): Part[] {
  const w = edge === undefined ? 0 : EDGE.wide;
  const [l0, l1, e] = [near + w, p.far - w, edge ?? 1];
  const parts = ds.slice(1).flatMap((to, i): Part[] => {
    const from = ds[i];
    const [first, last] = [!i, i === ds.length - 2];
    const middle: Part = { corners: [[from, l0, 1], [to, l0, 1], [to, l1, 1], [from, l1, 1]], own: w ? 0 : 5 | (last ? 2 : 0) | (first ? 8 : 0) };
    if (!w) return [middle];
    const [f, t] = [first ? p.from : from, last ? p.to : to];
    return [middle, { corners: [[f, near, e], [t, near, e], [to, l0, 1], [from, l0, 1]], own: 1 }, { corners: [[from, l1, 1], [to, l1, 1], [t, p.far, e], [f, p.far, e]], own: 4 }];
  });
  const [a, b] = [p.from + w, p.to - w];
  if (w) parts.push({ corners: [[p.from, near, e], [a, l0, 1], [a, l1, 1], [p.from, p.far, e]], own: 8 }, { corners: [[b, l0, 1], [p.to, near, e], [p.to, p.far, e], [b, l1, 1]], own: 2 });
  return parts;
}

/** 0…1, slowly changing from place to place, and quite at random */
const blotch = (x: number, z: number) => 0.5 + 0.25 * (Math.sin(x * 0.071 + Math.sin(z * 0.043) * 1.7) + Math.sin(z * 0.083 + Math.sin(x * 0.037) * 2.1));
const chance = (x: number, z: number) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

export interface CroplandOpts {
  plots: Plot[];
  /** the ground as it's drawn, and how that's cut up (ground.ts) */
  grid: TerrainGrid;
  land: LandPieces;
  /** how far from the road what's drawn here of a plot begins: there may be rows of plants in front of it (farmland.ts) */
  from: (p: Plot) => number;
}

/** What grows on all of them. */
export function* buildCropland(stage: Stage<StageBase>, { plots, grid, land, from }: CroplandOpts): Steps {
  // on low graphics there's no telling the rows apart
  const mat = asLand(stage.o.low ? new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }) : rowed(clad('leaves')));
  const pieces = new Map<LandPiece, Shape[]>();
  const grow = growing(stage.o.route, grid, plots, (i, j, n) => {
    const piece = land.at(i, j)!;
    const shapes = pieces.get(piece) ?? piece.levels.map(() => new Shape());
    pieces.set(piece, shapes);
    return shapes[piece.levels.findIndex((l) => l.n === n)];
  });
  for (const [k, p] of plots.entries()) {
    if (k % 8 === 0) yield;
    for (const n of SIZES) grow(p, from(p), n);
  }
  for (const [piece, shapes] of pieces) {
    yield;
    stage.put(drawnAs(piece, shapes, mat), { casts: false });
  }
  const one = new Kit();
  bale(one, 0, 0, 0, 0, BALE_R);
  stage.many(one, plots.flatMap((p) => (p.crop === 'hay' ? balesOn(stage, p) : [])));
}

/** Has a plot grow, from so far from the road on, on the ground drawn in squares `n` times as wide: `shapeFor` says what that's part of there. */
function growing(route: Route, grid: TerrainGrid, plots: Plot[], shapeFor: (i: number, j: number, n: number) => Shape | undefined) {
  const slope = slopeOn(grid);
  const at = (p: Plot, d: number, l: number) => {
    const q = routeAt(route, d);
    return { x: q.x - q.dz * l * p.side, z: q.z + q.dx * l * p.side };
  };
  /** where lines from one to the next stay near enough to what runs along the road */
  const straight = (p: Plot, a: number, b: number, most: number): number[] => {
    const mid = (a + b) / 2;
    const off = (l: number) => {
      const [s, m, e] = [a, mid, b].map((d) => at(p, d, l));
      return Math.hypot(m.x - (s.x + e.x) / 2, m.z - (s.z + e.z) / 2);
    };
    return b - a > BOW.longest || Math.max(off(p.near), off(p.far)) > most ? [...straight(p, a, mid, most), ...straight(p, mid, b, most).slice(1)] : [a, b];
  };
  // strips lie side by side, and what's at least as high hides the side of the other
  const strip = (p: Plot, l: number) => `${p.side} ${p.from} ${p.to} ${l}`;
  const [behind, before] = [new Map(plots.map((p) => [strip(p, p.near), p])), new Map(plots.map((p) => [strip(p, p.far), p]))];
  const hides = (p: Plot, o?: Plot) => !!o && LOOKS[o.crop].high >= LOOKS[p.crop].high;
  const c = new THREE.Color();

  return (p: Plot, near: number, n: number) => {
    const look = LOOKS[p.crop];
    const [deep, light, sides] = [...look.tops, look.sides].map((color) => new THREE.Color(color));
    const sided = look.high > SIDES_FROM_M * n;
    const shown = sided ? 15 & ~(hides(p, before.get(strip(p, p.near))) ? 1 : 0) & ~(near > BACK_WITHIN_M || hides(p, behind.get(strip(p, p.far))) ? 4 : 0) : 0;
    const rounded = n === 1 && near < EDGE.within;
    const w = rounded ? EDGE.wide : 0;
    const edge = rounded ? (sided ? EDGE.high : -UNDER_M / look.high) : undefined;
    const ds = straight(p, p.from + w, p.to - w, BOW.off * n * Math.max(1, near / BOW.by));
    for (const { corners, own } of partsOf(p, near, ds, edge)) {
      const spots = corners.map(([d, l]) => at(p, d, l));
      const ways = corners.map(([d]) => routeAt(route, d));
      const lines = sidesOf(spots);
      /** where in it that is, how high, and which way the road goes there */
      const within = (q: Cut) => {
        // how far it is from each side says where between them it is
        const [f0, f1, f2, f3] = lines.map((s) => Math.max(0, inFrom(s, q.x, q.z)));
        const [s, t] = [f3 / (f3 + f1 || 1), f0 / (f0 + f2 || 1)];
        const of = (v: (k: number) => number) => (v(0) * (1 - s) + v(1) * s) * (1 - t) + (v(3) * (1 - s) + v(2) * s) * t;
        const up = of((k) => corners[k][2]);
        return {
          d: of((k) => corners[k][0]),
          l: of((k) => corners[k][1]),
          edge: up < 1,
          top: q.y + look.high * (up < 1 ? up * (0.86 + 0.28 * chance(q.x, q.z)) : 1) + (n - 1) * HIGHER_M,
          way: [of((k) => ways[k].dx), of((k) => ways[k].dz)],
        };
      };
      cutOut(grid, spots, n, (cuts, i, j) => {
        const shape = shapeFor(i, j, n);
        if (!shape) return;
        // to 2 cm, and nine corners may be there: one of the top, and an upper and a lower one of each side
        const key = (q: Cut) => (Math.round((q.x - grid.minX) * 50) * 2 ** 22 + Math.round((q.z - grid.minZ) * 50)) * 9;
        const tops = cuts.map((q) =>
          shape.corner(p, key(q), () => {
            const { d, l, edge, top, way } = within(q);
            const { x, z } = slope(q.x, q.z);
            const facing = [-x, 1, -z];
            // round the edge it turns outward
            if (edge) lines.forEach((s, k) => own & q.on & (1 << k) && ([facing[0], facing[2]] = [facing[0] - s.ix, facing[2] - s.iz]));
            c.copy(deep).lerp(light, blotch(q.x, q.z)).multiplyScalar(0.95 + chance(q.z, q.x) * 0.1);
            // and has no rows there, where they'd be a line of dashes
            const dark = edge ? 0 : look.dark;
            const [along, wx, wz] = p.along ? [l, way[0], way[1]] : [d, -way[1], way[0]];
            shape.put([q.x, top, q.z], c, facing, [d / SPAN_M, l / SPAN_M], [along / look.every, (look.mown ? MOWN : TOP) + look.gap, wx * dark, wz * dark]);
          }),
        );
        for (let k = 2; k < tops.length; k++) shape.of.push(tops[0], tops[k - 1], tops[k]);
        if (!(shown & own)) return;
        cuts.forEach((a, m) => {
          const b = cuts[(m + 1) % cuts.length];
          const k = [0, 1, 2, 3].find((k) => shown & own & a.on & b.on & (1 << k));
          if (k === undefined) return;
          const [a1, a0, b1, b0] = [a, b].flatMap((q) =>
            [true, false].map((upper) =>
              shape.corner(p, key(q) + 1 + k * 2 + (upper ? 0 : 1), () => {
                const { d, l, top } = within(q);
                const [run, y] = [k % 2 ? l : d, upper ? top : q.y - UNDER_M];
                shape.put([q.x, y, q.z], c.copy(sides).multiplyScalar(upper ? 1 : BELOW), [-lines[k].ix, 0.25, -lines[k].iz], [run / SPAN_M, (y - q.y) / SPAN_M], [run, SIDE, look.high * RAGGED.down, top - y]);
              }),
            ),
          );
          shape.of.push(a1, a0, b0, a1, b0, b1);
        });
      });
    }
  };
}

/** Bales in rows where the hay was, but for some that have been fetched already. */
function balesOn({ o: { route, ground } }: Stage<StageBase>, p: Plot) {
  const rand = rng(p.seed + 5);
  const [long, deep] = [p.to - p.from, p.far - p.near];
  const rows = Math.max(1, Math.round(deep / 26));
  const each = Math.max(1, Math.round((long * deep) / BALE_M2 / rows));
  return Array.from({ length: rows * each }, (_, n) => {
    const [i, j] = [n % each, Math.floor(n / each)];
    const [d, l] = [p.from + (long * (i + 0.25 + rand() * 0.5)) / each, p.near + (deep * (j + 0.35 + rand() * 0.3)) / rows];
    if (rand() < 0.22 || Math.min(d - p.from, p.to - d, l - p.near, p.far - l) < 2) return [];
    const q = routeAt(route, d);
    const [x, z] = [q.x - q.dz * l * p.side, q.z + q.dx * l * p.side];
    return [new THREE.Matrix4().makeRotationY(Math.atan2(q.dx, q.dz) + (rand() - 0.5) * 0.7).setPosition(x, ground(x, z) + LOOKS.hay.high * 0.5, z)];
  }).flat();
}
