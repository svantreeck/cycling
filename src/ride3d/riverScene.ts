/**
 * Willow Valley's river as you see it, along the course river.ts lays out: the moving water and its two lakes, the
 * bridges that carry the road over it, and the willows, reeds and ducks along its banks.
 */
import * as THREE from 'three';
import { routeAt, type Route } from '../game/routes';
import { BLOB, BOX, CONE4, CYL8, Kit, pick, rng, ROCK, type Col } from './kit';
import { blocked, type Placed } from './landmarkPlan';
import type { Lake, River } from './river';
import { Sweep } from './sweep';
import type { Terrain } from './terrain';

/** things along the banks are drawn in lengths of about this (m), so the graphics card can skip those out of view */
const PIECE_M = 480;
/** the water is drawn this far past its edge, into the bank (m) */
const UNDER_BANK_M = 5;

const STONE = ['#b7ab92', '#aca087', '#c1b69e'];
const STONE_DARK = '#7f7664';
const COPING = '#d6ccb4';
const WOOD = ['#7a5a40', '#86654a', '#6e5039'];
const WOOD_DARK = '#4d3828';

export interface RiverSceneOpts {
  route: Route;
  terrain: Terrain;
  river: River;
  plan: Placed[];
  dusk: boolean;
  low: boolean;
  /** height of the ground as drawn */
  ground: (x: number, z: number) => number;
}

