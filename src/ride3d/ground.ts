/** The land a scene stands on, as it's drawn: what it's covered with, and its shapes. */
import * as THREE from 'three/webgpu';
import type { Route } from '../game/routes';
import { readyInSteps } from './book';
import { withRock } from './cliffs';
import type { Levels } from './farParts';
import { groundCover, sandShare, tones, type Blend, type GroundKind } from './groundCover';
import { CHARACTER, type SceneLook } from './looks';
import { shoreline } from './meadow';
import { asLand, extend } from './shaders';
import { forgetful, welded } from './slim';
import { facingInto, landSlope, slopeOn, slopesOf, type Slope } from './slopes';
import { mountainside } from './snowline';
import type { Steps } from './steps';
import { FINE, gridHeightAt, smooth, splitAcross, type Terrain, type TerrainGrid } from './terrain';
import { diffuseColor, positionWorld } from './tsl';
import { uneven } from './uneven';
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
    // a verge's triangles crowd together inside a bend
    const verge = kind?.of === 'verge';
    // gravel, and a beach
    const rough = verge || (kind?.of === 'own' && kind.lakeY !== undefined);
    const own = this.alpine ? mountainside(mat, minY, maxY, this.blend) : mat;
    return asLand(withRock(groundCover(rough ? uneven(own) : own, this.look, minY, kind, this.blend), verge));
  }

  /** the finer ground by water and on steep places */
  banks() {
    const mat = new THREE.MeshLambertMaterial({ color: LUSH, flatShading: true });
    return this.on(this.shore ? shoreline(mat, this.clock) : mat, { of: 'own', lakeY: this.lakeY });
  }

  /** what's laid on the ground: the verges of a road, `wide` meters from its edges, or a railway's banks */
  laid(wide?: number) {
    return this.on(new THREE.MeshLambertMaterial({ color: LUSH, side: THREE.DoubleSide, flatShading: true }), wide ? { of: 'verge', wide } : undefined);
  }

  /** the plain it all stands on */
  plain() {
    const mat = asLand(new THREE.MeshLambertMaterial({ color: this.look.plain }));
    if (!this.blend) return mat;
    return extend(mat, 'plain', { colored: () => diffuseColor.rgb.assign(tones(this.look, this.blend, positionWorld).color('plain')) });
  }

  /**
   * Tell a verge, or whatever else is laid on the ground, which way it faces: its own way where it stands out from the ground,
   * and as the ground does where it runs into that. The corners in `known` slope as that says.
   */
  dress(g: THREE.BufferGeometry, grid: TerrainGrid, known?: Map<number, Slope>) {
    const slope = slopeOn(grid);
    g.computeVertexNormals();
    const [at, way] = [g.getAttribute('position'), g.getAttribute('normal')];
    const facing = new Int8Array(at.count * 4);
    for (let i = 0; i < at.count; i++) {
      const [x, z, up] = [at.getX(i), at.getZ(i), way.getY(i)];
      const own = smooth((at.getY(i) - gridHeightAt(grid, x, z)) / OUT_M);
      const under = slope(x, z);
      // never quite a wall
      const mix = (k: 'x' | 'z', n: number) => under[k] + (-n / (Math.sign(up || 1) * Math.max(0.1, Math.abs(up))) - under[k]) * own;
      facingInto(facing, i, known?.get(i) ?? { x: mix('x', way.getX(i)), z: mix('z', way.getZ(i)) });
    }
    g.setAttribute('facing', new THREE.BufferAttribute(facing, 4, true));
  }
}

/** what stands out from the ground by this much has only its own light (m) */
const OUT_M = 0.8;

