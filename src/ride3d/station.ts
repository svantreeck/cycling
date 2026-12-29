/**
 * What stands along Hollowbrook's railway: its station, with people waiting on the platform, a signal box and a water
 * tower, and all along the line the telegraph poles and signals.
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LINE, streetLamp } from './camp';
import type { Facing } from './coverings';
import { Folk, type Person } from './folk';
import { BLOB, BOX, CYL12, CYL8, cyl, Kit, pick, rng, SLAB, type Col } from './kit';
import { BLOOMS, door, onWall, pane } from './openings';
import { PLATFORM, STATION_OFF_M, type Rail, type StationAt } from './rail';
import { BOARDS_M, ROUND_OUT_M } from './railWays';
import { gable, lean, spire } from './roofs';
import { moves } from './scenery';
import { across } from './sidePath';
import { boards, picture, write } from './signs';
import { Sweep } from './sweep';
import type { Terrain } from './terrain';
import { block, drum } from './walls';

const { half: HALF_M, edge: EDGE, back: BACK, top: TOP } = PLATFORM;

/** between telegraph poles, and how far they stand from the line: further back behind the station (m) */
const POLE_M = 46;
const POLE_OFF = 6.4;
const POLE_BEHIND = 17;
const POLE_H = 6.8;
/** its wires: how far to the side of its middle, and how far below its top; how far they hang down halfway to the next, and how thick they are (m) */
const WIRES = [[-0.98, 0.22], [0.98, 0.22], [-0.79, 0.82], [0.79, 0.82]];
const SAG_M = 0.75;
const WIRE_M = 0.035;
/** they're drawn in lots of this many, so the graphics card can skip those out of view */
const LOT = 9;

/** the ramp off the platform, down to the boards over the rails: its edges from the middle of the track, and half the landing at its foot (m) */
const RAMP = { edge: BOARDS_M, back: 4.6, landing: 1.5 };
/** the signal box: from the middle of the platform, from the track, and where its steps are, from its middle (m) */
const BOX_AT = { s: HALF_M + 9, out: 7.9, steps: 3.3 };
/** a white fence is in lengths of about this (m) */
const PANEL_M = 1.8;
/** the house takes up this much of the platform's back, to each side of its middle, and the way in at an end this much to each side of its own (m) */
const HOUSE_M = 7.6;
const WAY_IN_M = 1.4;
/** the sign by the road: how far from the middle of that, how far before the way it's by, and how much it's turned to those who come by (m, rad) */
const SIGN = { off: 7.4, before: 3.4, turn: 0.62 };

const BRICK = '#b4664c';
const STONE = '#d8cbad';
const GREEN = '#2f6b52';
const CREAM = '#f3ead2';
const SLATE: Facing = { of: 'slate', color: '#6d7480' };
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Where the telegraph poles go: how far along the line, and how far right of it. None on a viaduct. */
export function polesFor(rail: Rail, viaducts: [number, number][]) {
  const poles: { s: number; l: number }[] = [];
  for (let s = 24; s < rail.lengthM - 24; s += POLE_M) {
    if (viaducts.some(([v0, v1]) => s > v0 - 12 && s < v1 + 12)) continue;
    // on the side away from the road, so they don't stand in front of the train
    const side = Math.sign(rail.sideAt(rail.dAt(s))) || 1;
    const behind = smooth(1 - (Math.min(...rail.stations.map((o) => Math.abs(s - o.s))) - HALF_M - 14) / 70);
    poles.push({ s, l: side * (POLE_OFF + (POLE_BEHIND - POLE_OFF) * behind) });
  }
  return poles;
}

/** A telegraph pole: where it stands, how high the ground is there and its top, and which way its crossbars face. */
export interface Pole {
  s: number;
  l: number;
  x: number;
  z: number;
  ground: number;
  top: number;
  ry: number;
}
export const polesOn = (rail: Rail, terrain: Terrain): Pole[] =>
  polesFor(rail, terrain.viaducts).map(({ s, l }) => {
    const p = rail.at(s);
    const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
    const ground = terrain.heightAt(x, z);
    return { s, l, x, z, ground, top: Math.max(p.y - 0.6, ground) + POLE_H, ry: Math.atan2(p.dx, p.dz) };
  });
/** The wires from a pole to the next, those on top first: points a straight piece apart, hanging down between the two. None if one's missing between them, or they're on different sides of the line. */
export function wiresTo(p: Pole, next: Pole): THREE.Vector3[][] | undefined {
  if (next.s - p.s > POLE_M * 1.5 || Math.sign(next.l) !== Math.sign(p.l)) return undefined;
  return WIRES.map(([e, down]) => {
    const [a, b] = [p, next].map((o) => new THREE.Vector3(e, 0, 0.17).applyAxisAngle(THREE.Object3D.DEFAULT_UP, o.ry).add(new THREE.Vector3(o.x, o.top - down, o.z)));
    return Array.from({ length: 6 }, (_, j) => a.clone().lerp(b, j / 5).add(new THREE.Vector3(0, -SAG_M * 4 * (j / 5) * (1 - j / 5), 0)));
  });
}

