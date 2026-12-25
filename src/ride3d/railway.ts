/**
 * Hollowbrook's railway, built along the line rail.ts lays out: the track on its bed, brick viaducts with an iron
 * bridge over the road, a tunnel mouth at each end, and the steam train that runs on it (trainRun.ts says when).
 */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import type { Facing } from './coverings';
import type { Col } from './kit';
import { trainNow, type Rail } from './rail';
import { moves } from './scenery';
import { Lineside, Station } from './station';
import { thick } from './sunShadow';
import { Sweep } from './sweep';
import { MOUND_FROM_M, MOUND_M, type Terrain } from './terrain';
import { Train } from './train';
import { TrainRun } from './trainRun';

/** the line is built in lengths of about this (m), so the graphics card can skip those out of view */
/** the track is left out from as far off as a thing this big would be (m) */
const TRACK_M = 1.5;
const PIECE_M = 400;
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
const BALLAST = '#948b7e';
const SLEEPER = '#5a4738';
const STEEL = '#c3c7cd';
const SOOT = '#0c0a0d';
/** its own material colors it */
const TURF = '#ffffff';

export interface RailwayOpts {
  route: Route;
  terrain: Terrain;
  rail: Rail;
  /** what its banks and the tunnels' mounds are covered with (groundCover.ts) */
  turf: THREE.Material;
  /** tells a piece of it what that needs to know */
  dress: (g: THREE.BufferGeometry) => void;
  dusk: boolean;
  low: boolean;
}

export class Railway {
  readonly group = new THREE.Group();
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  /** its faces are seen from both sides, so their shadows are cast from a little further back, or they'd speckle themselves */
  private run: TrainRun;
  private train: Train;
  private stations: Station[];
  private lineside: Lineside;
  private time = 0;

  constructor(private o: RailwayOpts) {
    this.run = new TrainRun(o.route, o.rail);
    this.train = new Train(o.rail, o.dusk, o.low);
    this.buildTrack();
    for (const [i, c] of o.rail.crossings.entries()) this.buildViaduct(o.terrain.viaducts[i], c.s);
    this.buildMouth(o.rail.mouths[0], -1);
    this.buildMouth(o.rail.mouths[1], 1);
    this.stations = o.rail.stations.map((at) => new Station({ ...o, at }));
    this.lineside = new Lineside(o);
    this.group.add(moves(this.train.group), ...this.stations.map((x) => x.group), this.lineside.group);
  }

  private add(t: Sweep, shadows = true, mat: THREE.Material = this.mat, each?: number) {
    const m = t.build(mat);
    if (!m) return;
    m.traverse((x) => {
      if (mat === this.o.turf && x instanceof THREE.Mesh) this.o.dress(x.geometry);
      x.receiveShadow = !this.o.low;
      x.castShadow = shadows && !this.o.low;
      thick(x);
      x.userData.each = each;
    });
    this.group.add(m);
  }