export class RiverScene {
  readonly group = new THREE.Group();
  private clock = { value: 0 };
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private masonry = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  /** its faces are seen from both sides, so their shadows are cast from a little further back, or they'd speckle themselves */
  private shade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 8 });
  private ducks?: { mesh: THREE.InstancedMesh; at: { lake: Lake; r: number; a: number; turn: number; bob: number }[] };

  constructor(private o: RiverSceneOpts) {
    this.buildWater();
    o.river.crossings.forEach((c, i) => this.buildBridge(o.terrain.bridges[i], c.d, c.kind));
    this.buildWillows();
    this.buildReeds();
    this.buildStones();
    this.buildLakesides();
    if (!o.low) this.buildDucks();
  }

  // ------------------------------------------------------------ water

  /**
   * Water with streaks of light and shade drifting along it at `speed` m/s. Each point carries `flow`: metres along the
   * stream and across it, and 0 in the middle to 1 at the edge.
   */
  private water(speed: number) {
    const mat = new THREE.MeshPhongMaterial({ color: this.o.dusk ? '#5c7690' : '#4a94bd', specular: this.o.dusk ? '#ff9f68' : '#8fb4c4', shininess: 60 });
    const shallow = new THREE.Color(this.o.dusk ? '#8c9a9c' : '#74b7bb');
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.clock;
      sh.uniforms.uShallow = { value: shallow };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 flow;\nvarying vec3 vFlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = flow;');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vFlow;
uniform float uTime;
uniform vec3 uShallow;
float cell(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// a random shade for each long triangle of the surface
float facet(vec2 p) { vec2 q = vec2(p.x + p.y * 0.5, p.y); vec2 c = floor(q); vec2 f = q - c; return cell(c * 2.0 + step(1.0, f.x + f.y)); }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{
  // fading out far away, where they'd shimmer, and close by, where they'd look like shards
  float seen = (1.0 - smoothstep(60.0, 260.0, vViewPosition.z)) * (0.3 + 0.7 * smoothstep(8.0, 45.0, vViewPosition.z));
  float a = facet(vec2((vFlow.x - uTime * ${speed.toFixed(2)}) / 5.0, vFlow.y / 1.5));
  float b = facet(vec2((vFlow.x - uTime * ${(speed * 1.6).toFixed(2)}) / 3.2 + 40.0, vFlow.y / 1.1 + 9.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, uShallow, smoothstep(0.55, 1.0, vFlow.z) * 0.75);
  diffuseColor.rgb *= 1.0 + seen * ((a - 0.5) * 0.2 + step(0.9, b) * 0.5);
}`,
        );
    };
    // each speed is a shader of its own
    mat.customProgramCacheKey = () => `water ${speed}`;
    return mat;
  }

  private buildWater() {
    const { river, low } = this.o;
    const add = (pos: number[], flow: number[], idx: number[], mat: THREE.Material) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = !low;
      this.group.add(m);
    };
    const stream = this.water(1.5);
    const STEP = 6;
    // from a little way into one lake to a little way into the other
    const [from, to] = [river.lakes[0].r * 0.8, river.lengthM - river.lakes[1].r * 0.8];
    const n = Math.ceil((to - from) / PIECE_M);
    for (let k = 0; k < n; k++) {
      const [pos, flow, idx]: number[][] = [[], [], []];
      const len = (to - from) / n;
      const rows = Math.ceil(len / STEP);
      for (let i = 0; i <= rows; i++) {
        const s = from + len * (k + i / rows);
        const p = river.at(s);
        const half = river.half(s);
        // a touch above the lakes' own water, which it runs into
        for (const u of [-1 - UNDER_BANK_M / half, -1, -0.5, 0.5, 1, 1 + UNDER_BANK_M / half]) {
          pos.push(p.x - p.dz * u * half, p.y + 0.03, p.z + p.dx * u * half);
          flow.push(s, u * half, Math.min(1, Math.abs(u)));
        }
        if (!i) continue;
        for (let j = 0; j < 5; j++) {
          const a = i * 6 + j;
          idx.push(a - 6, a - 5, a, a - 5, a + 1, a);
        }
      }
      add(pos, flow, idx, stream);
    }
    const still = this.water(0.25);
    for (const l of river.lakes) {
      const [pos, flow, idx]: number[][] = [[l.x, l.level, l.z], [l.x, l.z, 0], []];
      const N = 48;
      for (let i = 0; i < N; i++)
        for (const [r, e] of [[0.7, 0.3], [1.28, 1]]) {
          const a = (i / N) * Math.PI * 2;
          const [x, z] = [l.x + Math.cos(a) * l.r * r, l.z + Math.sin(a) * l.r * r];
          pos.push(x, l.level, z);
          flow.push(x, z, e);
        }
      for (let i = 0; i < N; i++) {
        const [a, b] = [1 + i * 2, 1 + ((i + 1) % N) * 2];
        idx.push(0, b, a, a, b, a + 1, b, b + 1, a + 1);
      }
      add(pos, flow, idx, still);
    }
  }

  // ------------------------------------------------------------ bridges

  private buildBridge([a, b]: [number, number], over: number, kind: 'timber' | 'stone') {
    const t = new Sweep({ at: (d) => routeAt(this.o.route, d) });
    // on to firm ground at both ends
    const ends: [number, number] = [a - 6, b + 6];
    if (kind === 'stone') this.stoneBridge(t, ends, over);
    else this.timberBridge(t, ends);
    const m = t.build(this.masonry)!;
    m.castShadow = m.receiveShadow = !this.o.low;
    m.customDepthMaterial = this.shade;
    this.group.add(m);
  }

  private roadY(d: number) {
    return routeAt(this.o.route, d).y;
  }

  private groundAt(d: number, l: number) {
    const p = routeAt(this.o.route, d);
    return this.o.ground(p.x - p.dz * l, p.z + p.dx * l);
  }

  /** a block standing on the ground under the road, `half` long and `wide` to each side of `l`, up to `hi` below the road */
  private block(t: Sweep, d: number, l: number, half: number, wide: number, lo: number, hi: number, color: Col) {
    const c = [[-half, l - wide], [half, l - wide], [half, l + wide], [-half, l + wide], [-half, l - wide]] as const;
    for (let k = 0; k < 4; k++) t.face(t.point(d + c[k][0], c[k][1], lo), t.point(d + c[k + 1][0], c[k + 1][1], lo), t.point(d + c[k][0], c[k][1], hi), t.point(d + c[k + 1][0], c[k + 1][1], hi), color);
    t.face(t.point(d - half, l - wide, hi), t.point(d + half, l - wide, hi), t.point(d - half, l + wide, hi), t.point(d + half, l + wide, hi), color);
  }

  /** Low stone arches from bank to bank, an odd number so that one spans the middle of the river. */
  private stoneBridge(t: Sweep, [from, to]: [number, number], over: number) {
    const W = 4.15;
    const PIER = 1.7;
    const CROWN = 0.95;
    const side = Math.max(over - from, to - over);
    const n = Math.max(1, Math.round((side / 11.5 - 0.5))) * 2 + 1;
    const len = (side * 2) / n;
    const start = over - side;
    const water = this.o.river.at(this.o.river.sAt(over)).y;
    for (let i = 0; i < n; i++) {
      const [a, b] = [start + i * len, start + (i + 1) * len];
      const mid = (a + b) / 2;
      const r = len / 2 - PIER / 2;
      // half an ellipse: as tall as there's room for
      const rise = Math.min(r, Math.max(1.2, this.roadY(mid) - CROWN - water - 0.7));
      const N = 14;
      const curve = (k: number, grow = 0): [number, number] => {
        const an = (k / N) * Math.PI;
        const s = mid - Math.cos(an) * (r + grow);
        return [s, this.roadY(s) - CROWN - rise + Math.sin(an) * (rise + grow)];
      };
      for (let k = 0; k < N; k++) {
        const [[s0, y0], [s1, y1]] = [curve(k), curve(k + 1)];
        for (const g of [-1, 1]) {
          t.face(t.point(s0, g * W, y0), t.point(s1, g * W, y1), t.point(s0, g * W, this.roadY(s0)), t.point(s1, g * W, this.roadY(s1)), STONE[(k * 5 + i) % 3]);
          // the ring of long stones round the arch
          const [[m0, v0], [m1, v1]] = [curve(k, 0.5), curve(k + 1, 0.5)];
          t.face(t.point(s0, g * (W + 0.08), y0), t.point(s1, g * (W + 0.08), y1), t.point(m0, g * (W + 0.08), v0), t.point(m1, g * (W + 0.08), v1), k % 2 ? COPING : '#c4b99f');
        }
        t.face(t.point(s0, -W, y0), t.point(s1, -W, y1), t.point(s0, W, y0), t.point(s1, W, y1), STONE_DARK);
      }
    }
    for (let i = 0; i <= n; i++) {
      const d = start + i * len;
      const foot = Math.min(this.groundAt(d, -W), this.groundAt(d, 0), this.groundAt(d, W)) - 1.5;
      this.block(t, d, 0, PIER / 2, W, foot, this.roadY(d) - 0.05, STONE[i % 3]);
      if (i === 0 || i === n) continue;
      // a pointed cutwater on each side, splitting the stream, with a sloping cap
      const top = Math.max(water + 1.3, this.roadY(d) - 3.1);
      for (const g of [-1, 1]) {
        const [l0, l1] = [g * W, g * (W + 1.5)];
        const q = (s: number, l: number, y: number) => t.point(d + s, l, y);
        for (const e of [-1, 1]) {
          t.face(q(e * (PIER / 2 + 0.15), l0, foot), q(0, l1, foot), q(e * (PIER / 2 + 0.15), l0, top), q(0, l1, top), STONE[(i + 1) % 3]);
          t.face(q(e * (PIER / 2 + 0.15), l0, top), q(0, l1, top), q(0, l0, top + 1.1), q(0, l0, top + 1.1), COPING);
        }
      }
    }
    // the parapets, on a string course, with a coping and a pillar at each end
    const end = start + n * len;
    for (const g of [-1, 1]) {
      const at = (l: number) => g * l;
      t.carry(start, end, [[at(3.4), 0.02], [at(3.72), 0.02]], [STONE_DARK]);
      t.carry(start, end, [[at(W), -0.38], [at(W + 0.14), -0.3], [at(W + 0.14), -0.06], [at(W), 0]], [COPING]);
      t.carry(start, end, [[at(3.72), 0], [at(3.72), 0.72]], [STONE[1]], 3);
      t.carry(start, end, [[at(W), 0], [at(W), 0.72]], [STONE[0]], 3);
      t.carry(start, end, [[at(3.66), 0.7], [at(3.66), 0.88], [at(W + 0.08), 0.88], [at(W + 0.08), 0.7]], [COPING]);
      for (const d of [start, end]) {
        const y = this.roadY(d);
        this.block(t, d, at(3.98), 0.5, 0.42, y - 2.4, y + 1.15, STONE[2]);
        this.block(t, d, at(3.98), 0.6, 0.52, y + 1.15, y + 1.35, COPING);
      }
    }
  }

  /** A low timber bridge on rows of piles, with a railing each side. */
  private timberBridge(t: Sweep, [from, to]: [number, number]) {
    const n = Math.round((to - from) / 6.5);
    const len = (to - from) / n;
    // beams under the edges of the road, and a boarded kerb
    for (const g of [-1, 1]) {
      const at = (l: number) => g * l;
      t.carry(from, to, [[at(4.05), -0.12], [at(4.05), -0.78], [at(3.6), -0.78], [at(3.6), -0.12]], [WOOD[0], WOOD_DARK, WOOD_DARK]);
      for (let d = from; d < to - 0.4; d += 0.8) t.face(t.point(d, at(3.42), 0.02 + this.roadY(d)), t.point(d + 0.76, at(3.42), 0.02 + this.roadY(d)), t.point(d, at(4.15), 0.02 + this.roadY(d)), t.point(d + 0.76, at(4.15), 0.02 + this.roadY(d)), WOOD[Math.round(d * 7) % 3]);
      t.carry(from, to, [[at(4.15), 0.02], [at(4.15), -0.14]], [WOOD_DARK]);
    }
    t.carry(from, to, [[-3.6, -0.3], [3.6, -0.3]], [WOOD_DARK]);
    for (let i = 0; i <= n; i++) {
      const d = from + i * len;
      const y = this.roadY(d);
      const feet = [-3.5, 0, 3.5].map((l) => this.groundAt(d, l) - 1);
      t.beam(t.point(d, -4.3, y - 0.98), t.point(d, 4.3, y - 0.98), 0.42, WOOD[1]);
      [-3.5, 0, 3.5].forEach((l, k) => t.beam(t.point(d, l * 1.04, feet[k]), t.point(d, l, y - 0.8), 0.44, WOOD[(i + k) % 3]));
      // crossed braces where there's height for them
      if (y - Math.max(...feet) > 3) {
        t.beam(t.point(d + 0.25, -3.5, y - 1.2), t.point(d + 0.25, 0, y - 2.7), 0.2, WOOD[2]);
        t.beam(t.point(d + 0.25, 3.5, y - 1.2), t.point(d + 0.25, 0, y - 2.7), 0.2, WOOD[2]);
      }
      for (const g of [-1, 1]) t.beam(t.point(d, g * 4.02, y - 0.7), t.point(d, g * 4.02, y + 1.12), 0.24, WOOD[0]);
    }
    for (let i = 0; i < n; i++)
      for (const g of [-1, 1]) {
        const [a, b] = [from + i * len, from + (i + 1) * len];
        const mid = (a + b) / 2;
        const p = (d: number, up: number) => t.point(d, g * 4.02, this.roadY(d) + up);
        t.beam(p(mid, -0.4), p(mid, 1.0), 0.16, WOOD[1]);
        t.beam(p(a, 1.05), p(b, 1.05), 0.18, WOOD[1]);
        t.beam(p(a, 0.55), p(b, 0.55), 0.12, WOOD[2]);
      }
  }

  // ------------------------------------------------------------ along the banks

  /** Put one shape in many places, in lengths along the river. `at` is where each one goes, by distance along it. */
  private plant(shape: THREE.BufferGeometry, at: { s: number; m: THREE.Matrix4; c?: THREE.Color }[], shadows = false) {
    const lots = new Map<number, typeof at>();
    for (const p of at) {
      const k = Math.floor(p.s / PIECE_M);
      lots.set(k, [...(lots.get(k) ?? []), p]);
    }
    for (const ps of lots.values()) {
      const mesh = new THREE.InstancedMesh(shape, this.solid, ps.length);
      ps.forEach((p, i) => {
        mesh.setMatrixAt(i, p.m);
        if (p.c) mesh.setColorAt(i, p.c);
      });
      mesh.castShadow = shadows && !this.o.low;
      mesh.receiveShadow = !this.o.low;
      this.group.add(mesh);
    }
  }

  /** a random spot by the river, `out` metres from its edge, on the bank further from the road or the nearer one */
  private spot(rand: () => number, out: number, far: boolean) {
    const { river, terrain } = this.o;
    const s = rand() * river.lengthM;
    const p = river.at(s);
    const l = river.half(s) + out;
    const banks = [1, -1].map((g) => ({ x: p.x - p.dz * l * g, z: p.z + p.dx * l * g }));
    const dists = banks.map((b) => terrain.nearest(b.x, b.z).dist);
    const k = dists[0] > dists[1] === far ? 0 : 1;
    const w = terrain.water(banks[k].x, banks[k].z)!;
    // not in a lake, nor on the road's own bank
    if (Math.abs(w.edge - out) > 2.5 || dists[k] < 12) return null;
    return { s, ...banks[k], level: w.level };
  }

  private buildWillows() {
    const rand = rng(211);
    const { river, plan, ground, low } = this.o;
    const at: { s: number; m: THREE.Matrix4; c: THREE.Color }[] = [];
    const taken: { x: number; z: number }[] = [];
    const tones = ['#ffffff', '#e9f2d2', '#f6f0c4', '#dcebd0'].map((h) => new THREE.Color(h));
    for (let tries = 0; tries < 1200 && at.length < (low ? 45 : 85); tries++) {
      // nearly all across the river, so the water stays in view
      const p = this.spot(rand, 3 + rand() * 4, rand() < 0.9);
      if (!p || river.bridgeDist(p.x, p.z) < 32 || blocked(plan, p.x, p.z, 4)) continue;
      if (taken.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 13)) continue;
      taken.push(p);
      const size = 0.8 + rand() * 0.45;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, ground(p.x, p.z) - 0.3, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.3), new THREE.Vector3(size, size * (0.9 + rand() * 0.2), size));
      at.push({ s: p.s, m, c: pick(rand, tones) });
    }
    this.plant(willow(low), at, true);
  }

  private buildReeds() {
    const rand = rng(223);
    const k = new Kit();
    for (let i = 0; i < 9; i++) {
      const [x, z, h] = [(rand() - 0.5) * 1.8, (rand() - 0.5) * 1.8, 1.1 + rand() * 0.9];
      k.add(CONE4, pick(rand, ['#6f9a45', '#88a850', '#5f8a3e']), { x, z, ry: rand() * 3, rx: (rand() - 0.5) * 0.25, rz: (rand() - 0.5) * 0.25, sx: 0.13, sy: h, sz: 0.13 });
      // a bulrush here and there
      if (i % 3 === 0) k.add(BOX, '#5f3d24', { x, y: h * 0.82, z, sx: 0.075, sy: 0.3, sz: 0.075 });
    }
    const clump = k.build(this.solid)!.geometry;
    const at: { s: number; m: THREE.Matrix4 }[] = [];
    const { river, low } = this.o;
    const N = low ? 170 : 520;
    for (let tries = 0; tries < N * 3 && at.length < N; tries++) {
      // in beds, a few clumps together
      const s = rand() * river.lengthM;
      const g = rand() < 0.5 ? -1 : 1;
      for (let j = 0; j < 5; j++) {
        const sj = Math.min(river.lengthM, s + rand() * 9);
        const p = river.at(sj);
        const l = g * (river.half(sj) - 1.4 + rand() * 1.6);
        const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
        const w = river.water(x, z)!;
        if (w.edge < -2 || river.bridgeDist(x, z) < 16) continue;
        const size = 0.75 + rand() * 0.6;
        at.push({ s: sj, m: new THREE.Matrix4().compose(new THREE.Vector3(x, Math.max(w.level - 0.25, this.o.ground(x, z) - 0.1), z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.3), new THREE.Vector3(size, size, size)) });
      }
    }
    // and round the lakes
    for (const [i, lake] of river.lakes.entries())
      for (let n = 0; n < (low ? 25 : 70); n++) {
        const a = rand() * Math.PI * 2;
        // find the water's edge that way
        let r = lake.r * 0.7;
        while (r < lake.r * 1.4 && river.water(lake.x + Math.cos(a) * r, lake.z + Math.sin(a) * r)!.edge < -0.8) r += 0.8;
        const [x, z] = [lake.x + Math.cos(a) * r, lake.z + Math.sin(a) * r];
        const size = 0.8 + rand() * 0.7;
        at.push({ s: i ? river.lengthM : 0, m: new THREE.Matrix4().makeScale(size, size, size).setPosition(x, lake.level - 0.25, z) });
      }
    this.plant(clump, at);
  }

  private buildStones() {
    const rand = rng(227);
    const { river, low } = this.o;
    const k = new Kit();
    k.add(ROCK, '#ffffff', { sy: 0.7 });
    const at: { s: number; m: THREE.Matrix4; c: THREE.Color }[] = [];
    const tones = ['#8f8a80', '#a39d90', '#7d786f'].map((h) => new THREE.Color(h));
    for (let i = 0; i < (low ? 90 : 220); i++) {
      const s = rand() * river.lengthM;
      const p = river.at(s);
      const l = (rand() < 0.5 ? -1 : 1) * (river.half(s) + (rand() - 0.55) * 3);
      const size = 0.4 + rand() ** 2 * 1.7;
      const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
      at.push({ s, m: new THREE.Matrix4().compose(new THREE.Vector3(x, this.o.ground(x, z) + size * 0.12, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * 6, (rand() - 0.5) * 0.5)), new THREE.Vector3(size, size, size * (0.7 + rand() * 0.5))), c: pick(rand, tones) });
    }
    this.plant(k.build(this.solid)!.geometry, at);
  }

  /** On each lake: lily pads, and a jetty on the side the road is, with a rowing boat tied to it. */
  private buildLakesides() {
    const rand = rng(229);
    const { river, terrain, route } = this.o;
    const k = new Kit();
    river.lakes.forEach((lake, i) => {
      const road = routeAt(route, river.dAt(i ? river.lengthM : 0));
      const to = Math.atan2(road.x - lake.x, road.z - lake.z) + (i ? 0.7 : -0.7);
      let r = lake.r * 0.6;
      while (terrain.water(lake.x + Math.sin(to) * r, lake.z + Math.cos(to) * r)!.edge < 1.5) r += 0.5;
      k.push(lake.x, lake.level, lake.z, to);
      const [z0, z1] = [r - 13, r + 2];
      k.add(BOX, WOOD[1], { y: 0.55, z: (z0 + z1) / 2, sx: 2, sy: 0.16, sz: z1 - z0 });
      for (let z = z0 + 0.4; z < z1; z += 3) for (const s of [-1, 1]) k.add(BOX, WOOD_DARK, { x: s * 0.95, y: -2.4, z, sx: 0.24, sy: 3.5, sz: 0.24 });
      // the boat: a hull that narrows at both ends, with two thwarts
      k.push(2.5, -0.12, z0 + 4, 0.12);
      for (const s of [-1, 1]) {
        k.add(BOX, '#a8432c', { x: s * 0.62, y: 0, sx: 0.12, sy: 0.55, sz: 2.4 });
        for (const e of [-1, 1]) k.add(BOX, '#a8432c', { x: s * 0.33, y: 0, z: e * 1.62, ry: -s * e * 0.68, sx: 0.12, sy: 0.6, sz: 1 });
      }
      k.add(BOX, WOOD[2], { y: 0, sx: 1.2, sy: 0.12, sz: 2.8 });
      for (const z of [-0.7, 0.6]) k.add(BOX, '#d8c39a', { y: 0.36, z, sx: 1.2, sy: 0.08, sz: 0.32 });
      k.pop();
      for (let n = 0; n < 34; n++) {
        // in drifts near the shore, away from the jetty
        const a = Math.PI * (0.55 + Math.floor(rand() * 3) * 0.42) + rand() * 0.35;
        const rr = lake.r * (0.62 + rand() * 0.2);
        const [x, z] = [Math.sin(a) * rr, Math.cos(a) * rr];
        const size = 0.8 + rand() * 0.9;
        k.add(CYL8, pick(rand, ['#4f8a42', '#5f9a4a', '#477d3c']), { x, y: 0.03, z, ry: rand() * 3, sx: size, sy: 0.05, sz: size });
        if (rand() < 0.3) k.add(CONE4, pick(rand, ['#fbe3ec', '#ffffff', '#f3b7cc']), { x, y: 0.38, z, rx: Math.PI, sx: 0.42, sy: 0.3, sz: 0.42 });
      }
      k.pop();
    });
    const m = k.build(this.solid)!;
    m.castShadow = m.receiveShadow = !this.o.low;
    this.group.add(m);
  }

  private buildDucks() {
    const rand = rng(233);
    const k = new Kit();
    k.add(BLOB, '#8a6a4c', { y: 0.14, sx: 0.42, sy: 0.32, sz: 0.8 });
    k.add(BLOB, '#e8e0d0', { y: 0.12, z: 0.22, sx: 0.36, sy: 0.3, sz: 0.4 });
    k.add(CONE4, '#6b5038', { y: 0.16, z: -0.3, rx: -1.1, sx: 0.24, sy: 0.4, sz: 0.12 });
    k.add(BLOB, '#1f6b4a', { y: 0.5, z: 0.36, sx: 0.24, sy: 0.26, sz: 0.28 });
    k.add(BOX, '#ffffff', { y: 0.28, z: 0.33, sx: 0.15, sy: 0.08, sz: 0.15 });
    k.add(BOX, '#e8a83a', { y: 0.44, z: 0.54, sx: 0.12, sy: 0.05, sz: 0.18 });
    const at = this.o.river.lakes.flatMap((lake) =>
      Array.from({ length: 3 }, () => ({ r: lake.r * (0.25 + rand() * 0.3), a: rand() * 6.3, turn: (rand() < 0.5 ? -1 : 1) * 0.5 })).flatMap((f) =>
        // little flocks, one behind another
        Array.from({ length: 4 }, (_, i) => ({ lake, r: f.r + (rand() - 0.5) * 2, a: f.a - Math.sign(f.turn) * i * (1.7 / f.r), turn: f.turn / f.r, bob: rand() * 6 })),
      ),
    );
    this.ducks = { mesh: new THREE.InstancedMesh(k.build(this.solid)!.geometry, this.solid, at.length), at };
    // they never leave the lakes, but those are far apart
    this.ducks.mesh.frustumCulled = false;
    this.group.add(this.ducks.mesh);
    this.update(0);
  }

  update(time: number) {
    this.clock.value = time;
    if (!this.ducks) return;
    const m = new THREE.Matrix4();
    this.ducks.at.forEach((d, i) => {
      const a = d.a + d.turn * time;
      m.makeRotationY(-a + (d.turn > 0 ? 0 : Math.PI)).scale(new THREE.Vector3(1.5, 1.5, 1.5));
      m.setPosition(d.lake.x + Math.cos(a) * d.r, d.lake.level + 0.03 * Math.sin(time * 2 + d.bob), d.lake.z + Math.sin(a) * d.r);
      this.ducks!.mesh.setMatrixAt(i, m);
    });
    this.ducks.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.shade.dispose();
  }
}

/** A weeping willow about 10 m tall: a stout trunk, a rounded head, and curtains of leaves hanging nearly to the ground. */
function willow(low: boolean) {
  const k = new Kit();
  const rand = rng(239);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  k.tube(CYL8, '#6b5240', v(0, 0, 0), v(0.35, 3.6, 0.1), 1.15);
  k.tube(CYL8, '#6b5240', v(0.3, 3.2, 0.1), v(2, 6.2, 0.6), 0.6);
  k.tube(CYL8, '#6b5240', v(0.3, 3.2, 0.1), v(-1.5, 6.4, -0.8), 0.6);
  const greens = ['#8fae4a', '#9dba55', '#7f9f42', '#a9c261'];
  k.add(BLOB, greens[0], { y: 7.4, sx: 7, sy: 3.8, sz: 6.6 });
  k.add(BLOB, greens[1], { x: 1.6, y: 7.9, z: 0.9, sx: 4.6, sy: 3, sz: 4.4 });
  k.add(BLOB, greens[2], { x: -1.8, y: 7.3, z: -0.9, sx: 4.4, sy: 3.2, sz: 4.4 });
  // the curtains: long thin wedges hanging from round the head, pointing down
  const hang = new THREE.ConeGeometry(0.5, 1, 4).rotateX(Math.PI).translate(0, -0.5, 0);
  const rings: [number, number, number][] = low ? [[3.1, 11, 5]] : [[3.4, 15, 5.2], [2.5, 10, 4.6]];
  for (const [r, n, len] of rings)
    for (let i = 0; i < n; i++) {
      const a = ((i + rand() * 0.6) / n) * Math.PI * 2;
      const l = len * (0.75 + rand() * 0.4);
      k.add(hang, greens[Math.floor(rand() * 4)], { x: Math.cos(a) * r, y: 7.5 + rand() * 0.5, z: Math.sin(a) * r, ry: -a, rz: 0.08, sx: 0.9, sy: l, sz: 1.7 + rand() * 0.5 });
    }
  return k.build(new THREE.MeshLambertMaterial())!.geometry;
}
