/** Walls, hedges and fences along the road, and the things to come across beside it (roadsidePlan.ts says what goes where). */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import { coveringFor, lit, type Facing } from './coverings';
import { nearOnly } from './far';
import { BLOB, BOX, colorOf, CONE4, CONE8, cyl, CYL12, CYL8, DOME, Kit, LEAFY, pick, PRISM, rng, shade, SLAB, type Col } from './kit';
import { Folk } from './folk';
import { DARK_WOOD, gardenPine, paperLantern, stoneLantern } from './jade/parts';
import { rowingBoat, netPile } from './lake/boats';
import { asLight, LAMPPOST, LANTERN } from './lights';
import { LOCALS_SEEN, LOCAL_SIZE } from './locals';
import { BLOOMS } from './openings';
import { FIND_R, RUN_L, RUN_STEP_M, type Find, type FindKind, type RoadsidePlan, type Run } from './roadsidePlan';
import { parkedBike } from './parkedBike';
import { boulder, monolith } from './rocks';
import { gable } from './roofs';
import { TRADES } from './sellers';
import { SNOW } from './snowCap';
import type { Steps } from './steps';
import { thick } from './sunShadow';
import { Sweep } from './sweep';
import type { Terrain } from './terrain';
import { block, face, FIELD_WALL, fieldWall, fitted } from './walls';

/** nothing's drawn that's further off than this (m) */
const RUN_SEEN_M = 750;
const FIND_SEEN_M = 420;
/** a flower is a dot from this far off, and no shape at all from this far (m) */
const FLOWER_NEAR_M = 80;
const FLOWER_SEEN_M = 480;

export interface RoadsideOpts {
  route: Route;
  terrain: Terrain;
  plan: RoadsidePlan;
  dusk: boolean;
  low: boolean;
}

const WOOD = '#8a6a4a';
const OLD_WOOD = '#9a8b78';
const IRON = '#2b2e36';
const POST = cyl(6);
const LOG = cyl(6);
/** a flower, up close and from afar */
const FLOWERS = [BLOB, new THREE.IcosahedronGeometry(0.5, 0)];
/** a hydrangea without its flowers, 1.75 m wide */
const BUSH = fitted(BLOB.clone().scale(2.1, 1.66, 1.92));
const BUSH_M = 1.75;
/** a piece of bamboo fence is a full one up to this far off, and a plain one from there (m) */
const FENCE_NEAR_M = 110;

const CORD = new THREE.CylinderGeometry(0.5, 0.5, 1, 3).translate(0, 0.5, 0);

export class Roadside {
  readonly group = new THREE.Group();
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  /** its faces are seen from both sides, so their shadows are cast from a little further back, or they'd speckle themselves */
  private glow = asLight(new THREE.MeshBasicMaterial({ vertexColors: true }));
  private folk: Folk[] = [];
  /** how many there have been of each kind so far */
  private had = new Map<FindKind, number>();
  private parts: { mesh: THREE.Object3D; x: number; z: number; within: number; from?: number }[] = [];

  constructor(private o: RoadsideOpts) {}

  *build(): Steps {
    let n = 0;
    for (const run of this.o.plan.runs) {
      this.run(run);
      if (++n % 8 === 0) yield;
    }
    for (const find of this.o.plan.finds) {
      this.find(find);
      if (++n % 8 === 0) yield;
    }
  }

  /** `x`, `z` is where the rider is */
  update(time: number, x: number, z: number) {
    for (const p of this.parts) {
      const away = Math.hypot(p.x - x, p.z - z);
      p.mesh.visible = away < p.within && away >= (p.from ?? 0);
    }
    for (const f of this.folk) f.update(time, x, z);
  }

  /** drop to cheaper rendering, mid-ride */
  setLow() {
    this.folk.forEach((f) => f.setLow());
  }

  private put(mesh: THREE.Mesh | null, x: number, z: number, within: number) {
    if (!mesh) return;
    mesh.traverse((m) => {
      m.castShadow = m.receiveShadow = !this.o.low;
      thick(m);
    });
    this.group.add(mesh);
    this.parts.push({ mesh: nearOnly(mesh), x, z, within });
  }

  /** a spot on the ground beside the road */
  private spot(d: number, l: number) {
    const p = routeAt(this.o.route, d);
    return { x: p.x - p.dz * l, y: this.o.terrain.vergeAt(d, l), z: p.z + p.dx * l, dx: p.dx, dz: p.dz };
  }

  /** which way the road runs there */
  private heading(d: number) {
    const { dx, dz } = routeAt(this.o.route, d);
    return Math.atan2(dx, dz);
  }

  private run({ kind, side, from, to, seed }: Run) {
    const k = new Kit();
    // `l` is from the run's own line, away from the road
    const at = (d: number, l = 0, up = 0) => {
      const p = this.spot(d, side * (RUN_L + l));
      return new THREE.Vector3(p.x, p.y + up, p.z);
    };
    const line: Line = { from, to, at, rand: rng(seed), low: this.o.low, heading: (d) => this.heading(d), sweep: new Sweep({ at: (d) => this.spot(d, side * RUN_L) }), side, flowers: [], bushes: [], panels: [] };
    RUNS[kind](k, line);
    const mid = at((from + to) / 2);
    const within = RUN_SEEN_M + (to - from) / 2;
    this.put(line.sweep.build(this.solid), mid.x, mid.z, within);
    this.put(k.build(this.solid), mid.x, mid.z, within);
    this.flowers(line.flowers, mid, (to - from) / 2);
    this.bushes(line.bushes, mid, within);
    this.panels(line.panels, mid, (to - from) / 2);
  }

  /** One bush too, or they'd weigh more than a town. */
  private bushes(list: Bush[], mid: THREE.Vector3, within: number) {
    if (!list.length) return;
    const [m, q, up, c] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Color()];
    const mesh = new THREE.InstancedMesh(whitened(BUSH), coveringFor(this.solid, 'leaves'), list.length);
    list.forEach(({ at, ry, size, color }, i) => {
      mesh.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, ry), new THREE.Vector3().setScalar(size / BUSH_M)));
      mesh.setColorAt(i, c.set(lit({ of: 'leaves', color })));
    });
    mesh.computeBoundingSphere();
    this.put(mesh, mid.x, mid.z, within);
  }

  /** And a few pieces of fence, each stretched and slanted from one post to the next. */
  private panels(list: Panel[], mid: THREE.Vector3, half: number) {
    if (!list.length) return;
    const kinds = fencePanels(this.o.low);
    kinds.near.forEach((build, v) => {
      const mine = list.filter((_, i) => i % kinds.near.length === v);
      if (!mine.length) return;
      const [near, far] = [build, kinds.far].map((b) => {
        const k = new Kit();
        b(k);
        return new THREE.InstancedMesh(k.build(this.solid)!.geometry, this.solid, mine.length);
      });
      const [m, side, on, up] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)];
      mine.forEach(({ from, to }, i) => {
        on.subVectors(to, from);
        side.crossVectors(up, on).normalize();
        near.setMatrixAt(i, m.makeBasis(side, up, on).setPosition(from));
      });
      far.instanceMatrix = near.instanceMatrix;
      near.computeBoundingSphere();
      far.boundingSphere = near.boundingSphere;
      for (const [mesh, within, from] of [[near, half + FENCE_NEAR_M, 0], [far, half + RUN_SEEN_M, half + FENCE_NEAR_M]] as const) {
        mesh.castShadow = mesh.receiveShadow = !this.o.low;
        thick(mesh);
        this.group.add(mesh);
        this.parts.push({ mesh: nearOnly(mesh), x: mid.x, z: mid.z, within, from });
      }
    });
  }

  /** There are tens of thousands along a road, so they're one shape, drawn over and over. */
  private flowers(list: Flower[], mid: THREE.Vector3, half: number) {
    if (!list.length) return;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const [near, far] = FLOWERS.map((shape) => {
      const k = new Kit();
      k.add(shape, '#ffffff');
      return new THREE.InstancedMesh(k.build(this.solid)!.geometry, this.solid, list.length);
    });
    list.forEach(({ color, x, y, z, wide, tall }, i) => {
      near.setMatrixAt(i, m.makeScale(wide, tall, wide).setPosition(x, y, z));
      near.setColorAt(i, typeof color === 'string' ? colorOf(color) : c.set(color));
    });
    // both are in the same places
    [far.instanceMatrix, far.instanceColor] = [near.instanceMatrix, near.instanceColor];
    near.computeBoundingSphere();
    far.boundingSphere = near.boundingSphere;
    near.castShadow = near.receiveShadow = far.receiveShadow = !this.o.low;
    thick(near);
    this.group.add(near, far);
    this.parts.push({ mesh: nearOnly(near), x: mid.x, z: mid.z, within: half + FLOWER_NEAR_M }, { mesh: nearOnly(far), x: mid.x, z: mid.z, within: half + FLOWER_SEEN_M, from: half + FLOWER_NEAR_M });
  }

  private find({ kind, d, l, seed }: Find) {
    const [k, g] = [new Kit(), new Kit()];
    const p = this.spot(d, l);
    const side = Math.sign(l);
    // it faces the road, and a little toward those coming up it
    const [fx, fz] = [side * p.dz - p.dx * 0.55, -side * p.dx - p.dz * 0.55];
    const ry = Math.atan2(fx, fz);
    const [cos, sin] = [Math.cos(ry), Math.sin(ry)];
    const ground = (x: number, z: number) => {
      const [wx, wz] = [x * cos + z * sin, z * cos - x * sin];
      return this.o.terrain.vergeAt(d + wx * p.dx + wz * p.dz, l - wx * p.dz + wz * p.dx) - p.y;
    };
    for (const kit of [k, g]) kit.push(p.x, p.y, p.z, ry);
    FINDS[kind]({ k, g: this.o.dusk ? g : k, dusk: this.o.dusk, rand: rng(seed), ground });
    this.trade(kind, k, { ...p, ry }, ground, seed);
    this.put(k.build(this.solid), p.x, p.z, FIND_SEEN_M);
    const shining = g.build(this.glow);
    if (!shining) return;
    this.group.add(shining);
    this.parts.push({ mesh: nearOnly(shining), x: p.x, z: p.z, within: FIND_SEEN_M });
  }

  /** Somebody to keep it, and their customers with their bikes, if it's a place that sells something. */
  private trade(kind: FindKind, k: Kit, { x, y, z, ry }: { x: number; y: number; z: number; ry: number }, ground: Scene['ground'], seed: number) {
    const trades = TRADES[kind];
    if (!trades) return;
    const n = this.had.get(kind) ?? 0;
    this.had.set(kind, n + 1);
    const { people, bikes = [] } = trades[n % trades.length];
    for (const [bx, bz, turn, color] of bikes) parkedBike(k, bx, ground(bx, bz), bz, turn, color);
    const [cos, sin] = [Math.cos(ry), Math.sin(ry)];
    const folk = new Folk(
      people.map((o) => ({ x: x + o.x * cos + o.z * sin, y: y + ground(o.x, o.z) + 0.04, z: z + o.z * cos - o.x * sin, ry: ry + (o.ry ?? 0), does: o.does, size: (o.size ?? 1) * LOCAL_SIZE, wears: o.wears, shirt: o.shirt })),
      seed + 5,
      LOCALS_SEEN,
    );
    if (this.o.low) folk.setLow();
    this.folk.push(folk);
    this.group.add(folk.group);
  }
}

