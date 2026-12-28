/** The land a scene stands on, as it's drawn: what it's covered with, and its shapes. */
import * as THREE from 'three/webgpu';
import type { Route } from '../game/routes';
import { withRock } from './cliffs';
import type { Levels } from './farParts';
import { groundCover, tones, type Blend, type GroundKind } from './groundCover';
import { CHARACTER, type SceneLook } from './looks';
import { shoreline } from './meadow';
import { extend } from './shaders';
import { forgetful, welded } from './slim';
import { mountainside } from './snowline';
import type { Steps } from './steps';
import { FINE, gridHeightAt, LANDS, smooth, splitAcross, type Terrain, type TerrainGrid } from './terrain';
import { diffuseColor, positionWorld } from './tsl';
import type { Clock } from './water';

/** What a route's ground is covered with, which on an alpine one turns bare, then snowy, higher up. */
export class Cover {
  /** does it change with height, from forest to snow (looks.ts)? */
  readonly alpine: boolean;

  /** `blend` is for several lands at once, and `route` then the one that goes up the mountain */
  constructor(
    private route: Route,
    private look: SceneLook,
    private lakeY?: number,
    private blend?: Blend,
    /** for the water lapping at its shores */
    private clock: Clock = { value: 0 },
  ) {
    this.alpine = CHARACTER[route.land].alpine;
  }
  /** has it shores? */
  get shore() {
    return !this.alpine || !!this.blend;
  }

  on<M extends THREE.Material>(mat: M, kind?: GroundKind): M {
    const { minY, maxY } = this.route;
    const covered = groundCover(this.alpine ? mountainside(mat, minY, maxY, this.blend) : mat, this.look, minY, kind, this.blend);
    return kind?.of === 'own' || (this.alpine && !kind) ? withRock(covered) : covered;
  }

  /** the same for the finer ground by water and on steep places */
  banks(mat: THREE.MeshLambertMaterial) {
    return this.on(this.shore ? shoreline(mat, this.clock) : mat, { of: 'own', lakeY: this.lakeY });
  }

  /** the plain it all stands on */
  plain() {
    const mat = new THREE.MeshLambertMaterial({ color: this.look.plain });
    if (!this.blend) return mat;
    return extend(mat, 'plain', { colored: () => diffuseColor.rgb.assign(tones(this.look, this.blend, positionWorld).color('plain')) });
  }

  /** Tell a verge, or whatever else is laid on the ground, what more its cover needs to know. */
  dress(g: THREE.BufferGeometry) {
    if (this.alpine) g.setAttribute('steep', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count), 1));
  }
}

export interface LandOpts {
  terrain: Terrain;
  grid: TerrainGrid;
  cover: Cover;
  /** do shadows fall on it? */
  shaded: boolean;
  show: (...things: THREE.Object3D[]) => void;
}

/** the finer ground is rock where it's this steep (the up part of its normal), and in the gorge a little sooner */
const STEEP = 0.72;
const STEEP_IN_GORGE = 0.8;
/** the lush grass beside water */
const LUSH = '#4f9a45';

/** the ground's squares, this many times as wide, and drawn from this many of their own widths away */
const COARSER = [8, 4, 2];
const COARSE_FROM = 40;
/** the finer ground's cells in squares of so many of their quarters, but for those where that would be more than so far off (m) */
const COARSER_BANKS: [quarters: number, off: number][] = [[FINE, 0.5], [FINE, 0.2], [FINE / 2, 0.08]];

/**
 * The corners of a piece of ground of `w` by `h` points, `step` m apart, in squares of each size (farParts.ts). Where there's
 * finer ground instead (`gap`), the squares round it stay small.
 */
export function squaresOf(w: number, h: number, step: number, high: (i: number, j: number) => number, gap: (i: number, j: number) => boolean) {
  const idx: number[] = [];
  const levels: Levels = [];
  for (const n of [...COARSER, 1]) {
    const start = idx.length;
    let error = 0;
    const square = (i: number, j: number, n: number) => {
      const [i1, j1] = [Math.min(w - 1, i + n), Math.min(h - 1, j + n)];
      idx.push(j * w + i, j1 * w + i, j * w + i1, j * w + i1, j1 * w + i, j1 * w + i1);
      for (let b = j; n > 1 && b <= j1; b++)
        for (let a = i; a <= i1; a++) {
          const [u, v] = [(a - i) / (i1 - i), (b - j) / (j1 - j)];
          const flat = u + v <= 1 ? high(i, j) * (1 - u - v) + high(i1, j) * u + high(i, j1) * v : high(i1, j1) * (u + v - 1) + high(i, j1) * (1 - u) + high(i1, j) * (1 - v);
          error = Math.max(error, Math.abs(high(a, b) - flat));
        }
    };
    for (let j = 0; j < h - 1; j += n)
      for (let i = 0; i < w - 1; i += n) {
        const all: [number, number][] = [];
        for (let b = j; b < Math.min(h - 1, j + n); b++) for (let a = i; a < Math.min(w - 1, i + n); a++) if (!gap(a, b)) all.push([a, b]);
        if (all.length === (Math.min(h - 1, j + n) - j) * (Math.min(w - 1, i + n) - i)) square(i, j, n);
        else for (const [a, b] of all) square(a, b, 1);
      }
    levels.push({ start, count: idx.length - start, error, from: n > 1 ? n * step * COARSE_FROM : 0 });
  }
  // round a gap the squares stay small, and a coarser level may have more of them
  return { idx, levels: levels.filter((l, k) => levels.slice(k + 1).every((finer) => finer.count > l.count)) };
}