/** Where the signals are along the line, and how far right of it: one either side of each station, and one before each bridge. */
export function signalsFor(rail: Rail) {
  const at = [...rail.stations.flatMap((o) => [o.s - 62, o.s + 66]), ...rail.crossings.map((c) => c.s - 190)];
  // on the road's side of the line, clear of the train
  return at.filter((s) => s > 0 && s < rail.lengthM).map((s) => ({ s, l: (Math.sign(rail.sideAt(rail.dAt(s))) || rail.stations[0].side) * -3.9 }));
}

export interface LinesideOpts {
  terrain: Terrain;
  rail: Rail;
  dusk: boolean;
  low: boolean;
}
export interface StationOpts extends LinesideOpts {
  at: StationAt;
}

export class Station {
  readonly group = new THREE.Group();
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private both = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  private lamps = new THREE.MeshBasicMaterial({ vertexColors: true });
  private board: THREE.MeshLambertMaterial;
  private sign: THREE.MeshLambertMaterial;
  private folk: Folk;

  constructor(private o: StationOpts) {
    this.board = new THREE.MeshLambertMaterial({
      map: picture(1024, 192, (g) => {
        boards(g, 1024, 192, 2, GREEN, 5);
        g.strokeStyle = CREAM;
        g.lineWidth = 10;
        g.strokeRect(16, 16, 992, 160);
        write(g, o.at.name.toUpperCase(), 512, 100, 118, 900, 800, CREAM);
      }),
    });
    this.sign = new THREE.MeshLambertMaterial({
      map: picture(512, 256, (g) => {
        boards(g, 512, 256, 3, GREEN, 9);
        g.strokeStyle = CREAM;
        g.lineWidth = 7;
        g.strokeRect(11, 11, 490, 234);
        write(g, o.at.name, 256, 92, 82, 430, 800, CREAM);
        write(g, 'STATION', 256, 186, 50, 430, 700, '#e9c46a');
      }),
    });
    this.buildPlatform();
    if (!o.at.end) this.buildRamp();
    this.buildHouse();
    this.buildSignalBox();
    this.buildWaterTower();
    this.buildSign();
    this.folk = new Folk(this.waiting(), 77);
    if (o.low) this.folk.setLow();
    this.group.add(this.folk.group);
  }

  /** beside the line at s, `out` meters from its middle on the station's side, in a frame that looks across the line at the road */
  private frame(s: number, out: number) {
    const { rail } = this.o;
    return across(rail, s, this.o.at.side, out);
  }

  private show(k: Kit | Sweep, mat: THREE.Material = this.solid) {
    const m = k.build(mat);
    if (!m) return;
    const lit = mat !== this.lamps && !this.o.low;
    m.traverse((x) => {
      x.castShadow = x.receiveShadow = lit;
    });
    this.group.add(m);
  }

  /** Build something in a frame beside the line, with a kit for what glows at dusk. */
  private at(s: number, out: number, up: number, draw: (k: Kit, g: Kit) => void) {
    const { x, y, z, ry } = this.frame(s, out);
    const k = new Kit();
    const g = this.o.dusk ? new Kit() : k;
    for (const kit of new Set([k, g])) kit.push(x, y + up, z, ry);
    draw(k, g);
    this.show(k);
    if (g !== k) this.show(g, this.lamps);
  }

  private get glass(): Col {
    return this.o.dusk ? '#ffcf7a' : '#5c7f93';
  }

