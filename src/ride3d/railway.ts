/**
 * Hollowbrook's railway, built along the line rail.ts lays out: the track on its bed, brick viaducts with an iron
 * bridge over the road, buffers at each end, and the steam train that runs on it (trainRun.ts says when).
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { routeAt, type Route } from '../game/routes';
import type { Facing } from './coverings';
import { BOX, CYL12, Kit, pick, rng, SLAB, type Col } from './kit';
import type { Turf } from './paths';
import { trainNow, type Rail } from './rail';
import { BOARDS_M } from './railWays';
import { moves } from './scenery';
import { BLOOMS, posy } from './openings';
import { across } from './sidePath';
import { picture, write } from './signs';
import { Lineside, Station } from './station';
import type { Steps } from './steps';
import { thick } from './sunShadow';
import { Sweep, type Line } from './sweep';
import type { Terrain } from './terrain';
import { Train } from './train';
import { TrainRun } from './trainRun';
import type { Smoke } from './smoke';

/** the track is left out from as far off as a thing this big would be (m) */
const TRACK_M = 1.5;
/** the line is built in lengths of about this (m), so the graphics card can skip those out of view */
const PIECE_M = 400;
/** the bed goes on past each end of the track, under the flowers behind the buffers, and is rounded off there (m) */
const END_M = 4.6;
/** half the iron bridge's length: enough to clear the road, which it crosses at a slant (m) */
const SPAN_M = 18;
/** from pier to pier of a viaduct, and how thick a pier is (m) */
const ARCH_M = 12;
const PIER_M = 2.2;
/** half the width of a viaduct (m) */
const DECK = 2.7;

const brick = (color: string): Facing => ({ of: 'brick', color });
const BRICK = brick('#b87055');
/** the piers, and under the arches */
const BRICK_PIER = brick('#ae674e');
const BRICK_DARK = brick('#8d5442');
const STONE = '#cdbf9f';
const IRON = '#3f6f66';
const BALLAST: Facing = { of: 'gravel', color: '#948b7e' };
const SLEEPER = '#5a4738';
const STEEL = '#c3c7cd';
const IRON_DARK = '#3a3d42';
const LEAFY = ['#4f8a42', '#5b9649', '#467d3b'];
/** its own material colors it */
const TURF = '#ffffff';
/** half the width of the boards a path goes over the rails on, and where the posts of the fence beside it are, from the middle of the track (m) */
const BOARDS_HALF = 1.5;
const FENCE_Z = [2.9, 4.5, 6.1];
const WOOD: Facing = { of: 'planks', color: '#a88a66' };
const WOOD_DARK = '#6d553e';
const CREAM = '#f3ead2';
/** the crossed boards of the sign beside it: their size, how high their middle is, and how far they're turned (rad) */
const CROSS = [1.56, 0.27];
const CROSS_UP = 2.55;
const CROSS_TURN = 0.79;
/** the bed's own shape: how far out, and how high over the rails (m). Ballast, then a grassy bank to well under the ground. */
const [TOP, EDGE, FOOT]: [number, number][] = [[2.1, -0.2], [3.4, -0.75], [9, -3.4]];

export interface RailwayOpts {
  route: Route;
  terrain: Terrain;
  rail: Rail;
  /** what its banks are covered with */
  turf: Turf;
  /** where paths go over it, by how far along it is */
  boards: number[];
  dusk: boolean;
  low: boolean;
  smoke?: Smoke;
}