// ---------------------------------------------------------------- along the road

interface Flower {
  color: Col;
  x: number;
  y: number;
  z: number;
  wide: number;
  tall: number;
}

interface Bush {
  at: THREE.Vector3;
  ry: number;
  /** m */
  size: number;
  color: string;
}

/** from the foot of one post to that of the next */
interface Panel {
  from: THREE.Vector3;
  to: THREE.Vector3;
}

interface Line {
  from: number;
  to: number;
  at: (d: number, l?: number, up?: number) => THREE.Vector3;
  rand: () => number;
  low: boolean;
  heading: (d: number) => number;
  sweep: Sweep;
  side: 1 | -1;
  flowers: Flower[];
  bushes: Bush[];
  panels: Panel[];
}

/** every so many meters from one end to the other, and the end itself */
function every({ from, to }: Line, step: number) {
  const n = Math.max(1, Math.round((to - from) / step));
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
}

/** an outline carried along the line, each of its corners a little out of place, and closed at both ends */
function rough(line: Line, outline: [number, number][], step: number, by: number, color: () => Facing) {
  const { sweep, rand, at } = line;
  const base = (d: number) => at(d).y;
  const ring = (d: number, k = 1) => outline.map(([l, up]) => sweep.point(d, l * k + (up > 0 ? (rand() - 0.5) * by : 0), base(d) + (up > 0 ? up * k + (rand() - 0.5) * by : up)));
  const ds = every(line, step);
  let last = ring(ds[0], 0.86);
  const end = (r: ReturnType<typeof ring>) => {
    for (let i = 0; i + 1 < r.length >> 1; i++) sweep.face(r[i], r[r.length - 1 - i], r[i + 1], r[r.length - 2 - i], color());
  };
  end(last);
  ds.slice(1).forEach((d, i) => {
    const next = ring(d, i === ds.length - 2 ? 0.86 : 1);
    for (let j = 0; j + 1 < next.length; j++) sweep.face(last[j], next[j], last[j + 1], next[j + 1], color());
    last = next;
  });
  end(last);
}

/** white, for each of many to have its own color */
function whitened(g: THREE.BufferGeometry) {
  const out = g.clone();
  out.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(g.getAttribute('position').count * 4).fill(255), 4, true));
  return out;
}

/** pieces of bamboo fence, from one post (z = 0) to the next (z = 1), the road on +x: a few that differ, and one for all from afar */
function fencePanels(low: boolean) {
  const greens = ['#c9b566', '#b8aa58', '#d6c47c', '#a9a653'];
  const frame = (k: Kit) => {
    k.add(BOX, '#8f7a45', { y: -0.35, sx: 0.15, sy: 1.6, sz: 0.075 });
    for (const up of [0.22, 0.98]) k.add(BOX, '#a89550', { y: up - 0.04, z: 0.5, sx: 0.08, sy: 0.08, sz: 1 });
  };
  const near = [1, 2, 3].map((seed) => (k: Kit) => {
    const rand = rng(seed);
    frame(k);
    k.add(BOX, '#26221f', { x: 0.09, y: 0.91, sx: 0.05, sy: 0.14, sz: 0.07 });
    const n = low ? 4 : 9;
    for (let j = 0; j < n; j++) k.add(BOX, pick(rand, greens), { x: 0.07, y: 0.02, z: (j + 0.5) / n, sx: 0.035, sy: 1.12 + rand() * 0.06, sz: 0.72 / n });
  });
  const far = (k: Kit) => {
    frame(k);
    k.add(BOX, '#b3a457', { x: 0.07, y: 0.02, z: 0.5, sx: 0.035, sy: 1.14, sz: 0.97 });
  };
  return { near, far };
}

const RUNS: Record<Run['kind'], (k: Kit, line: Line) => void> = {
  /** split bamboo tied to rails with black cord */
  bambooFence(_, line) {
    const ds = every(line, 2);
    // the canes are on the side of the road
    const [a, b] = line.side > 0 ? [0, 1] : [1, 0];
    ds.slice(1).forEach((_, i) => line.panels.push({ from: line.at(ds[i + a]), to: line.at(ds[i + b]) }));
  },

  /** a clipped hedgerow with dog roses in it */
  hedge(_, line) {
    const { at, rand, low, flowers } = line;
    const greens = ['#4f8a3c', '#5a9643', '#478036'];
    rough(line, [[-0.62, -0.4], [-0.7, 0.45], [-0.6, 1.05], [-0.26, 1.42], [0.26, 1.42], [0.6, 1.05], [0.7, 0.45], [0.62, -0.4]], low ? 5 : 2.5, 0.2, () => ({ of: 'leaves', color: pick(rand, greens) }));
    if (low) return;
    const bloom = pick(rand, ['#f7d3df', '#ffffff', '#f2a7c0']);
    for (const d of every(line, 0.9)) {
      if (rand() < 0.45) continue;
      const top = rand() < 0.5;
      const s = 0.12 + rand() * 0.1;
      const p = top ? at(d, (rand() - 0.5) * 0.7, 1.4) : at(d, -0.68, 0.4 + rand() * 0.6);
      flowers.push({ color: bloom, x: p.x, y: p.y, z: p.z, wide: s, tall: s });
    }
  },

  /** posts with three rails between them, painted white once */
  rails(k, line) {
    const { at, rand, heading } = line;
    const paint = rand() < 0.6 ? '#ece7da' : OLD_WOOD;
    const ds = every(line, RUN_STEP_M);
    ds.forEach((d, i) => {
      const p = at(d);
      k.add(BOX, shade(paint, 0.9 + rand() * 0.12), { x: p.x, y: p.y - 0.35, z: p.z, ry: heading(d), sx: 0.14, sy: 1.65, sz: 0.14 });
      if (i) for (const up of [0.35, 0.72, 1.09]) k.tube(BOX, shade(paint, 0.88 + rand() * 0.14), at(ds[i - 1], -0.08, up), at(d, -0.08, up + (rand() - 0.5) * 0.05), 0.1);
    });
  },

  /** a field wall (walls.ts), with a pillar at each end: all of it is one shape, as there are miles of them */
  drystone(_, line) {
    const { sweep, at, from, to, low } = line;
    const { stone, h, half, deep, cap, capH, out, pillar } = FIELD_WALL;
    const wall: Facing = { of: 'stone', color: stone, sloping: true };
    /** from s0 to s1, so far out to each side and so high, with flat stones on top that go on for `over` at both ends */
    const length = (s0: number, s1: number, wide: number, high: number, over: number, step: number) => {
      for (const s of [-1, 1]) sweep.carry(s0, s1, [[s * wide, -deep], [s * wide, high]], [wall], step);
      const [w, foot, top] = [wide + out, high - 0.02, high + capH];
      sweep.carry(s0 - over, s1 + over, [[-w, foot], [-w, top], [w, top], [w, foot]], [cap], step);
    };
    /** what closes it at `d` */
    const end = (d: number, wide: number, from: number, to: number, color: Col | Facing) => {
      const { y } = at(d);
      sweep.face(sweep.point(d, -wide, y + from), sweep.point(d, wide, y + from), sweep.point(d, -wide, y + to), sweep.point(d, wide, y + to), color);
    };
    length(from, to, half, h, 0, low ? 8 : 4);
    const [w, high] = [pillar / 2, h + capH];
    for (const d of [from, to]) {
      length(d - w, d + w, w, high, out, pillar);
      for (const e of [-1, 1]) {
        end(d + e * w, w, -deep, high, wall);
        end(d + e * (w + out), w + out, high - 0.02, high + capH, cap);
      }
    }
  },

  /** slats wired together, leaning away from the wind to catch the snow */
  snowFence(k, line) {
    const { at, rand, heading, low } = line;
    const posts = every(line, 2.6);
    posts.forEach((d, i) => {
      const p = at(d);
      k.add(BOX, '#6f5a47', { x: p.x, y: p.y - 0.4, z: p.z, ry: heading(d), sx: 0.12, sy: 1.75, sz: 0.12 });
      if (!i) return;
      for (const up of [0.35, 1.1]) k.tube(LOG, IRON, at(posts[i - 1], 0.07, up), at(d, 0.07, up), 0.035);
      const n = low ? 6 : 11;
      for (let j = 0; j < n; j++) {
        const q = at(posts[i - 1] + ((j + 0.5) / n) * (d - posts[i - 1]), 0.1);
        k.add(BOX, shade('#b5583a', 0.82 + rand() * 0.3), { x: q.x, y: q.y + 0.08 + rand() * 0.06, z: q.z, ry: heading(d), rz: (rand() - 0.5) * 0.06, sx: 0.035, sy: 1.2, sz: 0.1 });
      }
    });
  },

  /** split logs laid zigzag, their ends crossed one on another */
  splitRail(k, line) {
    const { at, rand } = line;
    const ds = every(line, 3);
    const woods = ['#8d7a63', '#7d6a55', '#9b8a72'];
    ds.forEach((d, i) => {
      if (!i) return;
      const [a, b] = [i % 2 ? -0.5 : 0.5, i % 2 ? 0.5 : -0.5];
      for (let r = 0; r < 4; r++) {
        const up = 0.12 + r * 0.29 + (i % 2) * 0.13;
        const [p, q] = [at(ds[i - 1], a, up), at(d, b, up)];
        const over = q.clone().sub(p).normalize().multiplyScalar(0.28);
        k.tube(LOG, pick(rand, woods), p.sub(over), q.add(over), 0.17 + rand() * 0.05);
      }
    });
  },

  /** hydrangeas in flower, one bush after another */
  hydrangeas(_, line) {
    const { at, rand, low, flowers, bushes } = line;
    const greens = ['#4d8a48', '#5b9850', '#437c40'];
    const colors = pick(rand, [['#7f9be8', '#9a8ce0', '#a9b8f2'], ['#ec9fc4', '#d987c0', '#f5c6da'], ['#ffffff', '#e6eedd', '#c6d6f5']]);
    for (const d of every(line, 1.9)) {
      const s = 1.45 + rand() * 0.6;
      const p = at(d, (rand() - 0.5) * 0.3);
      bushes.push({ at: new THREE.Vector3(p.x, p.y + s * 0.34, p.z), size: s, color: pick(rand, greens), ry: rand() * 6 });
      for (let i = low ? 9 : 0; i < 12; i++) {
        const [a, up] = [rand() * Math.PI * 2, 0.15 + rand() * 0.8];
        const out = Math.sqrt(1 - up * up);
        const b = 0.24 + rand() * 0.14;
        flowers.push({ color: pick(rand, colors), x: p.x + Math.cos(a) * out * s * 0.58, y: p.y + s * (0.34 + up * 0.46), z: p.z + Math.sin(a) * out * s * 0.54, wide: b, tall: b * 0.8 });
      }
    }
  },

  /** a low white wall with a coping, and a pot of geraniums on every other pier */
  parapet(k, line) {
    const { sweep, at, rand, heading } = line;
    const wall = pick(rand, ['#efe6d2', '#e9dcc0', '#f3ede0']);
    const cap = '#d8cdb8';
    const up = (d: number, l: number, h: number) => sweep.point(d, l, at(d).y + h);
    const ds = every(line, 4);
    ds.forEach((d, i) => {
      const p = at(d);
      const ry = heading(d);
      block(k, wall, 0.5, 1.7, 0.5, { x: p.x, y: p.y - 0.6, z: p.z, ry }, 'plaster');
      k.add(BOX, cap, { x: p.x, y: p.y + 1.1, z: p.z, ry, sx: 0.64, sy: 0.12, sz: 0.64 });
      if (i % 2) {
        k.add(cyl(8, 0.62), '#b8653f', { x: p.x, y: p.y + 1.22, z: p.z, sx: 0.32, sy: 0.32, sz: 0.32 });
        k.add(BLOB, '#4d8a48', { x: p.x, y: p.y + 1.62, z: p.z, sx: 0.5, sy: 0.36, sz: 0.5 });
        for (let j = 0; j < 5; j++) k.add(BLOB, j % 2 ? '#e0453a' : '#f06a5a', { x: p.x + Math.cos(j * 1.26) * 0.18, y: p.y + 1.74 + (j % 2) * 0.05, z: p.z + Math.sin(j * 1.26) * 0.18, sx: 0.17, sy: 0.15, sz: 0.17 });
      }
      if (!i) return;
      const c = ds[i - 1];
      for (const s of [-1, 1]) sweep.face(up(c, s * 0.16, -0.5), up(d, s * 0.16, -0.5), up(c, s * 0.16, 0.8), up(d, s * 0.16, 0.8), { of: 'plaster', color: wall });
      for (const s of [-1, 1]) sweep.face(up(c, s * 0.23, 0.78), up(d, s * 0.23, 0.78), up(c, s * 0.23, 0.9), up(d, s * 0.23, 0.9), cap);
      sweep.face(up(c, -0.23, 0.9), up(d, -0.23, 0.9), up(c, 0.23, 0.9), up(d, 0.23, 0.9), cap);
    });
  },
};