/** The land itself, and the plain beyond it. */
export function* buildLand({ terrain: tr, grid, cover, shaded, show }: LandOpts): Steps {
  const { cols, rows, heights, step: STEP } = grid;
  const mat = cover.on(new THREE.MeshLambertMaterial({ flatShading: true }));
  /** the ground's height at a point of the grid, or the nearest to it */
  const high = (i: number, j: number) => heights[Math.max(0, Math.min(rows - 1, j)) * cols + Math.max(0, Math.min(cols - 1, i))];
  const TILE = 48;
  // pieces without a gap are all cut up alike, so those of a size share the list of their triangles
  const lists = new Map<string, THREE.BufferAttribute>();
  for (let tj = 0; tj < rows - 1; tj += TILE)
    for (let ti = 0; ti < cols - 1; ti += TILE) {
      yield;
      const w = Math.min(TILE, cols - 1 - ti) + 1;
      const h = Math.min(TILE, rows - 1 - tj) + 1;
      const pos = new Float32Array(w * h * 3);
      const steep = cover.alpine ? new Float32Array(w * h) : null;
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          pos.set([tr.minX + (ti + i) * STEP, heights[(tj + j) * cols + ti + i], tr.minZ + (tj + j) * STEP], (j * w + i) * 3);
          if (steep) steep[j * w + i] = Math.hypot(high(ti + i + 1, tj + j) - high(ti + i - 1, tj + j), high(ti + i, tj + j + 1) - high(ti + i, tj + j - 1)) / (2 * STEP);
        }
      const { idx, levels } = squaresOf(w, h, STEP, (i, j) => pos[(j * w + i) * 3 + 1], (i, j) => grid.fine.has((tj + j) * cols + ti + i));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (steep) g.setAttribute('steep', new THREE.BufferAttribute(steep, 1));
      g.computeBoundingSphere();
      const whole = levels.at(-1)!.count === (w - 1) * (h - 1) * 6;
      const list = whole ? `${w} ${h}` : `${ti},${tj}`;
      g.setIndex(lists.get(list) ?? idx);
      lists.set(list, g.index!);
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = shaded;
      mesh.userData.levels = levels;
      forgetful(g);
      show(mesh);
    }
  if (grid.fine.size) yield* buildBanks({ terrain: tr, grid, cover, shaded, show });
  // the plain beyond, so the distance never shows a gap
  const plain = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), cover.plain());
  plain.rotation.x = -Math.PI / 2;
  plain.position.set((tr.minX + tr.maxX) / 2, tr.plainY - 0.5, (tr.minZ + tr.maxZ) / 2);
  show(plain);
}

/** a finer cell is drawn as this many corners, each of its quarters as two triangles, row by row */
const EACH = FINE * FINE * 6;
/** Is the quarter (a, b) of a cell with those heights split the other way? */
const isAcross = (hs: Float32Array, a: number, b: number) => {
  const h = (i: number, j: number) => hs[(b + j) * (FINE + 1) + a + i];
  return splitAcross(h(0, 0), h(1, 0), h(0, 1), h(1, 1));
};
/** Its two triangles, as the corners of the cell. */
export function quarterOf(hs: Float32Array, a: number, b: number): [number, number][] {
  const [here, along, up, far]: [number, number][] = [[a, b], [a + 1, b], [a, b + 1], [a + 1, b + 1]];
  return isAcross(hs, a, b) ? [here, up, far, here, far, along] : [here, up, along, along, up, far];
}
/** Which of a cell's corners are those of one square of `n` by `n` quarters from (a, b) on, as two triangles. */
function squareOf(hs: Float32Array, a: number, b: number, n: number) {
  const at = (i: number, j: number) => (j * FINE + i) * 6;
  const [c, d] = [a + n - 1, b + n - 1];
  const [here, up, along, far] = [at(a, b), at(a, d) + 1, at(c, b) + (isAcross(hs, c, b) ? 5 : 2), at(c, d) + (isAcross(hs, c, d) ? 2 : 5)];
  return [here, up, along, along, up, far];
}