export class Railway {
  readonly group = new THREE.Group();
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  /** its faces are seen from both sides, so their shadows are cast from a little further back, or they'd speckle themselves */
  private run: TrainRun;
  private train: Train;
  private stations: Station[] = [];
  private lineside!: Lineside;
  private time = 0;
  /** the two words on its signs, one on each of the crossed boards */
  private words = [0, 1].map((i) => {
    const g = new THREE.PlaneGeometry(CROSS[0] - 0.08, CROSS[1] - 0.04);
    const uv = g.getAttribute('uv');
    for (let j = 0; j < uv.count; j++) uv.setY(j, (uv.getY(j) + 1 - i) / 2);
    return g;
  });
  private warning = new THREE.MeshLambertMaterial({
    map: picture(384, 128, (g) => {
      g.fillStyle = '#fbf8ee';
      g.fillRect(0, 0, 384, 128);
      // the second board covers the middle of the first
      for (const [word, x, y] of [['RAIL', 78, 34], ['ROAD', 306, 34], ['CROSSING', 192, 98]] as const) write(g, word, x, y, 52, word.length * 42, 800, '#1d1f24');
    }),
  });

  /** what the tracks lie in. On Low it's only a color: a picture along all of the line takes 17 MB more there */
  private ballast: Col | Facing;

  constructor(private o: RailwayOpts) {
    this.ballast = o.low ? BALLAST.color : BALLAST;
    this.run = new TrainRun(o.route, o.rail);
    this.train = new Train(o.rail, o.dusk, o.low, o.smoke);
  }

  *build(): Steps {
    const { o } = this;
    yield* this.buildTrack();
    for (const [i, c] of o.rail.crossings.entries()) {
      this.buildViaduct(o.terrain.viaducts[i], c.s);
      yield;
    }
    this.buildBuffers(0, -1);
    this.buildBuffers(o.rail.lengthM, 1);
    for (const s of o.boards) this.buildBoards(s);
    yield;
    this.stations = o.rail.stations.map((at) => new Station({ ...o, at }));
    yield;
    this.lineside = new Lineside(o);
    this.group.add(moves(this.train.group), ...this.stations.map((x) => x.group), this.lineside.group);
  }

  private add(t: Sweep, shadows = true, mat: THREE.Material = this.mat, each?: number) {
    const m = t.build(mat);
    if (!m) return;
    m.traverse((x) => {
      if (mat === this.o.turf.mat && x instanceof THREE.Mesh) this.o.turf.dress(x.geometry);
      x.receiveShadow = !this.o.low;
      x.castShadow = shadows && !this.o.low;
      thick(x);
      x.userData.each = each;
    });
    this.group.add(m);
  }

  private *buildTrack(): Steps {
    const { rail, terrain } = this.o;
    const line: Line = { at: (s) => rail.onward(s) };
    const n = Math.round(rail.lengthM / PIECE_M);
    for (let i = 0; i < n; i++) {
      const [from, to] = [(rail.lengthM * i) / n, (rail.lengthM * (i + 1)) / n];
      const [t, turf] = [new Sweep(line), new Sweep(line)];
      // the bed: ballast over a grassy bank, except on the viaducts, which have a deck of their own
      const [first, last] = [i ? from : -END_M, i < n - 1 ? to : to + END_M];
      let s = first;
      for (const [v0, v1] of [...terrain.viaducts, [Infinity, Infinity]]) {
        const end = Math.min(last, Math.max(first, v0));
        if (end > s) {
          t.carry(s, end, [[-EDGE[0], EDGE[1]], [-TOP[0], TOP[1]], TOP, EDGE], [this.ballast]);
          for (const g of [-1, 1]) turf.carry(s, end, [[g * FOOT[0], FOOT[1]], [g * EDGE[0], EDGE[1]]], [TURF]);
        }
        s = Math.max(s, Math.min(last, v1));
      }
      if (first < 0) this.endBed(t, turf, first, -1);
      if (last > rail.lengthM) this.endBed(t, turf, last, 1);
      for (let x = from; x < to; x += 1.4) {
        const y = rail.at(x).y - 0.16;
        t.face(t.point(x, -1.35, y), t.point(x + 0.42, -1.35, y), t.point(x, 1.35, y), t.point(x + 0.42, 1.35, y), SLEEPER);
      }
      for (const l of [-0.78, 0.78]) t.carry(from, to, [[l - 0.07, -0.18], [l - 0.07, 0], [l + 0.07, 0], [l + 0.07, -0.18]], [STEEL]);
      this.add(t, false, this.mat, TRACK_M);
      this.add(turf, false, this.o.turf.mat);
      yield;
    }
  }

