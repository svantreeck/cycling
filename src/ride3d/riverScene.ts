/**
 * Willow Valley's river as you see it, along the course river.ts lays out: the moving water (water.ts) and its two
 * lakes, white where it runs over boulders and round the piers of the bridges (roadBridges.ts), and the willows, reeds and
 * ducks along its banks.
 */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import { FoamMap } from './foam';
import { boughs } from './foliage';
import { BLOB, BOX, CONE4, CYL8, Kit, LEAFY, pick, rng } from './kit';
import { rowingBoat } from './lake/boats';
import { blocked, type Placed } from './landmarkPlan';
import type { Lake, River } from './river';
import type { Reflections } from './reflections';
import { onRiverside, RiversideScene, type Riverside } from './riverside';
import { piersOf, RoadBridges, type Crossing } from './roadBridges';
import { boulder } from './rocks';
import { moves } from './scenery';
import type { Terrain } from './terrain';
import { face, fitted } from './walls';
import { deepBy, lakeSurface, waterMaterial, waterSurface } from './water';

/** things along the banks are drawn in lengths of about this (m), so the graphics card can skip those out of view */
const PIECE_M = 480;
/** the water is drawn this far past its edge, into the bank (m) */
const UNDER_BANK_M = 5;
/** no willow on the road's side of the river within this distance along it of a boat, the mill or someone fishing (m) */
const IN_VIEW_M = 110;

/** it's nowhere wider than this to either side of its middle (m) */
const WIDEST_M = 16;
/** where it runs over a bar of boulders, by the distance along it: clear of the boats and the people fishing (m) */
export const RIFFLES_S = [527, 824, 1086, 1372, 1903, 2283, 3022, 3571, 4034];

const WOOD = ['#7a5a40', '#86654a', '#6e5039'];
const WOOD_DARK = '#4d3828';
const STONES = ['#8f8a80', '#a39d90', '#7d786f'].map((h) => new THREE.Color(h));

const placed = (x: number, y: number, z: number, turn: [number, number, number], size: [number, number, number]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...size));

export interface RiverSceneOpts {
  route: Route;
  terrain: Terrain;
  river: River;
  plan: Placed[];
  /** the boats, the mill and so on */
  riverside: Riverside[];
  dusk: boolean;
  low: boolean;
  reflections?: Reflections;
  /** height of the ground as drawn */
  ground: (x: number, z: number) => number;
}

export class RiverScene {
  readonly group = new THREE.Group();
  private clock = { value: 0 };
  private foam: FoamMap;
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private bridges: RoadBridges;
  private life: RiversideScene;
  private ducks?: { mesh: THREE.InstancedMesh; at: { lake: Lake; r: number; a: number; turn: number; bob: number }[] };

  constructor(private o: RiverSceneOpts) {
    this.foam = new FoamMap(o.river.lengthM, WIDEST_M);
    this.buildWater();
    this.bridges = new RoadBridges(o);
    o.river.crossings.forEach((c, i) => {
      const bridge: Crossing = { span: o.terrain.overRiver[i], over: c.d, kind: c.kind, archM: c.archM, flow: c.flow, waterY: o.river.at(c.s).y };
      this.group.add((c.on ? new RoadBridges({ ...o, route: c.on }) : this.bridges).build(bridge));
      this.wash(bridge, c.on ?? o.route);
    });
    this.buildWillows();
    this.buildReeds();
    this.buildStones();
    this.buildLakesides();
    this.life = new RiversideScene(o, o.riverside);
    this.group.add(this.life.group);
    if (!o.low) this.buildDucks();
  }

  // ------------------------------------------------------------ water