  private buildPlatform() {
    const { rail, dusk } = this.o;
    const { s: mid, side } = this.o.at;
    const [a, b] = [mid - HALF_M, mid + HALF_M];
    const t = new Sweep(rail);
    const out = (l: number, u: number): [number, number] => [side * l, u];
    t.carry(a, b, [out(EDGE + 0.15, -1.2), out(EDGE + 0.15, TOP - 0.16), out(EDGE, TOP - 0.16), out(EDGE, TOP), out(EDGE + 0.75, TOP), out(EDGE + 0.95, TOP), out(BACK, TOP), out(BACK, -4.5)], [{ of: 'brick', color: BRICK }, STONE, STONE, { of: 'flags', color: '#d9cfba' }, '#f4f0e4', { of: 'flags', color: '#c3b69d' }, { of: 'brick', color: BRICK }], 3);
    for (const s of [a, b]) {
      const y = rail.at(s).y;
      t.face(t.point(s, side * EDGE, y - 4.5), t.point(s, side * BACK, y - 4.5), t.point(s, side * EDGE, y + TOP), t.point(s, side * BACK, y + TOP), { of: 'brick', color: BRICK });
    }
    this.show(t, this.both);

    // a fence along the back, clear of the house, and across each end but for the way in
    const rand = rng(31);
    const k = new Kit();
    const g = dusk ? new Kit() : k;
    const each = (s: number, l: number, draw: () => void) => {
      const f = this.frame(s, l);
      for (const kit of new Set([k, g])) kit.push(f.x, f.y + TOP, f.z, f.ry);
      draw();
      for (const kit of new Set([k, g])) kit.pop();
    };
    const back = BACK - 0.25;
    this.fence(k, [a + 0.2, back, TOP], [mid - HOUSE_M, back, TOP]);
    this.fence(k, [mid + HOUSE_M, back, TOP], [b - 0.2, back, TOP]);
    for (const e of [-1, 1]) {
      const s = mid + e * (HALF_M - 0.2);
      const { end } = this.o.at;
      const [from, to] = end === e ? [ROUND_OUT_M - WAY_IN_M, ROUND_OUT_M + WAY_IN_M] : !end && e > 0 ? [EDGE + 0.8, RAMP.back] : [0, 0];
      if (from > EDGE + 1) this.fence(k, [s, EDGE + 0.8, TOP], [s, from, TOP]);
      this.fence(k, [s, Math.max(to, EDGE + 0.8), TOP], [s, back, TOP]);
      if (!to) continue;
      // with a stouter post at each side of that
      for (const l of [from, to].filter((l) => l > EDGE + 1)) each(s, l, () => gatepost(k));
    }
    for (const at of [-31, -21, -12.5, 12.5, 21, 31]) each(mid + at, 5.6, () => streetLamp(k, g, 0, 0, 0, dusk));
    for (const at of [-26, -16.5, 16.5, 26]) {
      each(mid + at, 11, () => bench(k));
      for (const e of [-1, 1]) each(mid + at + e * 1.9, 11.2, () => tub(k, rand));
    }
    // luggage on a trolley, and churns waiting for the milk train
    each(mid + 9.6, 6.4, () => trolley(k));
    for (const [i, j] of [[0, 0], [0.6, 0.15], [0.25, 0.6]]) each(mid - 9.4 - i, 6.2 + j, () => {
      k.add(cyl(8, 0.42), '#b9c0c4', { sx: 0.42, sy: 0.62, sz: 0.42 });
      k.add(cyl(8, 0.36), '#a9b1b6', { y: 0.62, sx: 0.32, sy: 0.16, sz: 0.32 });
      k.add(CYL8, '#c9cfd2', { y: 0.78, sx: 0.3, sy: 0.07, sz: 0.3 });
    });
    for (const at of [-23.5, 23.5]) {
      each(mid + at, 8.2, () => {
        for (const e of [-1, 1]) k.add(BOX, CREAM, { x: e * 2.1, sx: 0.16, sy: 2.75, sz: 0.16 });
        k.add(SLAB, CREAM, { y: 2.3, z: -0.04, sx: 4.2, sy: 0.92, sz: 0.06 });
      });
      this.name(mid + at, 8.2, TOP + 2.3, 4, 0.75, 0.02);
    }
    this.show(k);
    if (g !== k) this.show(g, this.lamps);
  }