// ---------------------------------------------------------------- to come across

interface Scene {
  k: Kit;
  /** what shines after dark goes in here */
  g: Kit;
  dusk: boolean;
  rand: () => number;
  /** the height of the ground, from that in the middle: it stands on that, its front to +z */
  ground: (x: number, z: number) => number;
}

/** a cart's wheel with its spokes, in the y–z plane, `r` to its rim */
const RIM = new THREE.TorusGeometry(0.46, 0.045, 4, 14).rotateY(Math.PI / 2);
function cartwheel(k: Kit, x: number, y: number, z: number, r: number, color: Col = '#6b4a33') {
  const s = r * 2;
  k.add(RIM, color, { x, y, z, sx: s, sy: s, sz: s });
  for (let i = 0; i < 4; i++) k.add(SLAB, color, { x, y, z, rx: (i * Math.PI) / 4, sx: 0.06, sy: s * 0.9, sz: 0.06 });
  k.add(CYL8, shade(color, 0.75), { x: x - 0.09, y, z, rz: -Math.PI / 2, sx: 0.2, sy: 0.18, sz: 0.2 });
}

/** A farm cart, its load up to the caller: the bed is 1 m up, 3 m along x and 1.6 m deep. */
function cart(k: Kit, color: Col) {
  const boards = (w: number, h: number, d: number, at: { x?: number; y: number; z?: number }) => face(k, { of: 'planks', color }, fitted(new THREE.BoxGeometry(w, h, d)), at);
  boards(3, 0.1, 1.6, { y: 0.98 });
  for (const s of [-1, 1]) {
    boards(3, 0.4, 0.07, { y: 1.22, z: s * 0.78 });
    boards(0.07, 0.4, 1.6, { x: s * 1.48, y: 1.22 });
    for (const x of [-0.95, 0.95]) {
      k.push(x, 0.56, s * 0.95, Math.PI / 2);
      cartwheel(k, 0, 0, 0, 0.58);
      k.pop();
    }
    k.tube(BOX, '#6b4a33', new THREE.Vector3(1.4, 0.9, s * 0.5), new THREE.Vector3(2.7, 0.15, s * 0.36), 0.09);
  }
  for (const x of [-0.95, 0.95]) k.add(BOX, '#5a3d2a', { x, y: 0.5, sx: 0.12, sy: 0.45, sz: 1.8 });
}

/** a round bale lying on its side, its ends to ±x */
export function bale(k: Kit, x: number, y: number, z: number, ry: number, r = 0.78) {
  k.push(x, y + r * 0.94, z, ry);
  k.add(CYL12, (_x, h) => (h < 0.02 || h > 0.98 ? '#c9a24f' : '#dcb95f'), { x: -0.65, rz: -Math.PI / 2, sx: r * 2, sy: 1.3, sz: r * 2 });
  for (const e of [-1, 1]) for (const s of [0.72, 0.4]) k.add(CYL12, s > 0.5 ? '#e3c573' : '#b8913f', { x: e * (0.655 + (0.72 - s) * 0.02) - 0.01, rz: -Math.PI / 2, sx: r * 2 * s, sy: 0.02, sz: r * 2 * s });
  for (const at of [-0.35, 0, 0.35]) k.add(CYL12, '#c7a552', { x: at - 0.03, rz: -Math.PI / 2, sx: r * 2.02, sy: 0.05, sz: r * 2.02 });
  k.pop();
}

/** a ribbed pumpkin on the ground */
const PUMPKIN = (() => {
  const g = new THREE.SphereGeometry(0.5, 12, 6);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.round((Math.atan2(z, x) / Math.PI) * 6);
    const k = a % 2 ? 0.86 : 1.04;
    p.setXYZ(i, x * k, y * 0.74 - (Math.hypot(x, z) < 0.1 ? Math.sign(y) * 0.05 : 0), z * k);
  }
  return g.translate(0, 0.34, 0);
})();
const ORANGES = ['#e8791f', '#f08c2a', '#d9661a', '#eda24a', '#e9dcc0'];
function pumpkin(k: Kit, rand: () => number, x: number, y: number, z: number, s: number) {
  k.add(PUMPKIN, pick(rand, ORANGES), { x, y, z, ry: rand() * 3, rz: (rand() - 0.5) * 0.25, sx: s, sy: s, sz: s });
  k.add(cyl(5, 0.3), '#6f7f3f', { x, y: y + s * 0.62, z, rz: 0.25, sx: s * 0.16, sy: s * 0.26, sz: s * 0.16 });
}

/** a board on two posts, `w` × `h`, with lines like writing on it */
function board(k: Kit, w: number, h: number, y: number, back: Col, ink: Col, lines = 3) {
  k.add(BOX, back, { y, sx: w, sy: h, sz: 0.08 });
  for (let i = 0; i < lines; i++) k.add(BOX, ink, { x: i % 2 ? -w * 0.08 : 0, y: y + h - ((i + 0.75) * h) / (lines + 0.4), z: 0.03, sx: w * (i % 2 ? 0.56 : 0.74), sy: (h / (lines + 1)) * 0.36, sz: 0.04 });
}