  private buildWater() {
    const { river, low, dusk, reflections } = this.o;
    const deep = (x: number, z: number) => deepBy(river.water(x, z)?.edge ?? 0);
    const stream = waterMaterial({ speed: 1.5, dusk, clock: this.clock, reflections, foam: this.foam });
    const STEP = 6;
    // from a little way into one lake to a little way into the other, if that's its own
    const [from, to] = [river.lakes[0].r * 0.8, river.lengthM - (river.lakes[1]?.r ?? 0) * 0.8];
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
          flow.push(s, u * half, p.dx, p.dz);
        }
        if (!i) continue;
        for (let j = 0; j < 5; j++) {
          const a = i * 6 + j;
          idx.push(a - 6, a - 5, a, a - 5, a + 1, a);
        }
      }
      this.group.add(waterSurface({ pos, flow, idx, deep }, stream, !low));
    }
    const still = waterMaterial({ dusk, clock: this.clock, reflections });
    for (const l of river.lakes) this.group.add(lakeSurface(l, deep, still, !low));
  }

  /** The water parts round the piers of a bridge. */
  private wash(bridge: Crossing, road: Route) {
    const { river } = this.o;
    for (const { d, l, wide } of piersOf(road, bridge).flat()) {
      const p = routeAt(road, d);
      const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
      const near = river.nearest(x, z);
      if (!near) continue;
      const q = river.at(near.s);
      const y = (x - q.x) * -q.dz + (z - q.z) * q.dx;
      if (Math.abs(y) < river.half(near.s)) this.foam.stone(near.s, y, wide, wide * 11);
    }
  }

  // ------------------------------------------------------------ along the banks

  /** Put one shape in many places, in lengths along the river. `at` is where each one goes, by distance along it. */
  private plant(shape: Kit, at: { s: number; m: THREE.Matrix4; c?: THREE.Color }[], shadows = false) {
    const lots = new Map<number, typeof at>();
    for (const p of at) {
      const k = Math.floor(p.s / PIECE_M);
      lots.set(k, [...(lots.get(k) ?? []), p]);
    }
    // the shape itself, and what's covered with leaves
    const all = shape.build(this.solid)!;
    const parts = [all, ...all.children] as THREE.Mesh[];
    for (const [part, ps] of parts.flatMap((part) => [...lots.values()].map((ps) => [part, ps] as const))) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, ps.length);
      ps.forEach((p, i) => {
        mesh.setMatrixAt(i, p.m);
        if (p.c) mesh.setColorAt(i, p.c);
      });
      mesh.castShadow = shadows && !this.o.low;
      mesh.receiveShadow = !this.o.low;
      this.group.add(mesh);
    }
  }

  /** a random spot by the river, `out` meters from its edge, on the bank further from the road or the nearer one */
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
      const far = rand() < 0.9;
      const p = this.spot(rand, 3 + rand() * 4, far);
      if (!p || (!far && this.o.riverside.some((r) => Math.abs(r.s - p.s) < IN_VIEW_M)) || river.bridgeDist(p.x, p.z) < 32 || blocked(plan, p.x, p.z, 4)) continue;
      if (taken.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 13)) continue;
      taken.push(p);
      if (onRiverside(river, this.o.riverside, p.x, p.z, 4)) continue;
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
        if (w.edge < -2 || river.bridgeDist(x, z) < 16 || onRiverside(river, this.o.riverside, x, z, 0)) continue;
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
    this.plant(k, at);
  }

  private buildStones() {
    const rand = rng(227);
    const { river, low } = this.o;
    const k = new Kit();
    boulder(k, '#ffffff', { sy: 0.7 });
    const at = this.riffles();
    for (let i = 0; i < (low ? 90 : 220); i++) {
      const s = rand() * river.lengthM;
      const p = river.at(s);
      const l = (rand() < 0.5 ? -1 : 1) * (river.half(s) + (rand() - 0.55) * 3);
      const size = 0.4 + rand() ** 2 * 1.7;
      const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
      if (onRiverside(river, this.o.riverside, x, z, 0)) continue;
      at.push({ s, m: placed(x, this.o.ground(x, z) + size * 0.12, z, [0, rand() * 6, (rand() - 0.5) * 0.5], [size, size, size * (0.7 + rand() * 0.5)]), c: pick(rand, STONES) });
      if (Math.abs(l) < river.half(s) + 0.2) this.foam.stone(s, l, size * 0.55, size * 4.4);
    }
    this.plant(k, at);
  }

  /** Boulders in a slanting line from bank to bank, with the water white round them and for a way down from there. */
  private riffles() {
    const rand = rng(263);
    const { river } = this.o;
    return RIFFLES_S.flatMap((mid) => {
      const half = river.half(mid);
      const slant = rand() < 0.5 ? -0.45 : 0.45;
      const at: { s: number; m: THREE.Matrix4; c: THREE.Color }[] = [];
      for (let l = 1 - half; l < half - 0.5; l += 1.5 + rand() * 1.6) {
        const s = mid + slant * l + (rand() - 0.5) * 6;
        const p = river.at(s);
        const size = 0.8 + rand() ** 1.6 * 1.5;
        at.push({ s, m: placed(p.x - p.dz * l, p.y - size * (0.08 + rand() * 0.2), p.z + p.dx * l, [(rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.4], [size * 1.2, size * 0.9, size]), c: pick(rand, STONES) });
        this.foam.stone(s, l, size * 0.75, 7 + size * 7);
      }
      for (let i = 0; i < 26; i++) this.foam.streak(mid + 4 + rand() * 26, (rand() - 0.5) * 2 * (half - 1.5), 5 + rand() * 12, 0.35 + rand() * 0.6, 0.45);
      return at;
    });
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
      face(k, { of: 'planks', color: '#a08462' }, fitted(new THREE.BoxGeometry(2.2, 0.14, z1 - z0)), { y: 0.63, z: (z0 + z1) / 2 });
      for (const x of [-0.8, 0.8]) k.add(BOX, WOOD[1], { x, y: 0.36, z: (z0 + z1) / 2, sx: 0.16, sy: 0.2, sz: z1 - z0 });
      for (let z = z0 + 0.4; z < z1; z += 3) for (const e of [-1, 1]) k.add(CYL8, WOOD_DARK, { x: e * 1.12, y: -2.4, z, sx: 0.26, sy: z < z0 + 4 ? 4.1 : 3.5, sz: 0.26 });
      // a lifebelt on the last post, and a boat each side
      k.add(new THREE.TorusGeometry(0.3, 0.09, 6, 14), '#e8743a', { x: 1.3, y: 1.3, z: z0 + 0.4, ry: Math.PI / 2 });
      rowingBoat(k, { x: 3, y: -0.05, z: z0 + 4.5, ry: 0.12, long: 6.4, hull: '#b8432f' });
      rowingBoat(k, { x: -2.9, y: -0.05, z: z0 + 7.5, ry: Math.PI - 0.1, long: 6.4, hull: '#3f7a68' });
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
    this.group.add(moves(this.ducks.mesh));
    this.moveDucks(0);
  }

  /** `x`, `z` is where the rider is */
  update(time: number, x: number, z: number) {
    this.clock.value = time;
    this.life.update(time, x, z);
    this.moveDucks(time);
  }

  private moveDucks(time: number) {
    if (!this.ducks) return;
    const m = new THREE.Matrix4();
    this.ducks.at.forEach((d, i) => {
      const a = d.a + d.turn * time;
      m.makeRotationY(-a + (d.turn > 0 ? 0 : Math.PI)).scale(new THREE.Vector3(2, 2, 2));
      m.setPosition(d.lake.x + Math.cos(a) * d.r, d.lake.level + 0.03 * Math.sin(time * 2 + d.bob), d.lake.z + Math.sin(a) * d.r);
      this.ducks!.mesh.setMatrixAt(i, m);
    });
    this.ducks.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.bridges.dispose();
    this.foam.map.dispose();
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
  boughs(k, greens[0], LEAFY, { y: 7.4, sx: 7, sy: 3.8, sz: 6.6 }, 'leaves');
  boughs(k, greens[1], LEAFY, { x: 1.6, y: 7.9, z: 0.9, sx: 4.6, sy: 3, sz: 4.4 }, 'leaves');
  boughs(k, greens[2], LEAFY, { x: -1.8, y: 7.3, z: -0.9, sx: 4.4, sy: 3.2, sz: 4.4 }, 'leaves');
  // the curtains: long thin wedges hanging from round the head, pointing down
  const hang = new THREE.ConeGeometry(0.5, 1, 4).rotateX(Math.PI).translate(0, -0.5, 0);
  const rings: [number, number, number][] = low ? [[3.1, 11, 5]] : [[3.4, 15, 5.2], [2.5, 10, 4.6]];
  for (const [r, n, len] of rings)
    for (let i = 0; i < n; i++) {
      const a = ((i + rand() * 0.6) / n) * Math.PI * 2;
      const l = len * (0.75 + rand() * 0.4);
      boughs(k, greens[Math.floor(rand() * 4)], hang, { x: Math.cos(a) * r, y: 7.5 + rand() * 0.5, z: Math.sin(a) * r, ry: -a, rz: 0.08, sx: 0.9, sy: l, sz: 1.7 + rand() * 0.5 });
    }
  return k;
}