/**
 * The corners of finer cells in fewer, larger squares, for from further off, and last as they are (farParts.ts): `cells` is
 * the heights of each (TerrainGrid), and `of` which corner each of its EACH is. A cell where a size would be too far off is
 * drawn in smaller ones.
 */
export function banksOf(cells: Float32Array[], of: ArrayLike<number>, step: number) {
  const idx: number[] = [];
  const levels: Levels = [];
  const high = (hs: Float32Array, a: number, b: number) => hs[b * (FINE + 1) + a];
  /** how far off the shape of a cell is in squares of n quarters (m) */
  const errorOf = (hs: Float32Array, n: number) => {
    let error = 0;
    for (let b = 0; b <= FINE; b++)
      for (let a = 0; a <= FINE; a++) {
        const [i, j] = [a, b].map((x) => Math.min(FINE - n, Math.floor(x / n) * n));
        const [u, v] = [(a - i) / n, (b - j) / n];
        const flat = u + v <= 1 ? high(hs, i, j) * (1 - u - v) + high(hs, i + n, j) * u + high(hs, i, j + n) * v : high(hs, i + n, j + n) * (u + v - 1) + high(hs, i, j + n) * (1 - u) + high(hs, i + n, j) * (1 - v);
        error = Math.max(error, Math.abs(high(hs, a, b) - flat));
      }
    return error;
  };
  const errors = new Map([FINE, FINE / 2].map((n) => [n, cells.map((hs) => errorOf(hs, n))]));
  for (const [most, off] of COARSER_BANKS) {
    const start = idx.length;
    let error = 0;
    cells.forEach((hs, k) => {
      let n = most;
      while (n > 1 && errors.get(n)![k] > off) n /= 2;
      if (n > 1) error = Math.max(error, errors.get(n)![k]);
      if (n > 1) for (let b = 0; b < FINE; b += n) for (let a = 0; a < FINE; a += n) for (const c of squareOf(hs, a, b, n)) idx.push(of[k * EACH + c]);
      else for (let c = 0; c < EACH; c++) idx.push(of[k * EACH + c]);
    });
    levels.push({ start, count: idx.length - start, error, from: ((most * step) / FINE) * COARSE_FROM });
  }
  const start = idx.length;
  for (let c = 0; c < cells.length * EACH; c++) idx.push(of[c]);
  levels.push({ start, count: idx.length - start, error: 0, from: 0 });
  return { idx, levels: levels.filter((l, k) => levels.slice(k + 1).every((finer) => finer.count > l.count)) };
}

/** How the ground slopes at the corners of a finer cell: up per meter along x and z, on average round each, and how level it is there: 1 level, 0 sheer. */
export function slopesOf(g: TerrainGrid, cell: number) {
  const [ci, cj] = [cell % g.cols, Math.floor(cell / g.cols)];
  const own = g.fine.get(cell)!;
  const past = (k: number) => (k < 0 ? -1 : k > FINE ? 1 : 0);
  const high = (a: number, b: number) => {
    const [i, j] = [past(a), past(b)];
    const hs = i || j ? g.fine.get(cell + j * g.cols + i) : own;
    return hs ? hs[(b - j * FINE) * (FINE + 1) + a - i * FINE] : gridHeightAt(g, g.minX + (ci + a / FINE) * g.step, g.minZ + (cj + b / FINE) * g.step);
  };
  const by = FINE / g.step;
  return (a: number, b: number) => {
    const here = high(a, b);
    const [x0, x1, z0, z1] = [here - high(a - 1, b), high(a + 1, b) - here, here - high(a, b - 1), high(a, b + 1) - here].map((up) => up * by);
    const flat = (x: number, z: number) => 1 / Math.hypot(x, 1, z);
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, level: (flat(x0, z0) + flat(x0, z1) + flat(x1, z0) + flat(x1, z1)) / 4 };
  };
}

/** the four corners of a quarter of a finer cell, and how many a cell's quarters have between them */
const QUARTER = [[0, 0], [1, 0], [0, 1], [1, 1]];
const CORNERS = FINE * FINE * QUARTER.length;
/** where the nearest water isn't the same all over a quarter, as at the falls, their heights differ by more than this (m) */
const APART_M = 1;
const byte = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 127);

/**
 * The finer ground along a river or a lake, or on a mountain's steep places: covered like the rest, but for the lush
 * grass beside the water, bare rock on cliffs, and sand. All of it goes by what the corners say about themselves, which
 * runs on from one triangle to the next (groundCover.ts, cliffs.ts), as the shore and the bed go by their height
 * (meadow.ts, shoreline).
 */