const FINDS: Record<FindKind, (s: Scene) => void> = {
  // ------------------------------ Jadewater
  stoneLantern({ k, g, dusk, rand, ground }) {
    stoneLantern(k, g, dusk, { size: 1.15 });
    for (let i = 0; i < 6; i++) boulder(k, pick(rand, ['#a19a8c', '#8f8a80']), { x: Math.cos(i * 1.1) * 0.85, y: ground(0, 0) + 0.03, z: Math.sin(i * 1.1) * 0.7, ry: i, sx: 0.45, sy: 0.28, sz: 0.36 }, 0.4);
  },
  teaTable({ k, g, dusk, rand }) {
    // a low bench in red cloth under a big paper umbrella, with the tea on a tray
    k.add(BOX, DARK_WOOD, { y: -0.3, sx: 2.1, sy: 0.72, sz: 0.9 });
    k.add(BOX, '#c8382c', { y: 0.42, sx: 2.3, sy: 0.06, sz: 1.05 });
    k.add(BOX, '#26221f', { x: 0.3, y: 0.48, sx: 0.7, sy: 0.04, sz: 0.5 });
    k.add(BLOB, '#3f7f6d', { x: 0.42, y: 0.62, sx: 0.28, sy: 0.24, sz: 0.24 });
    for (const x of [0.12, 0.22]) k.add(cyl(8, 0.6), '#f1ead8', { x, y: 0.52, z: x - 0.1, sx: 0.12, sy: 0.1, sz: 0.12 });
    k.add(POST, DARK_WOOD, { x: -1.35, y: -0.3, z: -0.4, sx: 0.09, sy: 2.95, sz: 0.09 });
    k.add(cyl(14, 0.04), (_x, _y, z) => (z > -0.12 && z < 0.12 ? '#f3ead6' : '#c8382c'), { x: -1.35, y: 2.3, z: -0.4, sx: 3.1, sy: 0.6, sz: 3.1 });
    paperLantern(k, g, dusk, 1.1, 1.5, -0.3, 0.6);
    k.tube(LOG, DARK_WOOD, new THREE.Vector3(1.1, -0.3, -0.45), new THREE.Vector3(1.1, 1.62, -0.45), 0.07);
    k.add(SLAB, DARK_WOOD, { x: 1.1, y: 1.55, z: -0.36, sx: 0.06, sy: 0.06, sz: 0.3 });
    k.add(CONE8, pick(rand, ['#dcb95f', '#e6c876']), { x: -0.6, y: 0.48, sx: 0.62, sy: 0.24, sz: 0.62 });
  },
  bonsai({ k, rand }) {
    // three of them on a shelf
    for (const [x, y, w] of [[-0.85, 0.5, 1.1], [0.3, 0.85, 1.1]]) {
      k.add(SLAB, '#8a6a4a', { x, y, sx: w, sy: 0.08, sz: 0.7 });
      for (const e of [-1, 1]) k.add(BOX, '#6b4a33', { x: x + e * w * 0.42, y: -0.3, sx: 0.09, sy: y + 0.3, sz: 0.6 });
    }
    for (const [x, y, s] of [[-1.05, 0.54, 0.9], [-0.55, 0.54, 0.7], [0.3, 0.89, 1.15]]) {
      k.add(cyl(4, 0.66), pick(rand, ['#3f6f8a', '#8a4a34', '#4f7a5a']), { x, y, ry: Math.PI / 4, sx: 0.52 * s, sy: 0.17 * s, sz: 0.4 * s });
      gardenPine(k, rand, x, y + 0.13 * s, 0, s);
    }
  },
  riceSacks({ k, rand }) {
    // straw sacks piled up, tied with cord
    for (const [x, y, z] of [[-0.75, 0.32, 0], [0, 0.32, 0.05], [0.75, 0.32, 0], [-0.38, 0.86, 0], [0.38, 0.86, 0], [0, 1.4, 0]]) {
      k.add(CYL12, pick(rand, ['#dcc07a', '#e6cd8c', '#cfb06a']), { x, y, z: z - 0.62, rx: Math.PI / 2, sx: 0.68, sy: 1.24, sz: 0.68 });
      for (const e of [-0.36, 0, 0.36]) k.add(CYL12, '#a8854a', { x, y, z: z + e - 0.03, rx: Math.PI / 2, sx: 0.71, sy: 0.05, sz: 0.71 });
    }
  },
  gong({ k }) {
    for (const s of [-1, 1]) k.add(BOX, '#b8382c', { x: s * 0.95, y: -0.4, sx: 0.16, sy: 2.7, sz: 0.16 });
    k.add(SLAB, '#b8382c', { y: 2.25, sx: 2.5, sy: 0.18, sz: 0.2 });
    for (const s of [-1, 1]) k.add(SLAB, '#3a2a24', { x: s * 0.42, y: 1.92, sx: 0.04, sy: 0.6, sz: 0.04 });
    k.add(CYL12, '#c99a3c', { y: 1.12, z: -0.05, rx: Math.PI / 2, sx: 1.3, sy: 0.1, sz: 1.3 });
    k.add(CYL12, '#e2b955', { y: 1.12, z: 0.03, rx: Math.PI / 2, sx: 0.42, sy: 0.08, sz: 0.42 });
  },

  // ------------------------------ Willow Valley
  churns({ k }) {
    // the stand the milk was collected from
    block(k, '#a39c8e', 2.2, 1.1, 1.1, { y: -0.4 });
    k.add(BOX, '#c2bbac', { y: 0.7, sx: 2.3, sy: 0.1, sz: 1.2 });
    for (const [x, z] of [[-0.7, 0.1], [-0.1, -0.15], [0.55, 0.12]]) {
      k.add(cyl(10, 0.42), '#b9c0c6', { x, y: 0.8, z, sx: 0.46, sy: 0.62, sz: 0.46 });
      k.add(cyl(10, 0.62), '#c9cfd4', { x, y: 1.42, z, sx: 0.28, sy: 0.18, sz: 0.28 });
      k.add(CYL12, '#dfe3e6', { x, y: 1.6, z, sx: 0.36, sy: 0.06, sz: 0.36 });
      for (const s of [-1, 1]) k.add(SLAB, '#8f979d', { x: x + s * 0.23, y: 1.32, z, sx: 0.05, sy: 0.16, sz: 0.1 });
    }
    for (let i = 0; i < 3; i++) k.add(BOX, '#a39c8e', { x: 1.35, y: -0.3 + i * 0.02, z: -0.3 + i * 0.3, sx: 0.55, sy: 0.55 + (2 - i) * 0.26, sz: 0.3 });
  },
  hayCart({ k, rand }) {
    cart(k, '#4f7a96');
    for (let i = 0; i < 26; i++) {
      const [x, z] = [(rand() - 0.5) * 2.7, (rand() - 0.5) * 1.4];
      const up = 1.35 + (1 - Math.abs(x) / 1.6) * (1 - Math.abs(z) / 1.1) * 0.95 * rand();
      k.add(BLOB, pick(rand, ['#dcb95f', '#e6c876', '#cfa94e']), { x, y: up, z, ry: rand() * 3, sx: 1, sy: 0.6, sz: 0.75 });
    }
    k.tube(LOG, '#8a6a4a', new THREE.Vector3(-1, 1.3, 0.9), new THREE.Vector3(-0.3, 3, 0.2), 0.06);
  },
  beehives({ k, rand, ground }) {
    ['#f4efe2', '#a9c7dd', '#f2d27a'].forEach((c, i) => {
      const x = (i - 1) * 1.45;
      k.push(x, ground(x, 0), (i % 2) * -0.4, (rand() - 0.5) * 0.3);
      for (const [a, b] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) k.add(BOX, WOOD, { x: a, y: -0.3, z: b, sx: 0.08, sy: 0.65, sz: 0.08 });
      for (let j = 0; j < 3; j++) k.add(BOX, shade(c, 1 - j * 0.03), { y: 0.33 + j * 0.31, sx: 0.8 - j * 0.03, sy: 0.29, sz: 0.8 - j * 0.03 });
      k.add(BOX, IRON, { y: 0.36, z: 0.38, sx: 0.4, sy: 0.05, sz: 0.05 });
      k.add(BOX, WOOD, { y: 0.3, z: 0.5, sx: 0.6, sy: 0.05, sz: 0.3 });
      k.push(0, 1.26, 0, Math.PI / 2);
      k.add(PRISM, '#8b939b', { sx: 0.95, sy: 0.26, sz: 0.98 });
      k.pop();
      k.pop();
    });
    flowers(k, rand, ground, ['#8f7fd8', '#a996ea'], 22);
  },
  stall({ k, g, dusk, rand }) {
    for (const x of [-1.2, 1.2]) for (const z of [-0.6, 0.6]) k.add(BOX, WOOD, { x, y: -0.4, z, sx: 0.1, sy: z < 0 ? 2.6 : 2.95, sz: 0.1 });
    for (let i = 0; i < 9; i++) k.add(SLAB, i % 2 ? '#f6f1e4' : '#4f9a63', { x: (i - 4) * 0.31, y: 2.42, z: 0.05, rx: -0.26, sx: 0.31, sy: 0.05, sz: 1.75 });
    face(k, { of: 'planks', color: '#a07c58' }, fitted(new THREE.BoxGeometry(2.5, 0.08, 1)), { y: 0.86, z: 0.1 });
    face(k, { of: 'planks', color: '#8a6a4a' }, fitted(new THREE.BoxGeometry(2.4, 0.8, 0.06)), { y: 0.42, z: 0.52 });
    const goods = [['#d9382c', '#e8604a'], ['#e8912a', '#f0a840'], ['#5f9a3c', '#7fb554'], ['#e9d27a', '#f2e2a0']];
    goods.forEach((colors, i) => {
      const x = (i - 1.5) * 0.6;
      k.add(BOX, '#c79a68', { x, y: 0.9, z: 0.15, rx: 0.2, sx: 0.54, sy: 0.16, sz: 0.62 });
      for (let j = 0; j < 9; j++) k.add(BLOB, pick(rand, colors), { x: x + ((j % 3) - 1) * 0.15, y: 1.06 + Math.floor(j / 3) * -0.02, z: -0.05 + Math.floor(j / 3) * 0.19, sx: 0.17, sy: 0.16, sz: 0.17 });
    });
    k.push(0, 0, 0.5);
    board(k, 1.3, 0.42, 1.98, '#3d5a45', '#f4efe2', 2);
    k.pop();
    g.add(BLOB, dusk ? '#ffd98a' : '#f4ecd2', { y: 1.85, z: 0, sx: 0.2, sy: 0.26, sz: 0.2 });
    if (dusk) g.lamp(0, 1.98, 0, LANTERN);
  },
  flowerCart({ k, rand }) {
    cart(k, '#d6dfd2');
    for (let i = 0; i < 40; i++) {
      const [x, z] = [(rand() - 0.5) * 2.7, (rand() - 0.5) * 1.35];
      const s = 0.26 + rand() * 0.2;
      k.add(BLOB, i % 3 ? pick(rand, BLOOMS) : '#5b9a45', { x, y: 1.4 + rand() * 0.32 + (i % 3 ? 0.12 : 0), z, sx: s, sy: s, sz: s });
    }
    for (let i = 0; i < 12; i++) k.add(BLOB, i % 2 ? '#5b9a45' : pick(rand, BLOOMS), { x: (rand() - 0.5) * 2.7, y: 1.05 + rand() * 0.3, z: 0.85, sx: 0.24, sy: 0.32, sz: 0.2 });
  },
  bales({ k, ground, rand }) {
    bale(k, -0.85, ground(-0.85, 0), 0, 0.5);
    bale(k, 0.95, ground(0.95, 0.2), 0.2, 0.25 + rand() * 0.3);
    if (rand() < 0.6) bale(k, 0.1, ground(0, 0.1) + 1.3, 0.1, 0.4);
  },

  // ------------------------------ Hollowbrook
  milestone({ k, rand, ground }) {
    monolith(k, '#b5ada0', [0.8, 1.55, 0.42], { y: -0.35 }, { taper: 0.1, moss: 0.3 });
    k.add(BOX, '#ece6d8', { y: 0.32, z: 0.14, sx: 0.5, sy: 0.6, sz: 0.06 });
    for (const [y, w] of [[0.74, 0.34], [0.58, 0.22], [0.42, 0.3]]) k.add(BOX, IRON, { y, z: 0.17, sx: w, sy: 0.07, sz: 0.045 });
    for (let i = 0; i < 6; i++) boulder(k, pick(rand, ['#a19a8c', '#8f8a80']), { x: Math.cos(i * 1.1) * 0.75, y: ground(0, 0) + 0.03, z: Math.sin(i * 1.1) * 0.6, ry: i, sx: 0.4, sy: 0.26, sz: 0.34 }, 0.2);
  },
  cairn({ k, rand }) {
    // stones piled up by those who've come by
    let y = 0;
    for (let r = 0; r < 7; r++) {
      const wide = 1.15 * (1 - r / 7.6);
      const n = Math.max(1, Math.round(wide * 6));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r * 0.7;
        const s = 0.52 + rand() * 0.2 - r * 0.03;
        boulder(k, pick(rand, ['#a19a8c', '#8f8a80', '#b0a898', '#97928d']), { x: n > 1 ? Math.cos(a) * wide * 0.78 : 0, y: y + 0.12, z: n > 1 ? Math.sin(a) * wide * 0.78 : 0, ry: rand() * 6, sx: s * 1.35, sy: s * 0.72, sz: s * 1.1 }, r ? 0 : 0.2);
      }
      k.add(CYL8, '#6f6a62', { y: y - 0.1, sx: wide * 1.5, sy: 0.34, sz: wide * 1.5 });
      y += 0.29;
    }
  },
  stile({ k, ground }) {
    // steps over a bit of wall, with the sign of the path that crosses here
    const [a, b] = [-1.8, 1.8].map((x) => new THREE.Vector3(x, ground(x, 0), 0));
    fieldWall(k, a, b);
    for (const [x, y, z] of [[-0.25, 0.3, 0.5], [0.1, 0.62, 0.42], [0.45, 0.94, 0.36]]) k.add(BOX, '#b5ada0', { x, y, z, sx: 0.55, sy: 0.12, sz: 0.55 });
    k.add(BOX, WOOD, { x: 1.35, y: -0.4, z: 0.55, sx: 0.14, sy: 2.7, sz: 0.14 });
    k.push(1.35, 1.95, 0.55, 0.4);
    k.add(BOX, '#b98f5c', { x: -0.55, sx: 1.1, sy: 0.24, sz: 0.07 });
    k.add(BOX, '#f4e9c8', { x: -0.5, y: 0.09, z: 0.025, sx: 0.7, sy: 0.07, sz: 0.04 });
    k.pop();
    k.add(CYL8, '#e8b23a', { x: 1.35, y: 1.5, z: 0.62, rx: Math.PI / 2, sx: 0.2, sy: 0.04, sz: 0.2 });
  },
  trough({ k, rand, ground }) {
    // spring water through a pipe into a stone trough
    block(k, '#9b9486', 2.7, 0.95, 1, { y: -0.3 });
    k.add(BOX, '#b9b2a2', { y: 0.62, sx: 2.84, sy: 0.1, sz: 1.14 });
    k.add(BOX, '#4f8fb4', { y: 0.66, sx: 2.4, sy: 0.08, sz: 0.72 });
    monolith(k, '#a19a8c', [0.9, 1.9, 0.5], { x: -0.8, y: -0.3, z: -0.75 }, { taper: 0.14, moss: 0.3 });
    k.add(CYL8, IRON, { x: -0.8, y: 1.12, z: -0.55, rx: Math.PI / 2, sx: 0.1, sy: 0.45, sz: 0.1 });
    k.tube(cyl(5), '#bfe0ee', new THREE.Vector3(-0.8, 1.12, -0.12), new THREE.Vector3(-0.8, 0.7, 0), 0.07);
    for (let i = 0; i < 7; i++) boulder(k, '#8f8a80', { x: (i - 3) * 0.5, y: ground((i - 3) * 0.5, 0.85) + 0.02, z: 0.8 + rand() * 0.3, ry: i, sx: 0.44, sy: 0.24, sz: 0.36 }, 0.3);
  },
  peat({ k, rand }) {
    // peat cut and stacked to dry, and the spade
    for (let r = 0; r < 5; r++)
      for (let i = 0; i < 7 - r; i++)
        for (const z of [-0.35, 0.35]) k.add(BOX, pick(rand, ['#4a3426', '#5a4030', '#3f2d22']), { x: (i - (6 - r) / 2) * 0.42, y: -0.1 + r * 0.22, z: z * (1 - r * 0.1), ry: (rand() - 0.5) * 0.2, sx: 0.38, sy: 0.2, sz: 0.62 });
    k.tube(LOG, '#a07c58', new THREE.Vector3(1.75, 0.35, 0.3), new THREE.Vector3(1.4, 1.35, 0), 0.06);
    k.add(SLAB, '#8f979d', { x: 1.83, y: 0.12, z: 0.36, rz: 0.33, sx: 0.24, sy: 0.55, sz: 0.04 });
  },
  trigPoint({ k, rand, ground }) {
    // a surveyor's pillar
    k.add(cyl(4, 0.38), '#e9e4d8', { y: -0.2, ry: Math.PI / 4, sx: 1.05, sy: 1.5, sz: 1.05 });
    k.add(BOX, '#b9b2a2', { y: -0.3, sx: 1.3, sy: 0.42, sz: 1.3 });
    k.add(CYL12, '#8a7a4a', { y: 1.3, sx: 0.32, sy: 0.05, sz: 0.32 });
    k.add(BOX, '#8a7a4a', { y: 0.55, z: 0.3, sx: 0.24, sy: 0.16, sz: 0.06 });
    for (let i = 0; i < 9; i++) boulder(k, pick(rand, ['#a19a8c', '#8f8a80']), { x: Math.cos(i * 0.7) * (1.1 + rand() * 0.5), y: ground(0, 0) + 0.04, z: Math.sin(i * 0.7) * (1 + rand() * 0.5), ry: i, sx: 0.55, sy: 0.35, sz: 0.45 }, 0.2);
  },

  // ------------------------------ Emberwood
  pumpkins({ k, rand, ground }) {
    // a patch of them among their leaves, with a price on a board
    for (let i = 0; i < 17; i++) {
      const [x, z] = [(rand() - 0.5) * 4.4, (rand() - 0.5) * 2.6];
      pumpkin(k, rand, x, ground(x, z) - 0.04, z, 0.45 + rand() ** 2 * 0.65);
    }
    for (let i = 0; i < 16; i++) {
      const [x, z] = [(rand() - 0.5) * 4.6, (rand() - 0.5) * 2.8];
      k.add(CONE8, pick(rand, ['#94843f', '#a38d45', '#7f8440']), { x, y: ground(x, z) + 0.16, z, rx: Math.PI + (rand() - 0.5) * 0.5, sx: 0.6, sy: 0.16, sz: 0.6 });
    }
    k.push(1.9, ground(1.9, -1.1), -1.1, -0.2);
    k.add(BOX, WOOD, { y: -0.3, z: -0.05, sx: 0.12, sy: 1.6, sz: 0.1 });
    board(k, 1, 0.62, 0.85, '#5b3b26', '#f4d9a0', 2);
    k.pop();
  },
  scarecrow({ k, rand, ground }) {
    k.add(BOX, WOOD, { y: -0.4, sx: 0.12, sy: 2.5, sz: 0.12 });
    k.add(SLAB, WOOD, { y: 1.55, sx: 2, sy: 0.1, sz: 0.1 });
    const shirt = pick(rand, ['#b5392f', '#34567f', '#4f7a45']);
    k.add(cyl(8, 0.4), shirt, { y: 0.85, sx: 0.72, sy: 0.85, sz: 0.46 });
    for (const s of [-1, 1]) {
      k.tube(LOG, shirt, new THREE.Vector3(s * 0.2, 1.56, 0), new THREE.Vector3(s * 0.86, 1.5, 0), 0.26);
      k.add(CONE8, '#dcb95f', { x: s * 0.84, y: 1.5, rz: s * 1.6, sx: 0.26, sy: 0.3, sz: 0.26 });
      k.add(cyl(7), '#4a5a78', { x: s * 0.16, y: 0.2, sx: 0.28, sy: 0.72, sz: 0.3 });
      k.add(CONE8, '#dcb95f', { x: s * 0.16, y: 0.02, sx: 0.32, sy: 0.3, sz: 0.32 });
    }
    // patches, a sack for a head and a straw hat, with a crow on his arm
    k.add(SLAB, '#e8b23a', { x: 0.14, y: 1.2, z: 0.22, rz: 0.2, sx: 0.2, sy: 0.2, sz: 0.05 });
    k.add(BLOB, '#e3cfa0', { y: 1.96, sx: 0.46, sy: 0.52, sz: 0.44 });
    k.add(CYL8, '#c8402f', { y: 1.68, sx: 0.3, sy: 0.08, sz: 0.3 });
    for (const x of [-0.09, 0.09]) k.add(BLOB, IRON, { x, y: 2, z: 0.2, sx: 0.07, sy: 0.08, sz: 0.05 });
    k.add(CYL12, '#d3ad58', { y: 2.14, rz: 0.1, sx: 0.92, sy: 0.05, sz: 0.92 });
    k.add(cyl(8, 0.36), '#d3ad58', { y: 2.16, rz: 0.1, sx: 0.46, sy: 0.3, sz: 0.46 });
    k.add(BLOB, '#23252b', { x: 0.72, y: 1.78, sx: 0.18, sy: 0.2, sz: 0.36 });
    k.add(BLOB, '#23252b', { x: 0.72, y: 1.92, z: 0.15, sx: 0.15, sy: 0.15, sz: 0.16 });
    k.add(CONE4, '#e0a32e', { x: 0.72, y: 1.92, z: 0.22, rx: Math.PI / 2, sx: 0.05, sy: 0.1, sz: 0.05 });
    // corn standing in sheaves behind him, pumpkins at his feet
    for (const x of [-1.6, 1.55]) {
      const y = ground(x, -0.5);
      for (let i = 0; i < 11; i++) k.tube(LOG, pick(rand, ['#c9a85a', '#b8954a', '#d8bb74']), new THREE.Vector3(x + Math.cos(i * 0.57) * 0.5, y - 0.1, -0.5 + Math.sin(i * 0.57) * 0.5), new THREE.Vector3(x - Math.cos(i * 0.57) * 0.22, y + 1.9 + rand() * 0.35, -0.5 - Math.sin(i * 0.57) * 0.22), 0.13);
      k.add(CYL8, '#8a6a3a', { x, y: y + 1.05, z: -0.5, sx: 0.46, sy: 0.12, sz: 0.46 });
    }
    for (const [x, z, s] of [[-0.7, 0.6, 0.62], [0.75, 0.7, 0.5], [0.2, 0.95, 0.4]]) pumpkin(k, rand, x, ground(x, z) - 0.03, z, s);
  },
  leafPile({ k, rand, ground }) {
    // raked up, with the rake left standing in it
    const reds = ['#c4572a', '#d98a2e', '#a63f28', '#e0a63c', '#b8692c'];
    for (let i = 0; i < 26; i++) {
      const [a, r] = [rand() * Math.PI * 2, Math.sqrt(rand()) * 1.35];
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r * 0.8];
      const s = 0.55 + rand() * 0.35;
      const ball = fitted(BLOB.clone().scale(s * 1.3, s * 0.7, s * 1.2));
      k.cover('leaves', ball, lit({ of: 'leaves', color: pick(rand, reds) }), { x, y: ground(x, z) + (1.35 - r) * 0.42, z, ry: rand() * 6 });
    }
    k.tube(LOG, '#b98f5c', new THREE.Vector3(0.9, 0.35, 0.5), new THREE.Vector3(1.5, 1.9, 0.1), 0.055);
    k.add(SLAB, '#8f979d', { x: 0.88, y: 0.32, z: 0.52, ry: 0.4, sx: 0.62, sy: 0.06, sz: 0.06 });
    // and a barrow for them
    k.push(-1.75, ground(-1.75, 0.4), 0.4, 0.5);
    k.add(cyl(4, 0.75), '#4f7a55', { y: 0.36, ry: Math.PI / 4, sx: 0.85, sy: 0.42, sz: 0.85 });
    k.add(BLOB, '#d98a2e', { y: 0.8, sx: 0.95, sy: 0.4, sz: 0.9 });
    k.add(CYL12, IRON, { x: -0.05, y: 0.2, z: 0.62, rz: -Math.PI / 2, sx: 0.4, sy: 0.1, sz: 0.4 });
    for (const s of [-1, 1]) k.tube(BOX, WOOD, new THREE.Vector3(s * 0.12, 0.2, 0.62), new THREE.Vector3(s * 0.36, 0.62, -0.95), 0.06);
    k.pop();
  },
  logPile({ k, rand }) {
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 5 - r; i++) {
        const [y, z] = [0.2 + r * 0.44, (i - (4 - r) / 2) * 0.52];
        k.add(CYL8, pick(rand, ['#6b4a33', '#5e4330', '#76543a']), { x: -1.7 - rand() * 0.15, y, z, rz: -Math.PI / 2, sx: 0.5, sy: 3.5, sz: 0.5 });
        for (const e of [-1, 1]) {
          k.add(CYL8, '#d9b98a', { x: e * 1.8 - 0.02, y, z, rz: -Math.PI / 2, sx: 0.43, sy: 0.06, sz: 0.43 });
          k.add(CYL8, '#b98f5c', { x: e * 1.81 - 0.03, y, z, rz: -Math.PI / 2, sx: 0.2, sy: 0.08, sz: 0.2 });
        }
      }
    for (const x of [-1.2, 1.2]) for (const s of [-1, 1]) k.add(BOX, '#5a3d2a', { x, y: -0.3, z: s * 1.42, rx: -s * 0.12, sx: 0.12, sy: 1.5, sz: 0.12 });
  },
  trailhead({ k, g, dusk, ground, rand }) {
    // a map under a little roof, a lantern, and boards to the trails
    for (const x of [-0.85, 0.85]) k.add(BOX, '#6b4a33', { x, y: -0.4, sx: 0.16, sy: 2.75, sz: 0.16 });
    k.push(0, 0, 0.03);
    k.add(BOX, '#5a3d2a', { y: 0.78, sx: 1.6, sy: 1.18, sz: 0.09 });
    k.add(BOX, '#e9dcb8', { y: 0.86, z: 0.03, sx: 1.42, sy: 1.02, sz: 0.08 });
    for (const [x, y, w, h, c] of [[-0.3, 1.05, 0.62, 0.6, '#8fae6a'], [0.36, 1.2, 0.5, 0.42, '#c98a4a'], [0.3, 0.95, 0.4, 0.16, '#6fa3c4'], [0, 1.74, 1.2, 0.07, '#5a3d2a']] as const) k.add(BOX, c, { x, y, z: 0.045, sx: w, sy: h, sz: 0.07 });
    k.tube(BOX, '#c8402f', new THREE.Vector3(-0.5, 1.1, 0.1), new THREE.Vector3(0.1, 1.45, 0.1), 0.035);
    k.tube(BOX, '#c8402f', new THREE.Vector3(0.1, 1.45, 0.1), new THREE.Vector3(0.52, 1.1, 0.1), 0.035);
    k.pop();
    gable(k, { of: 'shake', color: '#7a5f48' }, { w: 2, d: 1, h: 0.42, y: 2.3, over: 0.15, eaves: 0.15, trim: '#5a3d2a' });
    k.push(1.75, ground(1.75, 0), 0);
    k.add(BOX, '#6b4a33', { y: -0.4, sx: 0.14, sy: 2.5, sz: 0.14 });
    [0.3, -0.4, 0.15].forEach((ry, i) => {
      k.push(0, 1.72 - i * 0.3, 0.08, ry);
      k.add(BOX, ['#b98f5c', '#a87f50', '#c49c68'][i], { x: i % 2 ? -0.32 : 0.32, sx: 0.95, sy: 0.22, sz: 0.06 });
      k.add(BOX, '#4a3324', { x: i % 2 ? -0.32 : 0.32, y: 0.08, z: 0.02, sx: 0.6, sy: 0.06, sz: 0.04 });
      k.pop();
    });
    k.pop();
    g.add(BOX, dusk ? '#ffc66b' : '#ffe6a8', { x: -1.12, y: 1.62, z: 0.1, sx: 0.2, sy: 0.28, sz: 0.2 });
    if (dusk) g.lamp(-1.12, 1.76, 0.1, LANTERN);
    k.add(CONE4, IRON, { x: -1.12, y: 1.9, z: 0.1, sx: 0.3, sy: 0.16, sz: 0.3 });
    k.add(SLAB, IRON, { x: -1, y: 2.08, z: 0.1, sx: 0.3, sy: 0.05, sz: 0.05 });
    // toadstools
    for (let i = 0; i < 5; i++) {
      const [x, z, s] = [-1.5 + rand() * 1.1, 0.5 + rand() * 0.5, 0.7 + rand() * 0.6];
      k.add(CYL8, '#f1e9d8', { x, y: ground(x, z) - 0.05, z, sx: 0.08 * s, sy: 0.26 * s, sz: 0.08 * s });
      k.add(CONE8, '#c8402f', { x, y: ground(x, z) + 0.17 * s, z, sx: 0.32 * s, sy: 0.15 * s, sz: 0.32 * s });
    }
  },
  harvestCart({ k, g, dusk, rand, ground }) {
    cart(k, '#8a5a3a');
    for (let i = 0; i < 15; i++) pumpkin(k, rand, ((i % 5) - 2) * 0.55, 1.05 + Math.floor(i / 10) * 0.32, ((Math.floor(i / 5) % 3) - 1) * 0.46 * (i < 10 ? 1 : 0.5) + (i < 10 ? 0.22 : 0), 0.52 + rand() * 0.16);
    for (const [x, z, s] of [[-1.7, 1.1, 0.8], [-1.1, 1.35, 0.5], [0.2, 1.3, 0.62]]) pumpkin(k, rand, x, ground(x, z) - 0.04, z, s);
    // a lantern on a crook
    k.tube(LOG, IRON, new THREE.Vector3(1.45, 1.4, 0.7), new THREE.Vector3(1.45, 2.5, 0.7), 0.06);
    k.add(SLAB, IRON, { x: 1.3, y: 2.48, z: 0.7, sx: 0.36, sy: 0.05, sz: 0.05 });
    g.add(BOX, dusk ? '#ffc66b' : '#ffe6a8', { x: 1.14, y: 2.08, z: 0.7, sx: 0.22, sy: 0.28, sz: 0.22 });
    if (dusk) g.lamp(1.14, 2.22, 0.7, LANTERN);
    k.add(CONE4, IRON, { x: 1.14, y: 2.34, z: 0.7, sx: 0.32, sy: 0.16, sz: 0.32 });
  },

  // ------------------------------ Silvermere
  shrine({ k, g, dusk, rand, ground }) {
    block(k, '#a39c90', 1.3, 0.8, 1.1, { y: -0.4 });
    block(k, '#efe6d2', 1.05, 1.75, 0.85, { y: 0.4 }, 'plaster');
    k.add(BOX, '#34567f', { y: 1.12, z: 0.36, sx: 0.62, sy: 0.72, sz: 0.14 });
    k.add(new THREE.CircleGeometry(0.31, 10, 0, Math.PI), '#34567f', { y: 1.83, z: 0.432 });
    k.add(cyl(8, 0.25), '#f4efe2', { y: 1.13, z: 0.44, sx: 0.24, sy: 0.52, sz: 0.16 });
    k.add(BLOB, '#e9cfae', { y: 1.72, z: 0.45, sx: 0.16, sy: 0.18, sz: 0.14 });
    k.add(BOX, '#d8cdb8', { y: 1.05, z: 0.46, sx: 0.8, sy: 0.08, sz: 0.24 });
    for (const x of [-0.24, 0.24]) g.add(BOX, dusk ? '#ffc66b' : '#d9483b', { x, y: 1.13, z: 0.5, sx: 0.08, sy: 0.14, sz: 0.08 });
    if (dusk) g.lamp(0, 1.3, 0.6, { ...LANTERN, pool: 2.5 });
    k.push(0, 0, 0, Math.PI / 2);
    gable(k, { of: 'clay', color: '#b0533a' }, { w: 0.85, d: 1.05, h: 0.5, y: 2.15, over: 0.18, eaves: 0.2, wall: { of: 'plaster', color: '#efe6d2' } });
    k.pop();
    for (const x of [-0.95, 0.95]) {
      const y = ground(x, 0.5);
      k.add(cyl(8, 0.62), '#b8653f', { x, y: y - 0.05, z: 0.5, sx: 0.42, sy: 0.45, sz: 0.42 });
      for (let i = 0; i < 7; i++) k.add(BLOB, i % 2 ? '#4d8a48' : pick(rand, BLOOMS), { x: x + Math.cos(i * 0.9) * 0.2, y: y + 0.5 + (i % 2 ? 0 : 0.12), z: 0.5 + Math.sin(i * 0.9) * 0.2, sx: 0.26, sy: 0.26, sz: 0.26 });
    }
  },
  beachedBoat({ k, rand }) {
    // up on trestles, being painted
    for (const x of [-1, 1]) {
      k.add(SLAB, WOOD, { x, y: 0.62, sx: 0.12, sy: 0.12, sz: 1.5 });
      for (const s of [-1, 1]) k.tube(BOX, WOOD, new THREE.Vector3(x, -0.25, s * 0.75), new THREE.Vector3(x, 0.64, s * 0.45), 0.09);
    }
    rowingBoat(k, { x: 0, y: 0.92, z: 0, ry: Math.PI / 2, long: 4.2, hull: pick(rand, ['#2f6f8a', '#b8432f', '#3f7a68']) });
    for (const [x, c] of [[1.6, '#2f6f8a'], [1.95, '#f4f1e8']] as const) {
      k.add(CYL12, '#b9c0c6', { x, y: 0, z: 0.95, sx: 0.28, sy: 0.3, sz: 0.28 });
      k.add(CYL12, c, { x, y: 0.29, z: 0.95, sx: 0.24, sy: 0.03, sz: 0.24 });
    }
    k.tube(BOX, '#c79a68', new THREE.Vector3(-1.9, 0, 0.8), new THREE.Vector3(-1.5, 1.9, 0.1), 0.06);
  },
  nets({ k, rand, ground }) {
    // hung up to dry between poles, with their floats
    const poles = [-1.9, 0, 1.9].map((x) => new THREE.Vector3(x, ground(x, 0), 0));
    for (const p of poles) k.add(POST, WOOD, { x: p.x, y: p.y - 0.4, sx: 0.12, sy: 2.5, sz: 0.12 });
    const net = pick(rand, ['#3f7a72', '#4f7f9a', '#7f6f52']);
    poles.slice(1).forEach((b, i) => {
      const a = poles[i];
      const n = 9;
      const at = (u: number, v: number) => new THREE.Vector3(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + 2 - 0.35 * 4 * u * (1 - u) - v * (1.25 - 0.2 * Math.sin(u * 9)), Math.sin(u * 7 + v * 2) * 0.09);
      for (let j = 0; j <= n; j++) {
        k.tube(CORD, net, at(j / n, 0), at(j / n, 1), 0.035);
        if (j % 3 === 0 && j < n) for (const v of [0, 0.2, 0.4, 0.6, 0.8, 1]) k.tube(CORD, net, at(j / n, v), at((j + 3) / n, v), v ? 0.03 : 0.05);
        if (j === n) continue;
        const f = at((j + 0.5) / n, 0);
        k.add(BLOB, j % 2 ? '#e8743a' : '#f2c63e', { x: f.x, y: f.y, z: f.z, sx: 0.15, sy: 0.13, sz: 0.13 });
      }
    });
    netPile(k, rand, 1.1, ground(1.1, 0.9), 0.9, 0.55);
  },
  barrels({ k, rand, ground }) {
    // the vintage, and the grapes for the next
    const barrel = (x: number, y: number, z: number, lying: boolean, ry = 0) => {
      k.push(x, y, z, ry, lying ? Math.PI / 2 : 0);
      for (const [h, a, b] of [[0, 0.33, 0.4], [0.36, 0.4, 0.4], [0.64, 0.4, 0.33]]) k.add(new THREE.CylinderGeometry(b, a, h === 0.36 ? 0.28 : 0.36, 10).translate(0, h + (h === 0.36 ? 0.14 : 0.18), 0), '#a2703f', {});
      for (const h of [0.14, 0.34, 0.62, 0.82]) k.add(CYL12, IRON, { y: h, sx: h === 0.14 || h === 0.82 ? 0.77 : 0.83, sy: 0.05, sz: h === 0.14 || h === 0.82 ? 0.77 : 0.83 });
      k.add(CYL12, '#c08a55', { y: 0.99, sx: 0.58, sy: 0.02, sz: 0.58 });
      k.pop();
    };
    for (const x of [-1.5, -0.65]) barrel(x, ground(x, 0) + 0.4, -0.5, true);
    barrel(-1.07, ground(-1, 0) + 1.1, -0.5, true);
    barrel(0.35, ground(0.35, 0.1) - 0.03, 0.1, false);
    for (const [x, c] of [[1.2, '#6a3b78'], [1.85, '#8fae4a']] as const) {
      const y = ground(x, 0.2);
      k.add(BOX, '#c79a68', { x, y: y - 0.05, z: 0.2, sx: 0.6, sy: 0.4, sz: 0.5 });
      for (let i = 0; i < 16; i++) k.add(BLOB, shade(c, 0.85 + rand() * 0.4), { x: x + (rand() - 0.5) * 0.44, y: y + 0.38 + rand() * 0.12, z: 0.2 + (rand() - 0.5) * 0.36, sx: 0.15, sy: 0.15, sz: 0.15 });
    }
    k.add(cyl(8, 0.36), '#4f7a55', { x: 0.35, y: ground(0.35, 0.1) + 0.97, z: 0.05, sx: 0.12, sy: 0.32, sz: 0.12 });
    for (const x of [0.2, 0.52]) k.add(cyl(8, 0.62), '#d9e6ea', { x, y: ground(0.35, 0.1) + 0.97, z: 0.25, sx: 0.09, sy: 0.18, sz: 0.09 });
  },
  bench({ k, g, dusk, rand, ground }) {
    // to look at the view from, its back to the road, under a lamp
    k.push(0, 0, 0, Math.PI);
    const slat = (y: number, z: number, h: number, d: number, rx = 0) => k.add(SLAB, '#a9794c', { y, z, rx, sx: 2, sy: h, sz: d });
    for (const z of [-0.14, 0.04, 0.22]) slat(0.48, z, 0.05, 0.15);
    for (const y of [0.68, 0.86, 1.04]) slat(y, -0.27 - (y - 0.68) * 0.25, 0.14, 0.05, -0.24);
    for (const x of [-0.85, 0.85]) {
      k.add(BOX, IRON, { x, y: -0.2, z: 0.24, sx: 0.07, sy: 0.68, sz: 0.07 });
      k.tube(BOX, IRON, new THREE.Vector3(x, -0.2, -0.2), new THREE.Vector3(x, 1.12, -0.4), 0.07);
      k.add(SLAB, IRON, { x, y: 0.7, z: 0, sx: 0.07, sy: 0.05, sz: 0.55 });
    }
    k.pop();
    k.add(CYL8, IRON, { x: 1.55, y: ground(1.55, -0.2) - 0.3, z: -0.2, sx: 0.12, sy: 3.4, sz: 0.12 });
    g.add(BLOB, dusk ? '#ffd98a' : '#f4ecd2', { x: 1.55, y: ground(1.55, -0.2) + 3.2, z: -0.2, sx: 0.4, sy: 0.4, sz: 0.4 });
    if (dusk) g.lamp(1.55, ground(1.55, -0.2) + 3.2, -0.2, LAMPPOST);
    const [x, y] = [-1.5, ground(-1.5, 0)];
    k.add(cyl(4, 0.6), '#b9ae99', { x, y: y - 0.1, ry: Math.PI / 4, sx: 0.8, sy: 0.55, sz: 0.8 });
    for (let i = 0; i < 10; i++) k.add(BLOB, i % 2 ? '#4d8a48' : pick(rand, BLOOMS), { x: x + (rand() - 0.5) * 0.6, y: y + 0.55 + rand() * 0.2, z: (rand() - 0.5) * 0.6, sx: 0.28, sy: 0.28, sz: 0.28 });
  },
  mooredSign({ k, rand, ground }) {
    // an anchor and a board with the name of the bay
    for (const x of [-1, 1]) k.add(CYL8, '#6b513c', { x, y: ground(x, 0) - 0.4, sx: 0.22, sy: 2.3, sz: 0.22 });
    k.push(0, 0, 0.1);
    board(k, 2.2, 0.62, 1.05, '#24425f', '#f4f1e8', 2);
    k.add(BOX, '#f4f1e8', { y: 1.67, sx: 2.34, sy: 0.07, sz: 0.12 });
    k.add(BOX, '#f4f1e8', { y: 1, sx: 2.34, sy: 0.07, sz: 0.12 });
    k.pop();
    k.push(1.75, ground(1.75, 0.3), 0.3, 0.3);
    k.add(SLAB, IRON, { y: 0.75, rz: 0.25, sx: 0.12, sy: 1.4, sz: 0.12 });
    k.add(new THREE.TorusGeometry(0.5, 0.07, 5, 10, Math.PI), IRON, { x: 0.12, y: 0.55, rz: Math.PI + 0.25 });
    k.add(SLAB, '#6b4a33', { x: -0.13, y: 1.25, rz: 0.25, sx: 0.8, sy: 0.1, sz: 0.1 });
    k.add(new THREE.TorusGeometry(0.12, 0.035, 4, 8), IRON, { x: -0.2, y: 1.55 });
    k.pop();
    for (let i = 0; i < 8; i++) {
      const [x, z] = [-1.4 + rand() * 2.4, 0.35 + rand() * 0.4];
      k.add(BLOB, i % 2 ? '#4d8a48' : pick(rand, ['#7f9be8', '#a9b8f2', '#ffffff']), { x, y: ground(x, z) + 0.14 + (i % 2 ? 0 : 0.1), z, sx: 0.36, sy: 0.34, sz: 0.36 });
    }
  },

  // ------------------------------ Emberwood, up on the mountain
  snowman({ k, rand, ground }) {
    // one that took all afternoon, with a small one that didn't
    const scarf = pick(rand, ['#c8402f', '#2f6fb0', '#3f8f5a']);
    const balls = (sizes: number[]) => {
      let y = 0;
      for (const s of sizes) {
        k.add(LEAFY, SNOW, { y: y + s * 0.42, ry: s * 7, sx: s, sy: s * 0.92, sz: s });
        y += s * 0.74;
      }
      return y;
    };
    balls([1.35, 1, 0.68]);
    const head = 1.99;
    for (const x of [-0.12, 0.12]) k.add(BLOB, '#22252a', { x, y: head + 0.12, z: 0.3, sx: 0.08, sy: 0.08, sz: 0.06 });
    k.add(cyl(6, 0.1), '#e8803a', { y: head + 0.01, z: 0.3, rx: Math.PI / 2 + 0.08, sx: 0.12, sy: 0.42, sz: 0.12 });
    for (let i = -2; i <= 2; i++) k.add(BLOB, '#22252a', { x: i * 0.07, y: head - 0.15 + Math.abs(i) * 0.025, z: 0.3, sx: 0.045, sy: 0.045, sz: 0.04 });
    for (const y of [1.1, 1.36]) k.add(BLOB, '#22252a', { y, z: 0.49 - (y - 1.1) * 0.2, sx: 0.09, sy: 0.09, sz: 0.06 });
    k.add(new THREE.TorusGeometry(0.3, 0.085, 5, 12), scarf, { y: head - 0.28, rx: Math.PI / 2 });
    k.add(SLAB, scarf, { x: 0.2, y: head - 0.6, z: 0.4, rx: -0.12, rz: 0.12, sx: 0.17, sy: 0.6, sz: 0.05 });
    k.add(CYL12, '#2a2d34', { y: head + 0.27, sx: 0.72, sy: 0.05, sz: 0.72 });
    k.add(cyl(12, 0.54), '#2a2d34', { y: head + 0.3, sx: 0.44, sy: 0.42, sz: 0.44 });
    k.add(CYL12, scarf, { y: head + 0.32, sx: 0.47, sy: 0.09, sz: 0.47 });
    for (const e of [-1, 1]) {
      const hand = new THREE.Vector3(e * 1.05, 1.75, 0.15);
      k.tube(LOG, '#5a3d2a', new THREE.Vector3(e * 0.4, 1.25, 0.05), hand, 0.06);
      for (const [dx, dy] of [[0.2, 0.1], [0.08, 0.24], [0.22, -0.06]]) k.tube(LOG, '#5a3d2a', hand, hand.clone().add(new THREE.Vector3(e * dx, dy, 0)), 0.035);
    }
    const x = -1.5;
    k.push(x, ground(x, 0.3), 0.3, 0.25);
    balls([0.75, 0.5]);
    for (const e of [-0.09, 0.09]) k.add(BLOB, '#22252a', { x: e, y: 0.82, z: 0.21, sx: 0.06, sy: 0.06, sz: 0.05 });
    k.add(cyl(6, 0.1), '#e8803a', { y: 0.74, z: 0.22, rx: Math.PI / 2, sx: 0.08, sy: 0.24, sz: 0.08 });
    k.add(DOME, '#e0a63a', { y: 0.88, sx: 0.44, sy: 0.4, sz: 0.44 });
    k.add(BLOB, '#f6f1e4', { y: 1.12, sx: 0.15, sy: 0.15, sz: 0.15 });
    k.pop();
  },
  skis({ k, rand, ground }) {
    // left standing in the snow while their owners have lunch
    const colors = ['#d9382c', '#2f7fd0', '#f2b632', '#3f9d5b', '#e87aa4', '#24425f'];
    k.add(BOX, '#7a5a40', { y: 0.95, sx: 3.6, sy: 0.12, sz: 0.12 });
    for (const e of [-1.6, 1.6]) for (const z of [-1, 1]) k.tube(BOX, '#7a5a40', new THREE.Vector3(e, ground(e, z * 0.6) - 0.3, z * 0.6), new THREE.Vector3(e, 1.02, 0), 0.1);
    for (let i = 0; i < 5; i++) {
      const x = -1.35 + i * 0.66 + rand() * 0.12;
      const color = colors[(i + Math.floor(rand() * 2)) % colors.length];
      for (const e of [-0.07, 0.07]) {
        k.push(x + e, -0.1, 0.32, 0, -0.27);
        k.add(BOX, color, { sx: 0.1, sy: 1.75, sz: 0.035 });
        k.add(BOX, '#f6f1e4', { y: 1.05, sx: 0.102, sy: 0.22, sz: 0.04 });
        k.add(SLAB, color, { y: 1.83, z: 0.05, rx: 0.5, sx: 0.09, sy: 0.24, sz: 0.035 });
        k.add(BOX, IRON, { y: 0.72, z: 0.04, sx: 0.09, sy: 0.3, sz: 0.06 });
        k.pop();
      }
      if (i % 2) continue;
      for (const e of [0.2, 0.32]) {
        k.tube(LOG, '#c9ced3', new THREE.Vector3(x + e, 0, 0.36), new THREE.Vector3(x + e, 1.25, 0.02), 0.03);
        k.add(CYL8, IRON, { x: x + e, y: 1.16, z: 0.03, sx: 0.06, sy: 0.16, sz: 0.06 });
      }
    }
  },
  sleds({ k }) {
    // a wooden one pulled up by its rope, another stood on end, and a round one
    const wood = '#b98f5c';
    const sled = (red: Col) => {
      for (const x of [-0.28, 0.28]) {
        k.add(SLAB, red, { x, y: 0.05, z: -0.1, sx: 0.06, sy: 0.06, sz: 1.35 });
        k.add(new THREE.TorusGeometry(0.2, 0.03, 4, 8, Math.PI * 0.75).rotateY(-Math.PI / 2), red, { x, y: 0.22, z: 0.56, rx: 0.9 });
        for (const z of [-0.5, 0.25]) k.add(BOX, red, { x, y: 0.05, z, sx: 0.05, sy: 0.25, sz: 0.05 });
      }
      for (const x of [-0.24, -0.08, 0.08, 0.24]) k.add(SLAB, wood, { x, y: 0.32, z: -0.1, sx: 0.13, sy: 0.035, sz: 1.3 });
    };
    k.push(-1, -0.02, 0.2, 0.9);
    sled('#c8382c');
    k.tube(CORD, '#e9e2cf', new THREE.Vector3(0, 0.3, 0.6), new THREE.Vector3(0.2, 0.02, 1.5), 0.04);
    k.pop();
    k.add(BOX, '#7a5a40', { x: 0.75, y: -0.4, z: -0.35, sx: 0.14, sy: 1.8, sz: 0.14 });
    k.push(0.75, 0.72, -0.12, 0, -Math.PI / 2 - 0.16);
    sled('#2f6fb0');
    k.pop();
    k.add(cyl(14, 0.36), '#f2b632', { x: 1.45, y: 0.05, z: 0.35, rx: 0.9, rz: -0.25, sx: 0.95, sy: 0.14, sz: 0.95 });
  },
  igloo({ k, rand }) {
    // courses of blocks, each set a little further in, and a tunnel to crawl in by
    const R = 1.75;
    k.add(DOME, SNOW, { y: -0.5, sx: 6.4, sy: 2, sz: 6 });
    k.push(0, 0.42, 0);
    for (let r = 0; r < 6; r++) {
      const [a, b] = [(r / 6) * Math.PI * 0.46, ((r + 1) / 6) * Math.PI * 0.46];
      const [y, out] = [Math.sin((a + b) / 2) * R, Math.cos((a + b) / 2) * R];
      const n = Math.max(5, Math.round((out * Math.PI * 2) / 0.72));
      for (let i = 0; i < n; i++) {
        const turn = ((i + (r % 2) / 2) / n) * Math.PI * 2;
        if (r < 2 && Math.cos(turn) > 0.94) continue;
        k.push(Math.sin(turn) * out, y - 0.12, Math.cos(turn) * out, turn, -(a + b) / 2);
        k.add(SLAB, shade(SNOW, 0.86 + rand() * 0.14), { sx: ((out * Math.PI * 2) / n) * 0.96, sy: 0.47, sz: 0.24 });
        k.pop();
      }
    }
    k.add(DOME, shade(SNOW, 0.95), { y: R * 0.86, sx: 1.1, sy: 0.42, sz: 1.1 });
    k.add(DOME, '#7d92b8', { y: -0.2, sx: R * 1.86, sy: R * 1.8, sz: R * 1.86 });
    for (const z of [1.7, 2.1]) for (let i = 0; i < 7; i++) {
      const turn = ((i + 0.5) / 7 - 0.5) * Math.PI;
      k.push(Math.sin(turn) * 0.62, Math.cos(turn) * 0.8 - 0.05, z);
      k.add(SLAB, shade(SNOW, 0.86 + rand() * 0.14), { rz: -turn, sx: 0.36, sy: 0.24, sz: 0.38 });
      k.pop();
    }
    k.add(BOX, '#2f3d5a', { y: -0.2, z: 1.55, sx: 0.98, sy: 0.85, sz: 0.1 });
    // someone's shovel
    k.push(1.75, -0.1, 1.2, -0.4, 0.12);
    k.add(BOX, '#b98f5c', { y: 0.35, sx: 0.05, sy: 1, sz: 0.05 });
    k.add(BOX, '#c8382c', { sx: 0.32, sy: 0.42, sz: 0.04 });
    k.add(SLAB, '#b98f5c', { y: 1.35, sx: 0.24, sy: 0.05, sz: 0.05 });
    k.pop();
    k.pop();
  },
  pisteSign({ k, rand }) {
    // which way the runs go, how hard each is, and a cap of snow on the post
    k.add(CYL8, '#6b4a33', { y: -0.4, sx: 0.2, sy: 3.3, sz: 0.2 });
    k.add(BLOB, SNOW, { y: 2.92, sx: 0.36, sy: 0.24, sz: 0.36 });
    ['#2f9d5b', '#2f7fd0', '#c8382c', '#22252a'].slice(rand() < 0.5 ? 0 : 1).forEach((color, i) => {
      const e = i % 2 ? -1 : 1;
      k.push(0, 2.5 - i * 0.42, 0.1, -e * 0.18);
      k.add(BOX, '#e9d9b4', { x: e * 0.52, sx: 1.25, sy: 0.32, sz: 0.06 });
      k.add(cyl(3), '#e9d9b4', { x: e * 1.2, y: 0.16, z: -0.03, rx: Math.PI / 2, ry: e * Math.PI / 2, sx: 0.37, sy: 0.06, sz: 0.3 });
      k.add(CYL12, color, { x: e * 0.08, y: 0.16, z: 0.02, rx: Math.PI / 2, sx: 0.23, sy: 0.03, sz: 0.23 });
      k.add(BOX, '#4a3324', { x: e * 0.64, y: 0.12, z: 0.02, sx: 0.7 - (i % 3) * 0.14, sy: 0.08, sz: 0.04 });
      k.add(BOX, SNOW, { x: e * 0.52, y: 0.31, sx: 1.22, sy: 0.07, sz: 0.11 });
      k.pop();
    });
  },
  weatherMast({ k }) {
    // cups and a vane for the wind, a panel for the sun, a box with louvers for the cold, and a pole marked for how deep the snow is
    const STEEL = '#8d96a3';
    k.add(CYL8, STEEL, { y: -0.5, sx: 0.13, sy: 5.7, sz: 0.13 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      k.tube(CORD, '#5d656f', new THREE.Vector3(0, 4.3, 0), new THREE.Vector3(Math.sin(a) * 2.1, -0.2, Math.cos(a) * 2.1), 0.03);
      k.tube(CORD, IRON, new THREE.Vector3(0, 5.22, 0), new THREE.Vector3(Math.sin(a) * 0.34, 5.22, Math.cos(a) * 0.34), 0.045);
      k.add(DOME, '#c8382c', { x: Math.sin(a) * 0.4, y: 5.22, z: Math.cos(a) * 0.4, rx: Math.PI / 2, ry: a + Math.PI / 2, sx: 0.22, sy: 0.24, sz: 0.22 });
    }
    k.add(SLAB, STEEL, { y: 4.55, sx: 1.7, sy: 0.07, sz: 0.07 });
    k.add(BOX, IRON, { x: -0.78, y: 4.58, sx: 0.05, sy: 0.4, sz: 0.05 });
    k.add(SLAB, '#f2b632', { x: -0.78, y: 5, z: 0.12, sx: 0.04, sy: 0.05, sz: 0.8 });
    k.add(SLAB, '#f2b632', { x: -0.78, y: 5, z: -0.34, sx: 0.04, sy: 0.3, sz: 0.26 });
    k.add(CYL12, '#f4f4ef', { x: 0.78, y: 4.6, sx: 0.24, sy: 0.3, sz: 0.24 });
    k.push(0, 2.75, 0.2, 0, 0.75);
    k.add(BOX, '#c9ced3', { y: -0.05, sx: 1.16, sy: 0.05, sz: 0.76 });
    for (const x of [-0.28, 0.28]) k.add(BOX, '#223a6b', { x, sx: 0.52, sy: 0.03, sz: 0.68 });
    k.pop();
    k.push(-1.35, 0, 0.35);
    for (const x of [-0.3, 0.3]) for (const z of [-0.24, 0.24]) k.add(BOX, '#f4f4ef', { x, y: -0.4, z, sx: 0.07, sy: 1.75, sz: 0.07 });
    k.add(BOX, '#d3d8dc', { y: 1.3, sx: 0.66, sy: 0.78, sz: 0.54 });
    for (let i = 0; i < 6; i++) k.add(SLAB, '#ffffff', { y: 1.38 + i * 0.13, sx: 0.78, sy: 0.05, sz: 0.66 });
    k.add(BOX, '#f4f4ef', { y: 2.1, sx: 0.96, sy: 0.07, sz: 0.84 });
    k.add(BOX, SNOW, { y: 2.17, sx: 0.98, sy: 0.13, sz: 0.86 });
    k.pop();
    for (let i = 0; i < 6; i++) k.add(BOX, i % 2 ? '#c8382c' : '#f4f4ef', { x: 1.3, y: -0.5 + i * 0.45, z: 0.4, sx: 0.12, sy: 0.45, sz: 0.06 });
  },
  snowyLogs({ k, rand }) {
    // firewood under a little roof, for the hut higher up
    for (const x of [-1.35, 1.35]) for (const z of [-0.45, 0.45]) k.add(BOX, '#5a3d2a', { x, y: -0.4, z, sx: 0.12, sy: z > 0 ? 2.15 : 1.9, sz: 0.12 });
    for (let r = 0; r < 6; r++)
      for (let i = 0; i < 9 - (r % 2); i++) {
        const [x, y] = [(i - 4 + (r % 2) / 2) * 0.28, 0.13 + r * 0.235];
        const size = 0.25 + rand() * 0.03;
        k.add(CYL8, pick(rand, ['#6b4a33', '#5e4330', '#76543a']), { x, y, z: -0.4, rx: Math.PI / 2, sx: size, sy: 0.8, sz: size });
        k.add(CYL8, pick(rand, ['#d9b98a', '#cda976']), { x, y, z: 0.39, rx: Math.PI / 2, sx: size * 0.8, sy: 0.03, sz: size * 0.8 });
      }
    k.push(0, 1.7, 0, 0, -0.24);
    k.add(BOX, '#7a5a40', { sx: 3.2, sy: 0.08, sz: 1.5 });
    k.add(BOX, SNOW, { y: 0.07, sx: 3.24, sy: 0.17, sz: 1.52 });
    k.pop();
    k.add(cyl(9), '#6b4a33', { x: 1.95, y: -0.2, z: 0.6, sx: 0.56, sy: 0.6, sz: 0.56 });
    k.add(cyl(9), '#d9b98a', { x: 1.95, y: 0.4, z: 0.6, sx: 0.5, sy: 0.02, sz: 0.5 });
    k.add(SLAB, '#b98f5c', { x: 2.1, y: 0.74, z: 0.6, rz: -0.6, sx: 0.05, sy: 0.72, sz: 0.05 });
    k.add(SLAB, '#aab2b8', { x: 1.92, y: 0.48, z: 0.6, rz: -0.6, sx: 0.27, sy: 0.13, sz: 0.05 });
  },
};

/** a scattering of flowers round something */
function flowers(k: Kit, rand: () => number, ground: Scene['ground'], colors: string[], n: number) {
  for (let i = 0; i < n; i++) {
    const [a, r] = [rand() * Math.PI * 2, FIND_R * (0.55 + rand() * 0.4)];
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r * 0.6];
    const y = ground(x, z);
    k.add(cyl(4), '#5b9a45', { x, y: y - 0.05, z, sx: 0.05, sy: 0.5, sz: 0.05 });
    k.add(CONE8, pick(rand, colors), { x, y: y + 0.3, z, sx: 0.13, sy: 0.4, sz: 0.13 });
  }
}