  /** A white fence from one spot to another, each so far along the line, out from it, and up from the rails. */
  private fence(k: Kit, from: [s: number, out: number, up: number], to: [s: number, out: number, up: number]) {
    const at = (t: number) => {
      const [s, out, up] = from.map((v, i) => v + (to[i] - v) * t);
      const f = this.frame(s, out);
      return new THREE.Vector3(f.x, f.y + up, f.z);
    };
    const n = Math.max(1, Math.round(at(0).distanceTo(at(1)) / PANEL_M));
    for (let i = 0; i < n; i++) {
      const [p, q] = [at(i / n), at((i + 1) / n)];
      const long = Math.hypot(q.x - p.x, q.z - p.z);
      k.push((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, Math.atan2(p.z - q.z, q.x - p.x));
      for (const y of [0.35, 0.85]) k.add(SLAB, CREAM, { y, sx: long + 0.02, sy: 0.09, sz: 0.05 });
      for (let j = 0; j < 6; j++) k.add(BOX, CREAM, { x: ((j + 0.5) / 6 - 0.5) * long, y: -0.06, z: 0.04, sx: 0.13, sy: 1.18, sz: 0.04 });
      k.pop();
    }
  }

  /** The way off the platform to the boards over the rails: a ramp along the line, and a landing at its foot. */
  private buildRamp() {
    const { rail } = this.o;
    const { s: mid, side, way } = this.o.at;
    const [top, foot, end] = [mid + HALF_M, way - RAMP.landing, way + RAMP.landing];
    const up = (s: number) => TOP * Math.min(1, Math.max(0, (foot - s) / (foot - top)));
    const t = new Sweep({ at: (s) => ({ ...rail.at(s), y: rail.at(s).y + up(s) }) });
    const outline = [[RAMP.edge, -1.5], [RAMP.edge, 0], [RAMP.edge + 0.3, 0], [RAMP.back, 0], [RAMP.back, -2.6]].map(([l, u]): [number, number] => [side * l, u]);
    const wall: Facing = { of: 'brick', color: BRICK };
    for (const [from, to] of [[top, foot], [foot, end]]) t.carry(from, to, outline, [wall, '#f4f0e4', { of: 'flags', color: '#c3b69d' }, wall], 3);
    const { y } = rail.at(end);
    t.face(t.point(end, side * RAMP.edge, y - 2.6), t.point(end, side * RAMP.back, y - 2.6), t.point(end, side * RAMP.edge, y), t.point(end, side * RAMP.back, y), wall);
    this.show(t, this.both);
    // a fence on the side away from the line, with a gap for the signalman's steps
    const k = new Kit();
    const l = RAMP.back - 0.12;
    const steps = mid + BOX_AT.s + BOX_AT.steps;
    this.fence(k, [top + 0.1, l, up(top)], [steps - 0.7, l, up(steps - 0.7)]);
    this.fence(k, [steps + 0.7, l, up(steps + 0.7)], [end - 0.1, l, 0]);
    this.fence(k, [end - 0.1, l, 0], [end - 0.1, RAMP.edge + 0.7, 0]);
    this.show(k);
  }

  /** The station's name by the road, where the way to it begins. */
  private buildSign() {
    const { terrain } = this.o;
    const { way, side } = this.o.at;
    const f = this.frame(way - SIGN.before, SIGN.off - STATION_OFF_M);
    const ry = f.ry + side * SIGN.turn;
    const [w, h, up] = [2.7, 1.35, terrain.nearest(f.x, f.z).roadY + 1.75];
    const k = new Kit();
    k.push(f.x, up, f.z, ry);
    const foot = terrain.heightAt(f.x, f.z) - up - 0.5;
    for (const e of [-1, 1]) {
      k.add(BOX, CREAM, { x: e * (w / 2 + 0.1), y: foot, sx: 0.17, sy: h / 2 + 0.2 - foot, sz: 0.17 });
      k.add(BLOB, CREAM, { x: e * (w / 2 + 0.1), y: h / 2 + 0.28, sx: 0.26, sy: 0.26, sz: 0.26 });
    }
    k.add(SLAB, GREEN, { z: -0.03, sx: w + 0.06, sy: h + 0.06, sz: 0.08 });
    this.show(k);
    // the same on its back
    const faces = [new THREE.PlaneGeometry(w, h).translate(0, 0, 0.02), new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(0, 0, -0.08)];
    const m = new THREE.Mesh(mergeGeometries(faces), this.sign);
    m.rotation.y = ry;
    m.position.set(f.x, up, f.z);
    m.receiveShadow = !this.o.low;
    this.group.add(m);
  }

  /** the station's name on a board, its middle `up` from the rails */
  private name(s: number, out: number, up: number, w: number, h: number, dz: number) {
    const f = this.frame(s, out);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.board);
    m.rotation.y = f.ry;
    m.position.set(f.x, f.y + up, f.z).add(new THREE.Vector3(0, 0, dz).applyAxisAngle(THREE.Object3D.DEFAULT_UP, f.ry));
    this.group.add(m);
  }