  private buildTrack() {
    const { rail, terrain } = this.o;
    const [a, b] = rail.mouths;
    const n = Math.round((b - a) / PIECE_M);
    for (let i = 0; i < n; i++) {
      const [from, to] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
      const [t, turf] = [new Sweep(rail), new Sweep(rail)];
      // the bed: ballast over a grassy bank, except on the viaducts, which have a deck of their own
      let s = from;
      for (const [v0, v1] of [...terrain.viaducts, [Infinity, Infinity]]) {
        const end = Math.min(to, Math.max(from, v0));
        if (end > s) {
          t.carry(s, end, [[-3.4, -0.75], [-2.1, -0.2], [2.1, -0.2], [3.4, -0.75]], [BALLAST]);
          for (const g of [-1, 1]) turf.carry(s, end, [[g * 9, -3.4], [g * 3.4, -0.75]], [TURF]);
        }
        s = Math.max(s, Math.min(to, v1));
      }
      for (let x = from; x < to; x += 1.4) {
        const y = rail.at(x).y - 0.16;
        t.face(t.point(x, -1.35, y), t.point(x + 0.42, -1.35, y), t.point(x, 1.35, y), t.point(x + 0.42, 1.35, y), SLEEPER);
      }
      for (const l of [-0.78, 0.78]) t.carry(from, to, [[l - 0.07, -0.18], [l - 0.07, 0], [l + 0.07, 0], [l + 0.07, -0.18]], [STEEL]);
      this.add(t, false, this.mat, TRACK_M);
      this.add(turf, false, this.o.turf);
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
      t.carry(from, to, [[-DECK, -0.25], [DECK, -0.25]], [BALLAST]);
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
    t.carry(a, b, [[-DECK, -0.25], [DECK, -0.25], [DECK, -0.95], [-DECK, -0.95], [-DECK, -0.25]], [BALLAST, IRON, '#2f5650', IRON], 3);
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

  /** A tunnel's mouth, in a grassy mound that runs back into the hill; `dir` is the way into the hill along the line. */
  private buildMouth(at: number, dir: 1 | -1) {
    const { rail } = this.o;
    const t = new Sweep(rail);
    const y0 = rail.at(at).y;
    const p = (into: number, l: number, up: number) => t.point(at + dir * into, l, y0 + up);
    const [half, side, top] = [3.1, 3.4, 8.2];
    const N = 12;
    const arch = (k: number, r = half): [number, number] => [-Math.cos((k / N) * Math.PI) * r, side + Math.sin((k / N) * Math.PI) * r];
    /** a course of stone along the top of the front */
    const coping = (l0: number, l1: number, up: number) => {
      t.beam(p(-0.05, l0, up), p(-0.05, l1, up), 0.7, STONE);
    };
    // the front, stepping down either side
    for (let k = 0; k < N; k++) {
      const [[l0, u0], [l1, u1]] = [arch(k), arch(k + 1)];
      t.face(p(0, l0, u0), p(0, l1, u1), p(0, l0, top), p(0, l1, top), BRICK);
      const [[m0, v0], [m1, v1]] = [arch(k, half + 0.7), arch(k + 1, half + 0.7)];
      t.face(p(-0.12, l0, u0), p(-0.12, l1, u1), p(-0.12, m0, v0), p(-0.12, m1, v1), k % 2 ? STONE : '#bfae8c');
      // the tunnel behind it, black with soot
      t.face(p(0, l0, u0), p(0, l1, u1), p(14, l0, u0), p(14, l1, u1), k < 1 || k > N - 2 ? '#2a2224' : SOOT);
      t.face(p(13, l0, -2), p(13, l1, -2), p(13, l0, u0), p(13, l1, u1), SOOT);
    }
    for (const g of [-1, 1]) {
      t.face(p(0, g * half, -2), p(14, g * half, -2), p(0, g * half, side), p(14, g * half, side), '#2a2224');
      const steps: [number, number, number][] = [[half, 7.2, top], [7.2, 10.6, 6.9], [10.6, 14.6, 4.7], [14.6, 19, 2.5]];
      for (const [l0, l1, up] of steps) {
        t.face(p(0, g * l0, -3), p(0, g * l1, -3), p(0, g * l0, up), p(0, g * l1, up), BRICK);
        coping(g * l0, g * l1, up);
      }
    }
    coping(-half, half, top);
    // the mound: over the tunnel, sloping down both sides, and back until the hill takes over
    const outline: [number, number][] = [[-26, -3], [-18, 0.6], [-13, 3], [-9, 5.6], [-5.5, top - 0.3], [5.5, top - 0.3], [9, 5.6], [13, 3], [18, 0.6], [26, -3]];
    const turf = new Sweep(rail);
    const deep = [0.5, MOUND_FROM_M * 0.75, MOUND_FROM_M * 1.5 + 6];
    for (let i = 0; i < 2; i++)
      for (let k = 0; k + 1 < outline.length; k++) {
        const up = (j: number) => (j === 2 ? MOUND_M - top - 2 : 0);
        const [[l0, u0], [l1, u1]] = [outline[k], outline[k + 1]];
        turf.face(p(deep[i], l0, u0 + up(i)), p(deep[i], l1, u1 + up(i)), p(deep[i + 1], l0, u0 + up(i + 1)), p(deep[i + 1], l1, u1 + up(i + 1)), TURF);
      }
    this.add(t);
    this.add(turf, true, this.o.turf);
  }

  /** Move the train on, for a rider at d (any lap) doing `v` m/s. */
  update(dt: number, d: number, v: number) {
    const at = this.run.step(dt, d, v);
    this.train.place(dt, at);
    const [a, b] = this.o.rail.mouths;
    trainNow.s = at && at.s > a && at.s < b ? at.s : null;
    this.time += dt;
    const p = routeAt(this.o.route, d);
    for (const x of this.stations) x.update(this.time, p.x, p.z);
    this.lineside.update(dt, trainNow.s);
  }

  dispose() {
    for (const x of this.stations) x.dispose();
    trainNow.s = null;
  }
}