/** A piece of the land, as it's drawn: in squares of which sizes from how far off, and the ball round it, by which that's judged. What's cut out of it (cutout.ts) goes by the same. */
export interface LandPiece {
  levels: SquareLevels;
  ball: THREE.Sphere;
}
/** so many squares a side */
const PIECE = 48;
/** all of them, by which squares they have */
export class LandPieces {
  private all = new Map<string, LandPiece>();
  set(i: number, j: number, piece: LandPiece) {
    this.all.set(this.key(i, j), piece);
  }
  /** the one that the square (i, j) is in, and which that is */
  at(i: number, j: number) {
    return this.all.get(this.key(i, j));
  }
  private key = (i: number, j: number) => `${Math.floor(i / PIECE)} ${Math.floor(j / PIECE)}`;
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
/** the lush grass beside water, and how much of it there is at a place */
const LUSH = '#4f9a45';
export const lushAt = (tr: Terrain, x: number, z: number, water = tr.water(x, z)) => (water && !tr.lake?.isCliff(x, z) ? 0.65 * (1 - smooth((water.edge - 8) / 9)) : 0);

/** the ground's squares, this many times as wide, and drawn from this many of their own widths away */
const COARSER = [8, 4, 2];
const COARSE_FROM = 40;
/** and which of those sizes each level has */
export type SquareLevels = (Levels[number] & { n: number })[];
/** the finer ground's cells in squares of so many of their quarters, but for those where that would be more than so far off (m) */
const COARSER_BANKS: [quarters: number, off: number][] = [[FINE, 0.5], [FINE, 0.2], [FINE / 2, 0.08]];

/**
 * The corners of a piece of ground of `w` by `h` points, `step` m apart, in squares of each size (farParts.ts). Where there's
 * finer ground instead (`gap`), the squares round it stay small.
 */
export function squaresOf(w: number, h: number, step: number, high: (i: number, j: number) => number, gap: (i: number, j: number) => boolean) {
  const idx: number[] = [];
  const levels: SquareLevels = [];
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
    levels.push({ n, start, count: idx.length - start, error, from: n > 1 ? n * step * COARSE_FROM : 0 });
  }
  // round a gap the squares stay small, and a coarser level may have more of them
  return { idx, levels: levels.filter((l, k) => levels.slice(k + 1).every((finer) => finer.count > l.count)) };
}

/** Those are drawn by how far off it is, and until that's known as from close by. */
function inLevels(mesh: THREE.Mesh, levels: Levels) {
  const { start, count } = levels.at(-1)!;
  mesh.geometry.setDrawRange(start, count);
  mesh.userData.levels = levels;
}

/** The land itself, and the plain beyond it: says how it's cut up. */
export function* buildLand({ terrain: tr, grid, cover, shaded, show }: LandOpts): Steps<LandPieces> {
  const mat = cover.on(new THREE.MeshLambertMaterial({ flatShading: true }));
  const pieces = new LandPieces();
  const all = yield* readyInSteps('land', () => cutUp(tr, grid));
  for (const { ti, tj, g, levels } of all) {
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = shaded;
    inLevels(mesh, levels);
    pieces.set(ti, tj, { levels, ball: g.boundingSphere! });
    forgetful(g);
    show(mesh);
    yield;
  }
  if (grid.fine.size) yield* buildBanks({ terrain: tr, grid, cover, shaded, show });
  // the plain beyond, so the distance never shows a gap
  const plain = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), cover.plain());
  plain.rotation.x = -Math.PI / 2;
  plain.position.set((tr.minX + tr.maxX) / 2, tr.plainY - 0.5, (tr.minZ + tr.maxZ) / 2);
  show(plain);
  return pieces;
}

/** Its shapes: each a piece of so many squares, and which is the first of those. */
function* cutUp(tr: Terrain, grid: TerrainGrid): Steps<{ ti: number; tj: number; g: THREE.BufferGeometry; levels: SquareLevels }[]> {
  const { cols, rows, heights, step: STEP } = grid;
  const all: { ti: number; tj: number; g: THREE.BufferGeometry; levels: SquareLevels }[] = [];
  // pieces without a gap are all cut up alike, so those of a size share the list of their triangles
  const lists = new Map<string, THREE.BufferAttribute>();
  for (let tj = 0; tj < rows - 1; tj += PIECE)
    for (let ti = 0; ti < cols - 1; ti += PIECE) {
      yield;
      const w = Math.min(PIECE, cols - 1 - ti) + 1;
      const h = Math.min(PIECE, rows - 1 - tj) + 1;
      const [pos, facing] = [new Float32Array(w * h * 3), new Int8Array(w * h * 4)];
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          pos.set([tr.minX + (ti + i) * STEP, heights[(tj + j) * cols + ti + i], tr.minZ + (tj + j) * STEP], (j * w + i) * 3);
          facingInto(facing, j * w + i, landSlope(grid, ti + i, tj + j));
        }
      const { idx, levels } = squaresOf(w, h, STEP, (i, j) => pos[(j * w + i) * 3 + 1], (i, j) => grid.fine.has((tj + j) * cols + ti + i));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('facing', new THREE.BufferAttribute(facing, 4, true));
      g.computeBoundingSphere();
      const whole = levels.at(-1)!.count === (w - 1) * (h - 1) * 6;
      const list = whole ? `${w} ${h}` : `${ti},${tj}`;
      g.setIndex(lists.get(list) ?? idx);
      lists.set(list, g.index!);
      all.push({ ti, tj, g, levels });
    }
  return all;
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

