/** The land a scene stands on, as it's drawn: what it's covered with, and its shapes. */
import * as THREE from 'three/webgpu';
import type { Route } from '../game/routes';
import type { Levels } from './farParts';
import { groundCover, SANDY, tones, type Blend, type GroundKind } from './groundCover';
import { pick, rng } from './kit';
import { CHARACTER, type SceneLook } from './looks';
import { shoreline } from './meadow';
import { extend } from './shaders';
import { mountainside } from './snowline';
import type { Steps } from './steps';
import { FINE, smooth, type Terrain, type TerrainGrid } from './terrain';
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
    return groundCover(this.alpine ? mountainside(mat, minY, maxY, this.blend) : mat, this.look, minY, kind, this.blend);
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

/** the finer ground by water: rock where it's this steep (the up part of its normal) */
const STEEP = 0.72;
const CLIFF = ['#8b8377', '#7f786d', '#968d80', '#746e65'];

/** the ground's squares, this many times as wide, and drawn from this many of their own widths away */
const COARSER = [8, 4, 2];
const COARSE_FROM = 40;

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
      g.setIndex(idx);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = shaded;
      mesh.userData.levels = levels;
      show(mesh);
    }
  if (grid.fine.size) yield* buildBanks({ terrain: tr, grid, cover, shaded, show });
  // the plain beyond, so the distance never shows a gap
  const plain = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), cover.plain());
  plain.rotation.x = -Math.PI / 2;
  plain.position.set((tr.minX + tr.maxX) / 2, tr.plainY - 0.5, (tr.minZ + tr.maxZ) / 2);
  show(plain);
}

/**
 * The finer ground along a river or a lake, or on a mountain's steep places: covered like the rest, but for the lush
 * grass beside the water, bare rock on cliffs, and sand, which have colors of their own. The shore and the bed are
 * colored by height (meadow.ts, shoreline).
 */
function* buildBanks({ terrain: tr, grid: g, cover, shaded, show }: LandOpts): Steps {
  const plain = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mat = cover.banks(plain);
  const cliff = CLIFF.map((h) => new THREE.Color(h));
  const lush = new THREE.Color('#4f9a45');
  const { lake } = tr;
  const [u, v] = [new THREE.Vector3(), new THREE.Vector3()];
  /** how far up a triangle faces: 1 level, 0 sheer */
  const level = ([a, b, c]: number[][]) => Math.abs(u.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(v.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize().y);
  const rand = rng(17);
  const c = new THREE.Color();
  // in lengths the graphics card can skip when out of view
  const lots = new Map<string, { pos: number[]; col: number[]; above: number[]; steep: number[]; own: number[] }>();
  const LOT = 24;
  for (const [cell, hs] of g.fine) {
    yield;
    const [ci, cj] = [cell % g.cols, Math.floor(cell / g.cols)];
    const key = `${Math.floor(ci / LOT)},${Math.floor(cj / LOT)}`;
    let lot = lots.get(key);
    if (!lot) lots.set(key, (lot = { pos: [], col: [], above: [], steep: [], own: [] }));
    const at = (a: number, b: number) => [g.minX + (ci + a / FINE) * g.step, hs[b * (FINE + 1) + a], g.minZ + (cj + b / FINE) * g.step];
    for (let b = 0; b < FINE; b++)
      for (let a = 0; a < FINE; a++)
        for (const tri of [[at(a, b), at(a, b + 1), at(a + 1, b)], [at(a + 1, b), at(a, b + 1), at(a + 1, b + 1)]]) {
          const [x, , z] = [0, 1, 2].map((k) => (tri[0][k] + tri[1][k] + tri[2][k]) / 3);
          const water = tr.water(x, z);
          let own = 1;
          if (lake?.isSand(x, z)) own = SANDY;
          else if (lake && level(tri) < STEEP) c.copy(pick(rand, cliff));
          else if (tr.ember?.isGorge(x, z, 6) && level(tri) < STEEP + 0.08) c.copy(pick(rand, cliff));
          else {
            c.copy(lush);
            own = water && !lake?.isCliff(x, z) ? 0.65 * (1 - smooth((water.edge - 8) / 9)) : 0;
          }
          for (const p of tri) {
            lot.pos.push(...p);
            lot.above.push(water ? p[1] - water.level : 9);
          }
          const flat = cover.alpine ? level(tri) : 1;
          for (let k = 0; k < 3; k++) {
            lot.col.push(c.r, c.g, c.b);
            lot.own.push(own);
            if (cover.alpine) lot.steep.push(Math.sqrt(1 / Math.max(0.01, flat * flat) - 1));
          }
        }
  }
  for (const { pos, col, above, steep, own } of lots.values()) {
    yield;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('own', new THREE.Float32BufferAttribute(own, 1));
    if (cover.alpine) geo.setAttribute('steep', new THREE.Float32BufferAttribute(steep, 1));
    if (cover.shore) geo.setAttribute('above', new THREE.Float32BufferAttribute(above, 1));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = shaded;
    show(mesh);
  }
}