  private buildHouse() {
    const { s } = this.o.at;
    const window = this.glass;
    this.at(s, 11, TOP, (k, g) => {
      const [w, d, h] = [13, 5.2, 3.9];
      const front = d / 2;
      block(k, STONE, w + 0.2, 0.5, d + 0.2, { y: -0.05 });
      block(k, BRICK, w, h, d, {}, 'brick');
      block(k, STONE, w + 0.16, 0.24, d + 0.16, { y: h - 0.24 });
      gable(k, SLATE, { w, d, h: 2.3, y: h, trim: CREAM, wall: { of: 'brick', color: BRICK }, over: 0.45, eaves: 0.5 });
      for (const x of [-4.6, 4.6]) {
        block(k, BRICK, 0.8, 2.1, 0.7, { x, y: h + 1.2 }, 'brick');
        k.add(BOX, STONE, { x, y: h + 3.3, sx: 0.96, sy: 0.16, sz: 0.86 });
        for (const e of [-0.2, 0.2]) k.add(cyl(8, 0.4), '#c47a52', { x: x + e, y: h + 3.46, sx: 0.26, sy: 0.5, sz: 0.26 });
      }
      // a cross wing over the way in, with the clock in its gable
      k.push(0, 0, 0, Math.PI / 2);
      gable(k, SLATE, { w: d + 0.5, d: 4.2, h: 2, y: h, trim: CREAM, wall: { of: 'brick', color: BRICK }, over: 0.35, eaves: 0.3 });
      k.pop();
      onWall(k, g, 0, 0, front, 0, () => door(k, 1.5, 2.3, GREEN, STONE, CREAM, { g, window }));
      for (const x of [-5, -2.6, 2.6, 5]) onWall(k, g, x, 1.65, front, 0, () => pane(k, g, 1.1, 1.6, { window, trim: CREAM, head: 'arch' }));
      for (const x of [-4.4, -1.5, 1.5, 4.4]) onWall(k, g, x, 1.7, -front, Math.PI, () => pane(k, g, 1.1, 1.6, { window, trim: CREAM, head: 'lintel' }));
      for (const e of [-1, 1]) onWall(k, g, (e * w) / 2, 1.7, 0, (e * Math.PI) / 2, () => pane(k, g, 1.2, 1.6, { window, trim: CREAM, head: 'lintel' }));

      // the canopy, on iron posts, with a fringe of pointed boards
      const [deep, wide, y] = [4.6, 16, 3.2];
      lean(k, { of: 'metal', color: '#7f8f96' }, { w: wide, long: deep + 0.1, y: y + 0.42, z: front + deep / 2, tilt: 0.12 });
      k.add(SLAB, GREEN, { y: y + 0.08, z: front + deep, sx: wide, sy: 0.2, sz: 0.1 });
      const n = 54;
      for (let i = 0; i < n; i++) k.add(FRINGE, i % 2 ? CREAM : GREEN, { x: ((i + 0.5) / n - 0.5) * wide, y: y - 0.02, z: front + deep, sx: wide / n, sy: 0.42, sz: 0.05 });
      for (const e of [-1, 1]) for (let i = 0; i < 14; i++) k.add(FRINGE, i % 2 ? CREAM : GREEN, { x: (e * wide) / 2, y: y + 0.12 + (1 - i / 14) * 0.3, z: front + ((i + 0.5) / 14) * deep, ry: Math.PI / 2, sx: deep / 14, sy: 0.5, sz: 0.05 });
      for (const x of [-7.2, -3.6, 3.6, 7.2]) {
        k.add(CYL8, GREEN, { x, z: front + deep - 0.7, sx: 0.36, sy: 0.5, sz: 0.36 });
        k.add(CYL8, GREEN, { x, z: front + deep - 0.7, sx: 0.16, sy: y + 0.1, sz: 0.16 });
        k.add(cyl(8, 0.8), CREAM, { x, y: y - 0.75, z: front + deep - 0.7, sx: 0.2, sy: 0.14, sz: 0.2 });
        for (const e of [-1, 1]) k.tube(BOX, GREEN, new THREE.Vector3(x, y - 0.6, front + deep - 0.7), new THREE.Vector3(x + e * 0.65, y + 0.1, front + deep - 0.7), 0.08);
      }
      // hanging baskets between them
      const rand = rng(9);
      for (const x of [-5.4, 0, 5.4]) {
        k.tube(LINE, '#3a3d42', new THREE.Vector3(x, y + 0.1, front + deep - 0.7), new THREE.Vector3(x, y - 0.55, front + deep - 0.7), 0.03);
        k.add(BLOB, '#4f8a42', { x, y: y - 0.66, z: front + deep - 0.7, sx: 0.62, sy: 0.42, sz: 0.62 });
        for (let i = 0; i < 9; i++) k.add(BLOB, pick(rand, BLOOMS), { x: x + (rand() - 0.5) * 0.55, y: y - 0.6 + (rand() - 0.5) * 0.3, z: front + deep - 0.7 + (rand() - 0.5) * 0.55, sx: 0.17, sy: 0.15, sz: 0.17 });
      }
      // the clock, hung out where the whole platform can read it
      k.add(SLAB, GREEN, { x: 0, y: h + 0.95, z: front + 0.3, sx: 1.25, sy: 0.05, sz: 0.05 });
      onWall(k, g, 0, h + 0.85, front + 0.26, 0, () => clockFace(k, g, this.o.dusk));
    });
    this.name(s, 11, TOP + 3.98, 5.2, 0.8, 2.6 + 4.66);
  }