  /** The bed's rounded end, at s; `dir` is the way out along the line. */
  private endBed(t: Sweep, turf: Sweep, s: number, dir: 1 | -1) {
    const { y } = this.o.rail.at(s);
    const N = 10;
    const on = ([out, up]: [number, number], k: number) => {
      const a = (k / N - 0.5) * Math.PI;
      return t.point(s + dir * Math.cos(a) * out, Math.sin(a) * out, y + up);
    };
    for (let k = 0; k < N; k++) {
      t.face(t.point(s, 0, y + TOP[1]), t.point(s, 0, y + TOP[1]), on(TOP, k), on(TOP, k + 1), this.ballast);
      t.face(on(TOP, k), on(TOP, k + 1), on(EDGE, k), on(EDGE, k + 1), this.ballast);
      turf.face(on(EDGE, k), on(EDGE, k + 1), on(FOOT, k), on(FOOT, k + 1), TURF);
    }
  }

  /** Brick arches from a to b, with an iron bridge in the middle where the line goes over the road at `over`. */
  private buildViaduct([a, b]: [number, number], over: number) {
    const { rail } = this.o;
    const t = new Sweep(rail);
    const bank = 6;
    for (const [from, to] of [[a - bank, over - SPAN_M], [over + SPAN_M, b + bank]]) {
      const n = Math.max(1, Math.round((to - from) / ARCH_M));
      const len = (to - from) / n;
      for (let i = 0; i < n; i++) this.arch(t, from + i * len, from + (i + 1) * len);
      for (let i = 0; i <= n; i++) this.pier(t, from + i * len, i === (from > over ? 0 : n));
      // the deck, and its parapets with a stone coping
      t.carry(from, to, [[-DECK, -0.25], [DECK, -0.25]], [this.ballast]);
      for (const g of [-1, 1]) {
        t.carry(from, to, [[g * DECK, -1.5], [g * (DECK + 0.25), -1.35], [g * (DECK + 0.25), -1], [g * DECK, -1]], [STONE]);
        t.carry(from, to, [[g * DECK, -1], [g * DECK, 0.75]], [BRICK]);
        t.carry(from, to, [[g * (DECK - 0.35), -0.25], [g * (DECK - 0.35), 0.75]], [BRICK]);
        t.carry(from, to, [[g * (DECK + 0.12), 0.72], [g * (DECK + 0.12), 0.95], [g * (DECK - 0.45), 0.95], [g * (DECK - 0.45), 0.72]], [STONE]);
      }
    }
    this.add(t);
    this.buildBridge(over);
  }

  private groundAt(s: number, l = 0) {
    const p = this.o.rail.at(s);
    return this.o.terrain.heightAt(p.x - p.dz * l, p.z + p.dx * l);
  }

  /** One arch, from the middle of a pier to the middle of the next. */
  private arch(t: Sweep, a: number, b: number) {
    const { rail } = this.o;
    const mid = (a + b) / 2;
    const r = (b - a) / 2 - PIER_M / 2;
    const N = 14;
    // as a height under the rails: a half circle, its crown just under the parapet's stone course
    const under = (s: number, grow = 0) => -1.9 - r + Math.sqrt(Math.max(0, (r + grow) ** 2 - (s - mid) ** 2));
    for (let i = 0; i < N; i++) {
      // closer together at the sides, where the curve is steepest
      const at = (k: number) => mid - Math.cos((k / N) * Math.PI) * r;
      const [s0, s1] = [at(i), at(i + 1)];
      const [y0, y1] = [rail.at(s0).y, rail.at(s1).y];
      for (const g of [-1, 1]) {
        t.face(t.point(s0, g * DECK, y0 + under(s0)), t.point(s1, g * DECK, y1 + under(s1)), t.point(s0, g * DECK, y0 - 1), t.point(s1, g * DECK, y1 - 1), BRICK);
        // a ring of paler stones round the arch
        const ring = (k: number, rr: number) => {
          const an = (k / N) * Math.PI;
          const s = mid - Math.cos(an) * rr;
          return t.point(s, g * (DECK + 0.06), rail.at(s).y - 1.9 - r + Math.sin(an) * rr);
        };
        t.face(ring(i, r), ring(i + 1, r), ring(i, r + 0.55), ring(i + 1, r + 0.55), i % 2 ? STONE : '#bfae8c');
      }
      t.face(t.point(s0, -DECK, y0 + under(s0)), t.point(s1, -DECK, y1 + under(s1)), t.point(s0, DECK, y0 + under(s0)), t.point(s1, DECK, y1 + under(s1)), BRICK_DARK);
    }
  }