function* buildBanks({ terrain: tr, grid: g, cover, shaded, show }: LandOpts): Steps {
  const mat = cover.banks(new THREE.MeshLambertMaterial({ color: LUSH, flatShading: true }));
  const { lake } = tr;
  // in squares that the graphics card can skip when out of view, or draw more coarsely from far off
  const LOT = 24;
  const lotOf = (cell: number) => Math.floor(cell / g.cols / LOT) * g.cols + Math.floor((cell % g.cols) / LOT);
  const sizes = new Map<number, number>();
  for (const cell of g.fine.keys()) sizes.set(lotOf(cell), (sizes.get(lotOf(cell)) ?? 0) + CORNERS);
  const lots = new Map([...sizes].map(([lot, n]) => [lot, { cells: [] as Float32Array[], pos: new Float32Array(n * 3), facing: new Int8Array(n * 4), own: new Uint8Array(n * 4), above: new Float32Array(n), steep: new Float32Array(n) }]));
  for (const [cell, hs] of g.fine) {
    yield;
    const [ci, cj] = [cell % g.cols, Math.floor(cell / g.cols)];
    const lot = lots.get(lotOf(cell))!;
    let k = lot.cells.length * CORNERS;
    lot.cells.push(hs);
    const spot = (a: number, b: number) => [g.minX + (ci + a / FINE) * g.step, g.minZ + (cj + b / FINE) * g.step] as const;
    // only the mountain's crags are bare
    const crags = cover.alpine && !!tr.ember && tr.sharesAt(...spot(FINE / 2, FINE / 2))[LANDS.indexOf('emberwood')] > 0;
    const slope = slopesOf(g, cell);
    const corners = Array.from({ length: (FINE + 1) ** 2 }, (_, i) => {
      const [a, b] = [i % (FINE + 1), Math.floor(i / (FINE + 1))];
      const [x, z] = spot(a, b);
      const water = tr.water(x, z);
      const up = slope(a, b);
      const long = Math.hypot(up.x, 1, up.z);
      return {
        at: [x, hs[i], z],
        water: water?.level,
        // which way it faces, and by how much it's too steep for grass
        facing: [-up.x / long, 1 / long, -up.z / long, 2 * ((tr.ember?.isGorge(x, z, 6) ? STEEP_IN_GORGE : STEEP) - up.level)].map(byte),
        // lush grass, and sand
        own: [water && !lake?.isCliff(x, z) ? 166 * (1 - smooth((water.edge - 8) / 9)) : 0, lake?.isSand(x, z) ? 255 : 0, 0, 0],
        steep: crags ? Math.min(10, Math.hypot(up.x, up.z)) : 0,
      };
    });
    for (let b = 0; b < FINE; b++)
      for (let a = 0; a < FINE; a++) {
        const four = QUARTER.map(([i, j]) => corners[(b + j) * (FINE + 1) + a + i]);
        const levels = four.map((c) => c.water ?? Infinity);
        const one = Math.max(...levels) - Math.min(...levels) > APART_M ? tr.water(...spot(a + 0.5, b + 0.5)) : undefined;
        for (const c of four) {
          const level = one === undefined ? c.water : one?.level;
          lot.pos.set(c.at, k * 3);
          lot.facing.set(c.facing, k * 4);
          lot.own.set(c.own, k * 4);
          lot.above[k] = level === undefined ? 9 : c.at[1] - level;
          lot.steep[k++] = c.steep;
        }
      }
  }
  for (const { cells, pos, facing, own, above, steep } of lots.values()) {
    yield;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('facing', new THREE.BufferAttribute(facing, 4, true));
    geo.setAttribute('own', new THREE.BufferAttribute(own, 4, true));
    if (cover.alpine) geo.setAttribute('steep', new THREE.BufferAttribute(steep, 1));
    if (cover.shore) geo.setAttribute('above', new THREE.BufferAttribute(above, 1));
    const one = welded(geo, true);
    const which = one.index!.array;
    const of = new Uint32Array(cells.length * EACH);
    cells.forEach((hs, k) => {
      for (let q = 0; q < FINE * FINE; q++) {
        const [a, b] = [q % FINE, Math.floor(q / FINE)];
        quarterOf(hs, a, b).forEach(([i, j], c) => (of[k * EACH + q * 6 + c] = which[k * CORNERS + q * QUARTER.length + (j - b) * 2 + i - a]));
      }
    });
    const { idx, levels } = banksOf(cells, of, g.step);
    one.setIndex(idx);
    one.computeBoundingSphere();
    const mesh = new THREE.Mesh(one, mat);
    mesh.receiveShadow = shaded;
    mesh.userData.levels = levels;
    forgetful(one);
    show(mesh);
  }
}