  /** Where the signalman works: brick below, windows all round above, up a flight of steps. */
  private buildSignalBox() {
    const window = this.glass;
    this.at(this.o.at.s + BOX_AT.s, BOX_AT.out, 0, (k, g) => {
      const [w, d, floor] = [5.4, 3.6, 2.5];
      block(k, BRICK, w, floor + 4, d, { y: -4 }, 'brick');
      k.add(BOX, CREAM, { y: floor, sx: w + 0.3, sy: 0.18, sz: d + 0.3 });
      block(k, CREAM, w, 0.75, d, { y: floor + 0.18 }, 'planks');
      k.add(BOX, '#3b3f42', { y: floor + 0.9, sx: w - 0.3, sy: 1.4, sz: d - 0.3 });
      for (const [ry, wide, out] of [[0, w, d / 2], [Math.PI, w, d / 2], [Math.PI / 2, d, w / 2], [-Math.PI / 2, d, w / 2]]) {
        onWall(k, g, Math.sin(ry) * out, floor + 1.6, Math.cos(ry) * out, ry, () => {
          g.add(SLAB, window, { z: -0.1, sx: wide - 0.2, sy: 1.35, sz: 0.04 });
          const n = Math.round(wide / 0.9);
          for (let i = 0; i <= n; i++) k.add(SLAB, CREAM, { x: (i / n - 0.5) * (wide - 0.12), sx: i % 2 ? 0.07 : 0.13, sy: 1.4, sz: 0.1 });
          k.add(SLAB, CREAM, { y: 0.1, z: -0.02, sx: wide, sy: 0.06, sz: 0.07 });
        });
      }
      k.add(BOX, CREAM, { y: floor + 2.28, sx: w + 0.1, sy: 0.16, sz: d + 0.1 });
      gable(k, SLATE, { w, d, h: 1.5, y: floor + 2.44, trim: CREAM, wall: { of: 'planks', color: CREAM }, over: 0.4, eaves: 0.45 });
      onWall(k, g, 0, 1.1, d / 2, 0, () => pane(k, g, 1, 1, { window, trim: CREAM, head: 'lintel' }));
      // the steps up its far end
      const [n, x] = [9, -this.o.at.side * BOX_AT.steps];
      for (let i = 0; i < n; i++) k.add(BOX, '#8a6a4c', { x, y: ((i + 0.6) / n) * floor, z: d / 2 + 1.6 - (i / n) * 2.8, sx: 0.95, sy: 0.07, sz: 0.34 });
      for (const e of [-0.48, 0.48]) k.tube(BOX, CREAM, new THREE.Vector3(x + e, 0.9, d / 2 + 1.7), new THREE.Vector3(x + e, floor + 1, d / 2 - 1.2), 0.07);
      for (const z of [d / 2 + 1.6, d / 2 - 1.2]) for (const e of [-0.48, 0.48]) k.add(BOX, CREAM, { x: x + e, y: -2, z, sx: 0.09, sy: z > d / 2 ? 2.95 : floor + 3, sz: 0.09 });
    });
  }

  private buildWaterTower() {
    this.at(this.o.at.s - HALF_M - 7, 5.6, 0, (k) => {
      drum(k, BRICK, 3, 8, { y: -4 }, 3.3, 14, 'brick');
      k.add(cyl(14), STONE, { y: 3.9, sx: 3.5, sy: 0.25, sz: 3.5 });
      k.add(cyl(14), '#4a6f7a', { y: 4.15, sx: 4.1, sy: 2.3, sz: 4.1 });
      for (const y of [4.2, 5.2, 6.35]) k.add(cyl(14), '#39565f', { y, sx: 4.22, sy: 0.12, sz: 4.22 });
      spire(k, SLATE, { wide: 4.5, h: 1.3, sides: 14, y: 6.45 });
      // the spout, swung back out of the train's way, with its chain
      k.tube(CYL8, '#39565f', new THREE.Vector3(0.9, 4.4, 1.5), new THREE.Vector3(2.9, 4.1, 2.1), 0.3);
      k.tube(CYL8, '#8a6a4c', new THREE.Vector3(2.9, 4.2, 2.1), new THREE.Vector3(3, 2.9, 2.1), 0.26);
      k.tube(LINE, '#2b2e36', new THREE.Vector3(2.2, 4.3, 1.9), new THREE.Vector3(2.2, 2.3, 1.9), 0.05);
      // a ladder up the side
      for (const e of [-0.22, 0.22]) k.add(BOX, '#2b2e36', { x: -2.15, y: -2, z: e, sx: 0.05, sy: 8.4, sz: 0.05 });
      for (let y = -0.6; y < 6.2; y += 0.42) k.add(SLAB, '#2b2e36', { x: -2.15, y, sx: 0.04, sy: 0.04, sz: 0.44 });
    });
  }

  private waiting(): Person[] {
    const { s, end, way } = this.o.at;
    const person = (at: number, out: number, turn: number, more: Partial<Person> = {}, up = TOP): Person => {
      const f = this.frame(s + at, out);
      return { x: f.x, y: f.y + up, z: f.z, ry: f.ry + turn, ...more };
    };
    const strollTo = (at: number, out: number, up = TOP) => {
      const { x, y, z } = person(at, out, 0, {}, up);
      return { x, y, z };
    };
    // on their way there: to the rails and back, or up to the end of the platform
    const [over, far, near] = [way - s, end * (HALF_M + 20), end * (HALF_M - 4)];
    const onTheWay = end
      ? [person(far, ROUND_OUT_M - 0.4, 0, { to: strollTo(near, ROUND_OUT_M - 0.4), speed: 0.9 }, TOP - 2)]
      : [
          person(over - 0.5, -16, 0, { to: strollTo(over - 0.5, -6.2, 0.03), speed: 0.9 }, 0.03),
          person(over + 0.6, -4.8, Math.PI + 0.3, { does: 'cheer' }, 0.03), person(over + 0.75, -5.6, Math.PI - 0.5, { size: 0.62, does: 'jump' }, 0.03),
          person(over - 0.4, 3.6, 0.3, { does: 'cheer' }, 0.03),
        ];
    return [
      ...onTheWay,
      // the stationmaster, out by the edge
      person(0.6, 4, 0.2, { shirt: '#24365c', does: 'cheer' }),
      person(-4.6, 5, 0.7), person(-5.6, 4.7, -0.9, { does: 'cheer' }), person(-5.1, 4.1, 2.8, { size: 0.62, does: 'jump' }),
      person(4.4, 4.6, 0.1, { does: 'cheer' }), person(5.4, 4.8, -0.4),
      person(-16.2, 10.9, 0, { pose: 'sit' }), person(-17, 10.9, 0.2, { pose: 'sit' }),
      person(16.2, 10.9, 0, { pose: 'sit' }), person(26.4, 10.9, -0.2, { pose: 'sit' }),
      person(12, 4.6, 0, { to: strollTo(28, 4.6), speed: 0.9 }), person(-28, 4.8, 0, { to: strollTo(-12, 4.8), speed: 0.8 }),
      person(19.5, 6.6, -0.6), person(20.5, 6.4, 0.9, { does: 'cheer' }),
    ];
  }