  /** A pier under the ends of two arches, or a stouter one that holds the end of the iron bridge. */
  private pier(t: Sweep, s: number, stout: boolean) {
    const { rail } = this.o;
    const y = rail.at(s).y;
    const foot = Math.min(this.groundAt(s, -DECK), this.groundAt(s, DECK), this.groundAt(s)) - 1.5;
    const block = (half: number, wide: number, lo: number, hi: number, color: Col | Facing) => {
      if (hi <= lo) return;
      const c = [[-half, -wide], [half, -wide], [half, wide], [-half, wide], [-half, -wide]] as const;
      for (let k = 0; k < 4; k++) t.face(t.point(s + c[k][0], c[k][1], lo), t.point(s + c[k + 1][0], c[k + 1][1], lo), t.point(s + c[k][0], c[k][1], hi), t.point(s + c[k + 1][0], c[k + 1][1], hi), color);
      t.face(t.point(s - half, -wide, hi), t.point(s + half, -wide, hi), t.point(s - half, wide, hi), t.point(s + half, wide, hi), color);
    };
    if (stout) {
      // two towers either side of the track, on one broad base
      block(1.7, DECK + 0.85, foot, y - 1, BRICK_PIER);
      block(1.85, DECK + 1, y - 1.4, y - 1, STONE);
      for (const g of [-1, 1]) {
        const l = g * (DECK + 0.2);
        const tower = (half: number, w: number, lo: number, hi: number, color: Col | Facing) => {
          const c = [[-half, l - w], [half, l - w], [half, l + w], [-half, l + w], [-half, l - w]] as const;
          for (let k = 0; k < 4; k++) t.face(t.point(s + c[k][0], c[k][1], lo), t.point(s + c[k + 1][0], c[k + 1][1], lo), t.point(s + c[k][0], c[k][1], hi), t.point(s + c[k + 1][0], c[k + 1][1], hi), color);
          t.face(t.point(s - half, l - w, hi), t.point(s + half, l - w, hi), t.point(s - half, l + w, hi), t.point(s + half, l + w, hi), color);
        };
        tower(1.5, 0.65, y - 1, y + 1.7, BRICK);
        tower(1.7, 0.8, y + 1.7, y + 2.05, STONE);
      }
      return;
    }
    const r = ARCH_M / 2 - PIER_M / 2;
    const spring = y - 1.9 - r;
    block(PIER_M / 2, DECK, foot, y - 1, BRICK_PIER);
    // a stone band where the arches spring from
    block(PIER_M / 2 + 0.18, DECK + 0.18, Math.max(foot, spring - 0.35), spring, STONE);
  }