/** the four corners of a quarter of a finer cell, and how many a cell's quarters have between them */
const QUARTER = [[0, 0], [1, 0], [0, 1], [1, 1]];
const CORNERS = FINE * FINE * QUARTER.length;
/** where the nearest water isn't the same all over a quarter, as at the falls, their heights differ by more than this (m) */
const APART_M = 1;

/**
 * The finer ground along a river or a lake, or on a mountain's steep places: covered like the rest, but for the lush
 * grass beside the water, bare rock on cliffs, and sand. All of it goes by what the corners say about themselves, which
 * runs on from one triangle to the next (groundCover.ts, cliffs.ts), as the shore and the bed go by their height
 * (meadow.ts, shoreline).
 */
function* buildBanks({ terrain: tr, grid: g, cover, shaded, show }: LandOpts): Steps {
  const mat = cover.banks();
  for (const { g: one, levels } of yield* readyInSteps('banks', () => cutBanks(tr, g, cover.shore))) {
    const mesh = new THREE.Mesh(one, mat);
    mesh.receiveShadow = shaded;
    inLevels(mesh, levels);
    forgetful(one);
    show(mesh);
    yield;
  }
}

/** Its shapes, in the same way. */
function* cutBanks(tr: Terrain, g: TerrainGrid, shore: boolean): Steps<{ g: THREE.BufferGeometry; levels: Levels }[]> {
  const all: { g: THREE.BufferGeometry; levels: Levels }[] = [];
  const { lake } = tr;
  // in squares that the graphics card can skip when out of view, or draw more coarsely from far off
  const LOT = 24;
  const lotOf = (cell: number) => Math.floor(cell / g.cols / LOT) * g.cols + Math.floor((cell % g.cols) / LOT);
  const sizes = new Map<number, number>();
  for (const cell of g.fine.keys()) sizes.set(lotOf(cell), (sizes.get(lotOf(cell)) ?? 0) + CORNERS);
  const lots = new Map([...sizes].map(([lot, n]) => [lot, { cells: [] as Float32Array[], pos: new Float32Array(n * 3), facing: new Int8Array(n * 4), own: new Uint8Array(n * 4), above: new Float32Array(n) }]));
  for (const [cell, hs] of g.fine) {
    yield;
    const [ci, cj] = [cell % g.cols, Math.floor(cell / g.cols)];
    const lot = lots.get(lotOf(cell))!;
    let k = lot.cells.length * CORNERS;
    lot.cells.push(hs);
    const spot = (a: number, b: number) => [g.minX + (ci + a / FINE) * g.step, g.minZ + (cj + b / FINE) * g.step] as const;
    const slope = slopesOf(g, cell);
    const corners = Array.from({ length: (FINE + 1) ** 2 }, (_, i) => {
      const [a, b] = [i % (FINE + 1), Math.floor(i / (FINE + 1))];
      const [x, z] = spot(a, b);
      const water = tr.water(x, z);
      const up = slope(a, b);
      // which way it faces, and by how much it's too steep for grass
      const facing = new Int8Array(4);
      facingInto(facing, 0, up, 2 * ((tr.ember?.isGorge(x, z, 6) ? STEEP_IN_GORGE : STEEP) - up.level));
      // lush grass, and sand
      return { at: [x, hs[i], z], water: water?.level, steep: !!water?.steep, edge: water?.edge ?? 0, facing, own: [255 * lushAt(tr, x, z, water), 255 * sandShare(lake?.sand(x, z)), 0, 0] };
    });
    for (let b = 0; b < FINE; b++)
      for (let a = 0; a < FINE; a++) {
        const four = QUARTER.map(([i, j]) => corners[(b + j) * (FINE + 1) + a + i]);
        const levels = four.map((c) => c.water ?? Infinity);
        const one = Math.max(...levels) - Math.min(...levels) > APART_M && !four.every((c) => c.steep) ? tr.water(...spot(a + 0.5, b + 0.5)) : undefined;
        for (const c of four) {
          const level = one === undefined ? c.water : one?.level;
          const { steep, edge } = one ?? c;
          lot.pos.set(c.at, k * 3);
          lot.facing.set(c.facing, k * 4);
          lot.own.set(c.own, k * 4);
          // beside water that runs down a slope some of the land is lower than that, and still dry
          lot.above[k++] = level === undefined ? 9 : Math.max(c.at[1] - level, steep ? edge * 0.25 : -Infinity);
        }
      }
  }
  for (const { cells, pos, facing, own, above } of lots.values()) {
    yield;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('facing', new THREE.BufferAttribute(facing, 4, true));
    geo.setAttribute('own', new THREE.BufferAttribute(own, 4, true));
    if (shore) geo.setAttribute('above', new THREE.BufferAttribute(above, 1));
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
    all.push({ g: one, levels });
  }
  return all;
}