  /** `x`, `z` is where the rider is. */
  update(time: number, x: number, z: number) {
    this.folk.update(time, x, z);
  }

  dispose() {
    this.board.map!.dispose();
    this.sign.map!.dispose();
  }
}

/** What stands all along the line: the telegraph poles, and the signals. */
export class Lineside {
  readonly group = new THREE.Group();
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private arms: { s: number; arm: THREE.Object3D; up: number }[] = [];

  constructor(private o: LinesideOpts) {
    this.buildPoles();
    this.buildSignals();
  }

  private show(k: Kit) {
    const m = k.build(this.solid);
    if (!m) return;
    m.traverse((x) => {
      x.castShadow = x.receiveShadow = !this.o.low;
    });
    this.group.add(m);
  }

  private buildPoles() {
    const { rail, terrain, low } = this.o;
    const poles = polesOn(rail, terrain);
    for (let from = 0; from < poles.length; from += LOT) {
      const k = new Kit();
      poles.slice(from, from + LOT).forEach((p, i) => {
        k.add(cyl(6, 0.36), '#6d543f', { x: p.x, y: p.ground - 1.5, z: p.z, sx: 0.32, sy: p.top - p.ground + 1.5, sz: 0.32 });
        k.push(p.x, p.top, p.z, p.ry);
        for (const [y, w] of [[-0.45, 2.1], [-1.05, 1.7]]) {
          k.add(SLAB, '#5d4735', { y, z: 0.17, sx: w, sy: 0.13, sz: 0.1 });
          for (const e of [-1, -0.45, 0.45, 1]) k.add(CYL8, '#e6efe9', { x: (e * w) / 2.15, y: y + 0.06, z: 0.17, sx: 0.09, sy: 0.17, sz: 0.09 });
        }
        k.pop();
        const next = poles[from + i + 1];
        for (const wire of (!low && next && wiresTo(p, next)) || []) for (let j = 1; j < wire.length; j++) k.tube(LINE, '#4a4d52', wire[j - 1], wire[j], WIRE_M);
      });
      this.show(k);
    }
  }

  /** A signal's arm goes up to let the train by. */
  private buildSignals() {
    const { rail } = this.o;
    const arm = new Kit();
    arm.add(SLAB, '#c8382c', { x: 0.95, sx: 1.7, sy: 0.32, sz: 0.06 });
    arm.add(SLAB, '#f6f1e4', { x: 1.4, sx: 0.2, sy: 0.33, sz: 0.075 });
    arm.add(CYL12, '#2b2e36', { x: -0.22, z: -0.05, rx: Math.PI / 2, sx: 0.4, sy: 0.1, sz: 0.4 });
    // they share one shape, so none of them may leave out its small parts (farParts.ts)
    const shape = arm.build(this.solid, { inOrder: true })!;
    const k = new Kit();
    for (const { s, l } of signalsFor(rail)) {
      const p = rail.at(s);
      const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
      const ry = Math.atan2(-p.dx, -p.dz);
      k.push(x, p.y - 3, z, ry);
      k.add(cyl(6, 0.36), CREAM, { sx: 0.3, sy: 9.4, sz: 0.3 });
      k.add(BOX, '#2b2e36', { sx: 0.42, sy: 3.6, sz: 0.42 });
      k.add(cyl(6, 0.05), '#c8382c', { y: 9.4, sx: 0.26, sy: 0.55, sz: 0.26 });
      for (const e of [-0.2, 0.2]) k.add(BOX, '#3b3f42', { x: e, y: 3, z: -0.26, sx: 0.04, sy: 5.8, sz: 0.04 });
      for (let y = 3.2; y < 8.6; y += 0.45) k.add(SLAB, '#3b3f42', { y, z: -0.26, sx: 0.42, sy: 0.04, sz: 0.04 });
      k.pop();
      const a = shape.clone();
      a.position.set(x, p.y + 5.7, z);
      a.rotation.set(0, ry, 0, 'YXZ');
      a.castShadow = !this.o.low;
      this.group.add(moves(a));
      this.arms.push({ s, arm: a, up: 0 });
    }
    this.show(k);
  }