  /** The bridge over the road: an iron deck hung from an arch on each side. */
  private buildBridge(over: number) {
    const { rail } = this.o;
    const t = new Sweep(rail);
    const [a, b] = [over - SPAN_M, over + SPAN_M];
    t.carry(a, b, [[-DECK, -0.25], [DECK, -0.25], [DECK, -0.95], [-DECK, -0.95], [-DECK, -0.25]], [this.ballast, IRON, '#2f5650', IRON], 3);
    const N = 12;
    const L = DECK + 0.3;
    const at = (k: number, l: number, up: number) => {
      const s = a + ((b - a) * k) / N;
      return t.point(s, l, rail.at(s).y + up);
    };
    const rise = (k: number) => 0.4 + 6.4 * (1 - (2 * (k / N) - 1) ** 2);
    for (const g of [-1, 1]) {
      const l = g * L;
      for (let k = 0; k < N; k++) {
        t.beam(at(k, l, rise(k)), at(k + 1, l, rise(k + 1)), 0.55, IRON);
        t.beam(at(k, l, -0.55), at(k + 1, l, -0.55), 0.8, IRON);
        // a light handrail
        t.beam(at(k, l, 0.75), at(k + 1, l, 0.75), 0.1, '#5d8f85');
      }
      for (let k = 1; k < N; k++) t.beam(at(k, l, -0.4), at(k, l, rise(k)), 0.2, IRON);
      // crossed braces between the hangers in the middle
      for (let k = 2; k < N - 2; k++) t.beam(at(k, l, k % 2 ? rise(k) : -0.4), at(k + 1, l, k % 2 ? -0.4 : rise(k + 1)), 0.13, IRON);
    }
    // struts from arch to arch, high enough over the train
    for (let k = 1; k < N; k++) if (rise(k) > 5.4) t.beam(at(k, -L, rise(k)), at(k, L, rise(k)), 0.3, IRON);
    this.add(t);
  }

  /** Where the line ends: a frame of old rails with two buffers on a red beam, a bank of earth behind it, and flowers on that. `dir` is the way out along the line. */
  private buildBuffers(at: number, dir: 1 | -1) {
    const p = this.o.rail.at(at);
    const k = new Kit();
    // +z looks back along the line, at the train
    k.push(p.x, p.y, p.z, Math.atan2(-p.dx * dir, -p.dz * dir));
    for (const x of [-0.78, 0.78]) {
      k.tube(BOX, IRON_DARK, new THREE.Vector3(x, -0.5, 0.5), new THREE.Vector3(x, 1.15, 0.5), 0.16);
      k.tube(BOX, IRON_DARK, new THREE.Vector3(x, -0.2, -1.5), new THREE.Vector3(x, 1.1, 0.42), 0.15);
      k.tube(BOX, IRON_DARK, new THREE.Vector3(x, -0.12, 1.9), new THREE.Vector3(x, 0.95, 0.6), 0.13);
      k.add(CYL12, IRON_DARK, { x: x * 1.08, y: 1.1, z: 0.72, rx: Math.PI / 2, sx: 0.2, sy: 0.3, sz: 0.2 });
      k.add(CYL12, IRON_DARK, { x: x * 1.08, y: 1.1, z: 1.02, rx: Math.PI / 2, sx: 0.46, sy: 0.07, sz: 0.46 });
    }
    k.add(BOX, '#c8382c', { y: 0.92, z: 0.58, sx: 2.5, sy: 0.36, sz: 0.24 });
    for (const x of [-0.85, 0, 0.85]) k.add(SLAB, '#f6f1e4', { x, y: 0.95, z: 0.71, sx: 0.36, sy: 0.3, sz: 0.02 });
    // sleepers round the bank of earth
    for (const x of [-1.7, 1.7]) k.add(BOX, SLEEPER, { x, y: -0.9, z: -2.6, sx: 0.24, sy: 1.5, sz: 3.2 });
    for (const z of [-4.2, -1]) k.add(BOX, SLEEPER, { y: -0.9, z, sx: 3.6, sy: 1.5, sz: 0.24 });
    k.add(BOX, '#6a4d38', { y: -0.9, z: -2.6, sx: 3.2, sy: 1.42, sz: 3 });
    const rand = rng(at + 5);
    for (let i = 0; i < 16; i++) posy(k, ((i % 4) - 1.5) * 0.74 + (rand() - 0.5) * 0.3, 0.46, -2.6 + (Math.floor(i / 4) - 1.5) * 0.72 + (rand() - 0.5) * 0.3, 0.8 + rand() * 0.35, BLOOMS[Math.floor(i * 1.7) % BLOOMS.length], pick(rand, LEAFY));
    k.pop();
    const m = k.build(this.mat)!;
    m.traverse((x) => {
      x.castShadow = x.receiveShadow = !this.o.low;
    });
    this.group.add(m);
  }

