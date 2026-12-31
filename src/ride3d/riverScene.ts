/**
 * Willow Valley's river as you see it, along the course river.ts lays out: the moving water (water.ts) and its two
 * lakes, white where it runs over boulders and round the piers of the bridges (roadBridges.ts), and the willows, reeds and
 * ducks along its banks.
 */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import { FoamMap } from './foam';
import { BLOB, BOX, CONE4, CYL8, Kit, pick, rng, skip } from './kit';
import { rowingBoat } from './lake/boats';
import { blocked, type Placed } from './landmarkPlan';
import type { Lake, River } from './river';
import type { Reflections } from './reflections';
import { onRiverside, RiversideScene, type Riverside } from './riverside';
import { piersOf, RoadBridges, type Crossing } from './roadBridges';
import { boulder } from './rocks';
import { moves } from './scenery';
import type { Steps } from './steps';
import type { Terrain } from './terrain';
import { asNumber, type TreeSpec } from './trees';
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
  /** what grows along it: the forest draws that (forest.ts) */
  private plants: TreeSpec[] = (this.group.userData.plants = []);
  private clock = { value: 0 };
  private foam!: FoamMap;
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private bridges!: RoadBridges;
  private life!: RiversideScene;
  private ducks?: { mesh: THREE.InstancedMesh; at: { lake: Lake; r: number; a: number; turn: number; bob: number }[] };

  constructor(private o: RiverSceneOpts) {}

  *build(): Steps {
    const { o } = this;
    this.foam = new FoamMap(o.river.lengthM, WIDEST_M);
    this.buildWater();
    this.bridges = new RoadBridges(o);
    for (const [i, c] of o.river.crossings.entries()) {
      yield;
      const bridge: Crossing = { span: o.terrain.overRiver[i], over: c.d, kind: c.kind, archM: c.archM, flow: c.flow, waterY: o.river.at(c.s).y };
      this.group.add((c.on ? new RoadBridges({ ...o, route: c.on }) : this.bridges).build(bridge));
      this.wash(bridge, c.on ?? o.route);
    }
    yield;
    this.buildWillows();
    this.buildReeds();
    this.buildStones();
    yield;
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
  private scatter(shape: Kit, at: { s: number; m: THREE.Matrix4; c: THREE.Color }[]) {
    const lots = new Map<number, typeof at>();
    for (const p of at) {
      const k = Math.floor(p.s / PIECE_M);
      lots.set(k, [...(lots.get(k) ?? []), p]);
    }
    // the shape itself, and what has a picture on it
    const all = shape.build(this.solid)!;
    const parts = [all, ...all.children] as THREE.Mesh[];
    for (const [part, ps] of parts.flatMap((part) => [...lots.values()].map((ps) => [part, ps] as const))) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, ps.length);
      ps.forEach((p, i) => {
        mesh.setMatrixAt(i, p.m);
        mesh.setColorAt(i, p.c);
      });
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
    const trees: TreeSpec[] = [];
    const taken: { x: number; z: number }[] = [];
    const greens = ['#8fae4a', '#9dba55', '#7f9f42', '#a9c261'];
    for (let tries = 0; tries < 1200 && trees.length < (low ? 45 : 85); tries++) {
      // nearly all across the river, so the water stays in view
      const far = rand() < 0.9;
      const p = this.spot(rand, 3 + rand() * 4, far);
      if (!p || (!far && this.o.riverside.some((r) => Math.abs(r.s - p.s) < IN_VIEW_M)) || river.bridgeDist(p.x, p.z) < 32 || blocked(plan, p.x, p.z, 4)) continue;
      if (taken.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 13)) continue;
      taken.push(p);
      if (onRiverside(river, this.o.riverside, p.x, p.z, 4)) continue;
      const size = 0.8 + rand() * 0.45;
      const [rot, tall] = [rand() * 6.3, 0.9 + rand() * 0.2];
      trees.push({ kind: 'willow', x: p.x, y: ground(p.x, p.z) - 0.2, z: p.z, h: 9.6 * size * tall, girth: 1 / tall, rot, color: new THREE.Color(pick(rand, greens)) });
    }
    this.plants.push(...trees);
  }

  private buildReeds() {
    const rand = rng(223);
    const greens = ['#6f9a45', '#88a850', '#5f8a3e'].map((h) => new THREE.Color(h));
    const brown = asNumber(new THREE.Color('#5f3d24'));
    // they grow in the same places as before they looked like this
    skip(rand, 63);
    /** a clump, `size` times as big as usual */
    const clump = (x: number, y: number, z: number, size: number, rot: number) =>
      this.plants.push({ kind: 'reeds', x, y, z, h: 1.9 * size, girth: 1, rot, color: greens[this.plants.length % 3], second: brown });
    let had = 0;
    const { river, low } = this.o;
    const N = low ? 170 : 520;
    for (let tries = 0; tries < N * 3 && had < N; tries++) {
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
        clump(x, Math.max(w.level - 0.25, this.o.ground(x, z) - 0.1), z, size, rand() * 6.3);
        had++;
      }
    }
    // and round the lakes
    for (const lake of river.lakes)
      for (let n = 0; n < (low ? 25 : 70); n++) {
        const a = rand() * Math.PI * 2;
        // find the water's edge that way
        let r = lake.r * 0.7;
        while (r < lake.r * 1.4 && river.water(lake.x + Math.cos(a) * r, lake.z + Math.sin(a) * r)!.edge < -0.8) r += 0.8;
        const [x, z] = [lake.x + Math.cos(a) * r, lake.z + Math.sin(a) * r];
        clump(x, lake.level - 0.25, z, 0.8 + rand() * 0.7, a);
      }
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
    this.scatter(k, at);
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