  /** `train` is where the train is along the line, if it's out. */
  update(dt: number, train: number | null) {
    for (const a of this.arms) {
      const to = train !== null && Math.abs(train - a.s) < 420 ? 0.75 : 0;
      if (a.up === to) continue;
      a.up += Math.max(-dt, Math.min(dt, to - a.up));
      a.arm.rotation.z = a.up;
    }
  }
}

/** a board with a pointed end, hanging down from y = 0 */
const FRINGE = (() => {
  const s = new THREE.Shape([[-0.5, 0], [-0.5, -0.6], [0, -1], [0.5, -0.6], [0.5, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
})();

function clockFace(k: Kit, g: Kit, dusk: boolean) {
  k.add(CYL12, '#2b2e36', { z: 0, rx: Math.PI / 2, sx: 1.05, sy: 0.12, sz: 1.05 });
  g.add(CYL12, dusk ? '#ffe9b8' : '#fbf7ea', { z: 0.06, rx: Math.PI / 2, sx: 0.88, sy: 0.08, sz: 0.88 });
  for (const [turn, long, w] of [[-0.9, 0.22, 0.06], [0.6, 0.34, 0.045]]) k.add(SLAB, '#22252a', { x: (Math.sin(-turn) * long) / 2, y: (Math.cos(turn) * long) / 2, z: 0.16, rz: turn, sx: w, sy: long, sz: 0.02 });
}

/** a slatted seat with iron ends, its back to the wall */
export function bench(k: Kit) {
  for (const e of [-1, 1]) {
    k.add(BOX, '#2b2e36', { x: e * 0.85, sx: 0.07, sy: 0.45, sz: 0.5 });
    k.add(SLAB, '#2b2e36', { x: e * 0.85, y: 0.7, z: -0.27, rx: -0.15, sx: 0.07, sy: 0.6, sz: 0.06 });
  }
  for (const z of [-0.18, 0, 0.18]) k.add(SLAB, GREEN, { y: 0.47, z, sx: 1.95, sy: 0.05, sz: 0.14 });
  for (const y of [0.66, 0.88]) k.add(SLAB, GREEN, { y, z: -0.24 - (y - 0.6) * 0.15, rx: -0.15, sx: 1.95, sy: 0.15, sz: 0.05 });
}

/** half a barrel of flowers */
export function tub(k: Kit, rand: () => number) {
  k.add(cyl(10, 0.5), '#8a5f3c', { sx: 0.75, sy: 0.45, sz: 0.75 });
  k.add(cyl(10), '#3b3f42', { y: 0.26, sx: 0.78, sy: 0.06, sz: 0.78 });
  k.add(BLOB, '#4f8a42', { y: 0.55, sx: 0.8, sy: 0.55, sz: 0.8 });
  for (let i = 0; i < 9; i++) {
    const a = rand() * 6.3;
    k.add(BLOB, pick(rand, BLOOMS), { x: Math.cos(a) * 0.3, y: 0.62 + rand() * 0.2, z: Math.sin(a) * 0.3, sx: 0.18, sy: 0.16, sz: 0.18 });
  }
}

/** beside the way through a fence */
function gatepost(k: Kit) {
  k.add(BOX, CREAM, { y: -0.1, sx: 0.24, sy: 1.5, sz: 0.24 });
  k.add(BOX, CREAM, { y: 1.38, sx: 0.34, sy: 0.08, sz: 0.34 });
  k.add(BLOB, CREAM, { y: 1.58, sx: 0.28, sy: 0.28, sz: 0.28 });
}

export function trolley(k: Kit) {
  k.add(SLAB, '#8a6a4c', { y: 0.5, sx: 1.9, sy: 0.08, sz: 0.95 });
  for (const x of [-0.65, 0.65]) for (const z of [-0.42, 0.42]) k.add(CYL12, '#2b2e36', { x, y: 0.22, z: z - 0.04, rx: Math.PI / 2, sx: 0.44, sy: 0.08, sz: 0.44 });
  k.add(SLAB, '#8a6a4c', { x: -0.95, y: 0.95, sx: 0.06, sy: 0.9, sz: 0.9 });
  for (const [x, y, z, w, h, d, c] of [[-0.4, 0.54, 0, 0.8, 0.5, 0.6, '#7a4630'], [0.45, 0.54, 0.05, 0.65, 0.42, 0.55, '#a8743f'], [-0.35, 1.04, 0, 0.62, 0.3, 0.5, '#3f5f7a']] as const) {
    k.add(BOX, c, { x, y, z, sx: w, sy: h, sz: d });
    for (const e of [-0.28, 0.28]) k.add(BOX, '#d8b67a', { x: x + e * w, y: y - 0.005, z, sx: 0.05, sy: h + 0.02, sz: d + 0.02 });
  }
}