  /** Where a path goes over the rails: boards between them, and on each side a white fence, and a crossed sign that warns of trains. */
  private buildBoards(s: number) {
    const { rail } = this.o;
    const t = new Sweep(rail);
    const { y } = rail.at(s);
    const [a, b] = [s - BOARDS_HALF, s + BOARDS_HALF];
    for (const [l0, l1] of [[-BOARDS_M, -0.9], [-0.66, 0.66], [0.9, BOARDS_M]]) {
      t.carry(a, b, [[l0, -0.35], [l0, 0], [l1, 0], [l1, -0.35]], [WOOD_DARK, WOOD, WOOD_DARK], 3);
      for (const end of [a, b]) t.face(t.point(end, l0, y - 0.35), t.point(end, l1, y - 0.35), t.point(end, l0, y), t.point(end, l1, y), WOOD_DARK);
    }
    this.add(t, false);

    const k = new Kit();
    const words: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1] as const) {
      // +z is the way off the rails: whoever comes to them has the sign on their right
      const f = across(rail, s, side, 0);
      k.push(f.x, f.y, f.z, f.ry + Math.PI);
      const x = BOARDS_HALF + 0.35;
      for (const e of [-1, 1]) {
        for (const z of FENCE_Z) k.add(BOX, CREAM, { x: e * x, y: -1.3, z, sx: 0.12, sy: 2.3, sz: 0.12 });
        for (const up of [0.45, 0.85]) k.add(SLAB, CREAM, { x: e * x, y: up, z: (FENCE_Z[0] + FENCE_Z[2]) / 2, sx: 0.06, sy: 0.12, sz: FENCE_Z[2] - FENCE_Z[0] });
      }
      const post = { x: x + 0.65, z: FENCE_Z[0] };
      k.add(CYL12, '#f6f1e4', { ...post, y: -1.3, sx: 0.13, sy: 4.4, sz: 0.13 });
      k.add(CYL12, '#2b2e36', { ...post, y: -1.3, sx: 0.15, sy: 2.1, sz: 0.15 });
      for (const [i, turn] of [-1, 1].entries()) {
        k.add(SLAB, '#fbf8ee', { ...post, y: CROSS_UP, z: post.z + 0.09 + i * 0.03, rz: turn * CROSS_TURN, sx: CROSS[0], sy: CROSS[1], sz: 0.03 });
        words.push(this.words[i].clone().rotateZ(turn * CROSS_TURN).translate(post.x, CROSS_UP, post.z + 0.11 + i * 0.03).rotateY(f.ry + Math.PI).translate(f.x, f.y, f.z));
      }
      k.pop();
    }
    const m = k.build(this.mat)!;
    m.traverse((x) => {
      x.castShadow = x.receiveShadow = !this.o.low;
    });
    this.group.add(m, new THREE.Mesh(mergeGeometries(words), this.warning));
  }

  /** Move the train on, for a rider at d doing `v` m/s. */
  update(dt: number, d: number, v: number) {
    const at = this.run.step(dt, d, v);
    this.train.place(dt, at);
    trainNow.s = at && at.s;
    this.time += dt;
    const p = routeAt(this.o.route, d);
    for (const x of this.stations) x.update(this.time, p.x, p.z);
    this.lineside.update(dt, trainNow.s);
  }

  dispose() {
    for (const x of this.stations) x.dispose();
    this.warning.map!.dispose();
    trainNow.s = null;
  }
}
