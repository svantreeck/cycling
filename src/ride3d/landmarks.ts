/**
 * Points of interest along a route: farms, windmills, villages, ponds, wind turbines, castles, standing stones, fire
 * lookouts, cabins, fields of sheep, cows, horses, flowers, fruit trees and vines, deer, cafés, chapels, a ruined abbey,
 * observatories, campsites and sawmills (placed by landmarkPlan.ts), plus things that follow the road (poplar avenues, lanterns up the
 * climbs, crowds and bunting at the start line and summits) and things in the sky (hot-air balloons, birds).
 *
 * Everything is built from primitives at load time, like the rest of the world. Each landmark's static parts are
 * merged into one mesh (and its lit windows into a second), so a whole village is two draw calls; things that move
 * (sails, rotors, balloons, birds, smoke, crowds) are kept apart and animated in update().
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lapPos, routeAt, segmentsOf, type Route, type RouteId } from '../game/routes';
import { crowdZones, SCENERY, type Placed } from './landmarkPlan';
import { DIP_FULL_M, POND_SHORE_M, type Terrain } from './terrain';

type Col = THREE.ColorRepresentation;

interface Xf {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/** seeded random so every load builds the same world */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const pick = <T>(rand: () => number, xs: T[]) => xs[Math.floor(rand() * xs.length) % xs.length];

// unit shapes: each 1 m across, sitting on y = 0 unless noted
const BOX = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
/** a gable roof: ridge along x, 1 wide (z) and 1 high */
const PRISM = new THREE.CylinderGeometry(1, 1, 1, 3)
  .rotateZ(-Math.PI / 2)
  .rotateX(-Math.PI / 2)
  .translate(0, 0.5, 0)
  .scale(1, 1 / 1.5, 1 / Math.sqrt(3));
const cyl = (seg: number, top = 0.5) => new THREE.CylinderGeometry(top, 0.5, 1, seg).translate(0, 0.5, 0);
const CYL8 = cyl(8);
const CYL12 = cyl(12);
const CONE4 = new THREE.ConeGeometry(0.5 * Math.SQRT2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
const CONE8 = new THREE.ConeGeometry(0.5, 1, 8).translate(0, 0.5, 0);
const BLOB = new THREE.IcosahedronGeometry(0.5, 1);
const ROCK = new THREE.IcosahedronGeometry(0.5, 0);
/** a bike wheel, upright in the x–y plane */
const WHEEL = new THREE.TorusGeometry(0.34, 0.035, 4, 14);
const DOME = new THREE.SphereGeometry(0.5, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const Y = new THREE.Vector3(0, 1, 0);

/**
 * Collects coloured parts and merges them into one mesh. Parts are placed in the current frame (push/pop), so a
 * house can be built in its own coordinates and turned as a whole.
 */
class Kit {
  private geos: THREE.BufferGeometry[] = [];
  private frames: THREE.Matrix4[] = [new THREE.Matrix4()];
  private m = new THREE.Matrix4();
  private c = new THREE.Color();

  push(x: number, y: number, z: number, ry = 0) {
    const f = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    this.frames.push(this.frame.clone().multiply(f));
  }
  pop() {
    this.frames.pop();
  }
  get frame() {
    return this.frames[this.frames.length - 1];
  }

  add(geo: THREE.BufferGeometry, color: Col, t: Xf = {}) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0));
    this.m.compose(new THREE.Vector3(t.x ?? 0, t.y ?? 0, t.z ?? 0), q, new THREE.Vector3(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1));
    this.addMatrix(geo, color, this.m);
  }

  /** a unit-height shape (on y = 0) stretched from a to b, `w` thick */
  tube(geo: THREE.BufferGeometry, color: Col, a: THREE.Vector3, b: THREE.Vector3, w: number) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    this.m.compose(a, new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize()), new THREE.Vector3(w, len, w));
    this.addMatrix(geo, color, this.m);
  }

  private addMatrix(geo: THREE.BufferGeometry, color: Col, m: THREE.Matrix4) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    g.clearGroups();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(this.frame, m));
    this.c.set(color);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([this.c.r, this.c.g, this.c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geos.push(g);
  }

  /** this frame's local point in the kit's coordinates */
  point(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.frame);
  }

  build(mat: THREE.Material): THREE.Mesh | null {
    if (!this.geos.length) return null;
    const g = mergeGeometries(this.geos);
    this.geos.forEach((x) => x.dispose());
    this.geos = [];
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  }
}

interface Look {
  walls: string[];
  roofs: string[];
  /** a windmill's tower */
  mill: string;
  stone: string;
  wood: string;
}

const LOOKS: Record<RouteId, Look> = {
  valley: { walls: ['#efe6d2', '#e8d7b5', '#f3efe6', '#d9c3a0'], roofs: ['#a4503a', '#8e4433', '#5b5f6e', '#b5653f'], mill: '#ece6d6', stone: '#9c9384', wood: '#6b4a33' },
  rolling: { walls: ['#ece4d4', '#d6c6a8', '#c9b48c', '#e6dccb'], roofs: ['#a88a52', '#8f7444', '#5b5f6e', '#9b7d48'], mill: '#a8553a', stone: '#a29a8a', wood: '#6b4a33' },
  emberwood: { walls: ['#7a5236', '#8a6040', '#6b4a33', '#9a7250'], roofs: ['#3f3a3a', '#4b3b33', '#2f4a3a', '#5a3a2e'], mill: '#8a6040', stone: '#857c70', wood: '#5a3d2a' },
};

const SHIRTS = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#ffffff', '#e67e22', '#9b59b6', '#1abc9c', '#ff6f91', '#34495e'];
const PENNANTS = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#ffffff', '#e67e22'];
const BRIGHT = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#e67e22', '#9b59b6', '#1abc9c', '#ff6f91'];
const BALLOONS: [string, string][] = [
  ['#e74c3c', '#f1c40f'],
  ['#3498db', '#ffffff'],
  ['#9b59b6', '#f39c12'],
  ['#2ecc71', '#f1c40f'],
  ['#e67e22', '#2c3e50'],
  ['#ff6f91', '#ffffff'],
];

/** a four-legged animal's proportions (m, before scaling by s) and colours */
interface Beast {
  s: number;
  len: number;
  w: number;
  h: number;
  leg: number;
  neck: number;
  /** width, height, length */
  head: [number, number, number];
  coat: Col;
  legs?: Col;
  face?: Col;
  tail?: Col;
  patches?: Col;
  antlers?: boolean;
  graze?: boolean;
}

/** up to n spots in a hx × hz box round the centre, at least `gap` apart */
function scatter(rand: () => number, n: number, hx: number, hz: number, gap: number) {
  const out: [number, number][] = [];
  for (let t = 0; out.length < n && t < n * 30; t++) {
    const x = (rand() * 2 - 1) * hx;
    const z = (rand() * 2 - 1) * hz;
    if (!out.some(([a, b]) => Math.hypot(a - x, b - z) < gap)) out.push([x, z]);
  }
  return out;
}

export interface LandmarkOpts {
  route: Route;
  terrain: Terrain;
  plan: Placed[];
  dusk: boolean;
  low: boolean;
}

export class Landmarks {
  readonly group = new THREE.Group();
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private window: string;
  private look: Look;
  /** things that turn: about their z axis (sails, rotors) or y (an observatory's dome) */
  private spinners: { obj: THREE.Object3D; speed: number; y?: boolean }[] = [];
  private flames: { obj: THREE.Object3D; phase: number }[] = [];
  private balloons: { obj: THREE.Object3D; base: THREE.Vector3; phase: number; burner: THREE.Object3D }[] = [];
  private emitters: THREE.Vector3[] = [];
  private smoke?: THREE.InstancedMesh;
  private birds?: { left: THREE.InstancedMesh; right: THREE.InstancedMesh; flocks: { c: THREE.Vector3; r: number; speed: number; n: number }[] };
  private crowd?: { bodies: THREE.InstancedMesh; heads: THREE.InstancedMesh; flags: THREE.InstancedMesh; people: { p: THREE.Vector3; ry: number; zone: number; phase: number; flag: number }[]; zones: number[]; jumping: boolean };
  private dummy = new THREE.Object3D();

  constructor(private o: LandmarkOpts) {
    this.window = o.dusk ? '#ffcf6b' : '#5d6a7a';
    this.look = LOOKS[o.route.id];
    const builders: Record<Placed['kind'], (k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) => void> = {
      farm: (k, g, p, r) => this.farm(k, g, p, r),
      windmill: (k, g, p, r, grp) => this.windmill(k, g, p, r, grp),
      village: (k, g, p, r) => this.village(k, g, p, r),
      pond: (k, _g, p, r, grp) => this.pond(k, p, r, grp),
      turbine: (k, g, p, r, grp) => this.turbine(k, g, p, r, grp),
      castle: (k, g, p, r) => this.castle(k, g, p, r),
      stones: (k, _g, p, r) => this.stones(k, p, r),
      lookout: (k, g, p) => this.lookout(k, g, p),
      cabins: (k, g, p, r, grp) => this.cabins(k, g, p, r, grp),
      sheep: (k, _g, p, r) => this.sheepField(k, p, r),
      cows: (k, _g, p, r) => this.cows(k, p, r),
      horses: (k, g, p, r) => this.horses(k, g, p, r),
      deer: (k, _g, p, r) => this.deer(k, p, r),
      orchard: (k, _g, p, r) => this.orchard(k, p, r),
      flowers: (k, _g, p, r) => this.flowers(k, p, r),
      vineyard: (k, g, p, r) => this.vineyard(k, g, p, r),
      cafe: (k, g, p, r) => this.cafe(k, g, p, r),
      chapel: (k, g, p, r) => this.chapel(k, g, p, r),
      abbey: (k, _g, p, r) => this.abbey(k, p, r),
      observatory: (k, g, p, r, grp) => this.observatory(k, g, p, r, grp),
      campsite: (k, g, p, r, grp) => this.campsite(k, g, p, r, grp),
      sawmill: (k, g, p, r) => this.sawmill(k, g, p, r),
    };
    for (const p of o.plan) {
      const grp = new THREE.Group();
      grp.position.set(p.x, p.y, p.z);
      grp.rotation.y = p.rot;
      grp.scale.setScalar(SCALE[p.kind]);
      grp.updateMatrixWorld();
      const solid = new Kit();
      const glow = new Kit();
      const smokeFrom = this.emitters.length;
      builders[p.kind](solid, glow, p, rng(p.seed), grp);
      // chimney tops were noted in the landmark's own coordinates
      for (let i = smokeFrom; i < this.emitters.length; i++) grp.localToWorld(this.emitters[i]);
      this.addKits(grp, solid, glow);
      this.group.add(grp);
    }
    this.buildSheep();
    this.buildAvenues();
    this.buildRoadside();
    this.buildBalloons();
    if (!o.low) {
      this.buildBirds();
      this.buildSmoke();
    }
  }

  private turns: Record<string, number> = {};

  /** the next of a few looks for a kind, so a route's fields and cafés differ from one another */
  private variant<T>(kind: string, xs: readonly T[]): T {
    const n = (this.turns[kind] = (this.turns[kind] ?? -1) + 1);
    return xs[(n + this.o.route.id.length) % xs.length];
  }

  private addKits(parent: THREE.Object3D, solid: Kit, glow?: Kit) {
    const s = solid.build(this.solid);
    if (s) {
      s.castShadow = !this.o.low;
      parent.add(s);
    }
    const g = glow?.build(this.glowMat);
    if (g) parent.add(g);
    return s;
  }

  // ------------------------------------------------------------ ground

  /** ground height under a landmark's local point, in its own (scaled) coordinates, which start at its lowest ground */
  private ground(p: Placed, lx: number, lz: number) {
    const S = SCALE[p.kind];
    const c = Math.cos(p.rot);
    const s = Math.sin(p.rot);
    return (this.o.terrain.heightAt(p.x + (lx * c + lz * s) * S, p.z + (-lx * s + lz * c) * S) - p.y) / S;
  }

  /** the lowest ground under a w×d footprint centred on (lx, lz), turned by ry */
  private base(p: Placed, lx: number, lz: number, w: number, d: number, ry = 0) {
    let y = this.ground(p, lx, lz);
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const ax = (a * w) / 2;
      const bz = (b * d) / 2;
      y = Math.min(y, this.ground(p, lx + ax * c + bz * s, lz - ax * s + bz * c));
    }
    return y;
  }

  /** height of the verge beside the road, which slopes from the road edge down to the ground (world.ts buildRoad) */
  private verge(d: number, l: number) {
    const p = routeAt(this.o.route, d);
    const sgn = Math.sign(l) || 1;
    const far = this.o.terrain.heightAt(p.x - p.dz * sgn * DIP_FULL_M, p.z + p.dx * sgn * DIP_FULL_M) - 0.25;
    const t = Math.min(1, Math.max(0, (Math.abs(l) - 3.5) / (DIP_FULL_M - 3.5)));
    return { x: p.x - p.dz * l, z: p.z + p.dx * l, y: p.y + 0.03 + (far - p.y - 0.03) * t, ry: Math.atan2(p.dx, p.dz) };
  }

  // ------------------------------------------------------------ buildings

  /**
   * A house: walls on a stone footing (deep enough for a slope), a gable roof along its width, lit windows and a door
   * on the front (+z), and maybe a chimney that smokes.
   */
  private house(
    k: Kit,
    g: Kit,
    p: Placed,
    lx: number,
    lz: number,
    o: { w: number; d: number; h: number; ry?: number; wall: Col; roof: Col; roofH?: number; chimney?: boolean; smoke?: boolean; door?: boolean },
  ) {
    const ry = o.ry ?? 0;
    const y0 = this.base(p, lx, lz, o.w + 1, o.d + 1, ry);
    const roofH = o.roofH ?? o.d * 0.55;
    k.push(lx, y0, lz, ry);
    g.push(lx, y0, lz, ry);
    k.add(BOX, this.look.stone, { y: -4, sx: o.w + 0.3, sy: 4.4, sz: o.d + 0.3 });
    k.add(BOX, o.wall, { y: 0.4, sx: o.w, sy: o.h, sz: o.d });
    k.add(PRISM, o.roof, { y: 0.4 + o.h, sx: o.w + 0.7, sy: roofH, sz: o.d + 0.8 });
    // gable ends, in the wall colour, so the roof's triangles aren't hollow-looking
    k.add(PRISM, o.wall, { y: 0.4 + o.h - 0.01, sx: o.w - 0.02, sy: roofH * 0.97, sz: o.d - 0.02 });
    const wy = 0.4 + o.h * 0.55;
    const n = Math.max(1, Math.floor(o.w / 2.6));
    for (let i = 0; i < n; i++) {
      const x = -o.w / 2 + (o.w / n) * (i + 0.5);
      if (o.door !== false && i === Math.floor(n / 2)) {
        k.add(BOX, '#3b2a22', { x, y: 0.4, z: o.d / 2, sx: 1, sy: Math.min(2.1, o.h * 0.6), sz: 0.12 });
        continue;
      }
      g.add(BOX, this.window, { x, y: wy - 0.45, z: o.d / 2 + 0.02, sx: 0.8, sy: 0.9, sz: 0.06 });
      g.add(BOX, this.window, { x, y: wy - 0.45, z: -o.d / 2 - 0.02, sx: 0.8, sy: 0.9, sz: 0.06 });
    }
    g.add(BOX, this.window, { x: o.w / 2 + 0.02, y: wy - 0.45, sx: 0.06, sy: 0.9, sz: 0.8 });
    if (o.chimney) {
      const cx = o.w * 0.28;
      const top = 0.4 + o.h + roofH * 0.9 + 0.6;
      k.add(BOX, this.look.stone, { x: cx, y: 0.4 + o.h, z: -o.d * 0.12, sx: 0.7, sy: top - 0.4 - o.h, sz: 0.7 });
      if (o.smoke) this.emitters.push(k.point(cx, top, -o.d * 0.12));
    }
    k.pop();
    g.pop();
  }

  private farm(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const L = this.look;
    // the barn, with white X-braced doors
    this.house(k, g, p, -8, -5, { w: 12, d: 8, h: 5, wall: '#9e3b2f', roof: '#4a3530', roofH: 4.2, door: false });
    const by = this.base(p, -8, -5, 13, 9);
    for (const s of [-1, 1]) {
      const a = new THREE.Vector3(-8 + s * 1.6, by + 0.5, -0.9);
      const b = new THREE.Vector3(-8 + s * 1.6 + 1.4 * -s, by + 3.6, -0.9);
      k.add(BOX, '#3b2522', { x: -8 + s * 0.8, y: by + 0.4, z: -0.95, sx: 1.6, sy: 3.4, sz: 0.1 });
      k.tube(BOX, '#f2ede4', a, b, 0.18);
    }
    this.house(k, g, p, 10, 4, { w: 8, d: 6, h: 4.4, wall: pick(rand, L.walls), roof: pick(rand, L.roofs), chimney: true, smoke: true, ry: -0.2 });
    // a silo with a domed cap
    const sy = this.ground(p, -18, -8) - 1;
    k.add(CYL12, '#b8c2c8', { x: -18, y: sy, z: -8, sx: 4.2, sy: 12, sz: 4.2 });
    k.add(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#8e9aa2', { x: -18, y: sy + 12, z: -8, sx: 4.3, sy: 3, sz: 4.3 });
    // round hay bales in the field behind
    for (let i = 0; i < 7; i++) {
      const x = 4 + rand() * 18;
      const z = -10 - rand() * 12;
      k.add(CYL12, '#d9b45a', { x, y: this.ground(p, x, z) + 0.75, z, rz: Math.PI / 2, ry: rand() * 3, sx: 1.6, sy: 1.3, sz: 1.6 });
    }
    this.fence(k, p, -24, 18, 24, 18);
    this.fence(k, p, 24, 18, 24, -20);
  }

  /** a post-and-rail fence along a line, following the ground */
  private fence(k: Kit, p: Placed, x0: number, z0: number, x1: number, z1: number, post: Col = '#7a5c43', rail: Col = '#8a6a4d') {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(len / 3);
    let prev: THREE.Vector3 | null = null;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const z = z0 + ((z1 - z0) * i) / n;
      const y = this.ground(p, x, z);
      k.add(BOX, post, { x, y: y - 0.3, z, sx: 0.18, sy: 1.6, sz: 0.18 });
      const at = new THREE.Vector3(x, y, z);
      if (prev) for (const h of [0.55, 1.05]) k.tube(BOX, rail, prev.clone().setY(prev.y + h), at.clone().setY(y + h), 0.1);
      prev = at;
    }
  }

  private windmill(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const y = this.ground(p, 0, 0) - 1;
    const H = 11 + rand() * 2;
    k.add(CYL8, this.look.stone, { y: y - 3, sx: 7.4, sy: 4, sz: 7.4 });
    k.add(cyl(8, 0.32), this.look.mill, { y: y + 1, sx: 6.6, sy: H, sz: 6.6 });
    k.add(CONE8, '#3d3340', { y: y + 1 + H, sx: 5.4, sy: 3.4, sz: 5.4 });
    k.add(BOX, '#3b2a22', { y: y + 1, z: 3.1, sx: 1.2, sy: 2.2, sz: 0.4, rx: -0.05 });
    g.add(BOX, this.window, { y: y + 1 + H * 0.45, z: 2.75, sx: 0.7, sy: 0.9, sz: 0.3 });
    g.add(BOX, this.window, { y: y + 1 + H * 0.75, z: 2.35, sx: 0.6, sy: 0.8, sz: 0.3 });
    // the sails turn about an axle pointing at the road
    const rotor = new Kit();
    rotor.add(CYL8, '#3d3340', { rx: Math.PI / 2, sx: 0.9, sy: 0.8, sz: 0.9 });
    for (let i = 0; i < 4; i++) {
      rotor.push(0, 0, 0.5, 0);
      const rz = (i * Math.PI) / 2;
      const c = Math.cos(rz);
      const s = Math.sin(rz);
      const at = (u: number, v: number) => ({ x: u * c - v * s, y: u * s + v * c });
      rotor.add(BOX, '#5a4636', { ...at(0, 0), rz, sx: 0.28, sy: 10, sz: 0.22 });
      rotor.add(BOX, '#efe6cf', { ...at(-0.95, 1.6), rz, sx: 1.7, sy: 8, sz: 0.08 });
      for (let j = 0; j < 4; j++) rotor.add(BOX, '#5a4636', { ...at(-0.95, 2 + j * 2), rz, sx: 1.8, sy: 0.1, sz: 0.12 });
      rotor.pop();
    }
    const m = rotor.build(this.solid)!;
    m.castShadow = !this.o.low;
    m.position.set(0, y + 1 + H + 0.6, 3.1);
    m.rotation.z = rand() * 3;
    grp.add(m);
    this.spinners.push({ obj: m, speed: 0.45 + rand() * 0.2 });
  }

  private village(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const L = this.look;
    // the church: a nave running back from the road, a tower at its front and a spire
    const cz = -10;
    this.house(k, g, p, 0, cz, { w: 14, d: 7.5, h: 6.5, ry: Math.PI / 2, wall: this.o.route.id === 'emberwood' ? '#8f877a' : '#e9e2d2', roof: '#4c5260', roofH: 4.5, door: false });
    const ty = this.base(p, 0, cz + 8.5, 5, 5);
    k.add(BOX, L.stone, { y: ty - 4, z: cz + 8.5, sx: 4.6, sy: 4.4, sz: 4.6 });
    k.add(BOX, this.o.route.id === 'emberwood' ? '#8f877a' : '#e9e2d2', { y: ty + 0.4, z: cz + 8.5, sx: 4.2, sy: 13, sz: 4.2 });
    k.add(CONE4, '#4c5260', { y: ty + 13.4, z: cz + 8.5, sx: 4.6, sy: 9, sz: 4.6 });
    k.add(BOX, '#d4a73a', { y: ty + 22.2, z: cz + 8.5, sx: 0.15, sy: 1.6, sz: 0.15 });
    k.add(BOX, '#d4a73a', { y: ty + 22.9, z: cz + 8.5, sx: 0.9, sy: 0.15, sz: 0.15 });
    k.add(BOX, '#3b2a22', { y: ty + 0.4, z: cz + 10.75, sx: 1.6, sy: 2.6, sz: 0.12 });
    g.add(CYL12, this.window, { y: ty + 10, z: cz + 10.65, rx: Math.PI / 2, sx: 1.6, sy: 0.12, sz: 1.6 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.add(BOX, this.window, { x: s * 3.8, y: ty + 2.4, z: cz - 4 + i * 3.4, sx: 0.08, sy: 2.2, sz: 0.7 });
    // cottages round a green with a well
    const spots: [number, number, number][] = [
      [-21, 2, 0.35],
      [-13, 15, 0.1],
      [13, 15, -0.15],
      [22, 1, -0.4],
      [-20, -15, 0.6],
      [19, -15, -0.6],
    ];
    spots.forEach(([x, z, ry], i) =>
      this.house(k, g, p, x, z, {
        w: 6 + rand() * 2.5,
        d: 5 + rand() * 1.5,
        h: 3.4 + rand() * 1.4,
        ry,
        wall: pick(rand, L.walls),
        roof: pick(rand, L.roofs),
        chimney: rand() < 0.7,
        smoke: i % 3 === 0,
      }),
    );
    const wy = this.ground(p, 0, 7);
    k.add(CYL12, L.stone, { y: wy - 0.5, z: 7, sx: 2.2, sy: 1.4, sz: 2.2 });
    k.add(CONE4, '#5a3d2a', { y: wy + 2.2, z: 7, sx: 2.6, sy: 1, sz: 2.6 });
    for (const s of [-1, 1]) k.add(BOX, '#5a3d2a', { x: s * 0.9, y: wy + 0.6, z: 7, sx: 0.15, sy: 1.7, sz: 0.15 });
    // lamp posts on the green
    for (const [x, z] of [
      [-7, 9],
      [7, 9],
      [0, 2],
    ]) {
      const y = this.ground(p, x, z);
      k.add(BOX, '#2b2e36', { x, y: y - 0.3, z, sx: 0.14, sy: 3.4, sz: 0.14 });
      g.add(BOX, o_lamp(this.o.dusk), { x, y: y + 3, z, sx: 0.4, sy: 0.5, sz: 0.4 });
    }
  }

  private pond(k: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const r = p.size!;
    const level = p.level! - p.y;
    // the water reaches just under the bank all round, so the shoreline is wherever the ground meets it
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(r + POND_SHORE_M * 0.4, 40).rotateX(-Math.PI / 2),
      new THREE.MeshPhongMaterial({ color: this.o.dusk ? '#4b4f8c' : '#4f8fc4', specular: this.o.dusk ? '#ffb27a' : '#ffffff', shininess: 70 }),
    );
    water.position.y = level;
    water.receiveShadow = !this.o.low;
    grp.add(water);
    // reeds in clumps round the edge, lily pads on the water
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2;
      const rr = r * (0.9 + rand() * 0.12);
      for (let j = 0; j < 6; j++) {
        const x = Math.cos(a) * rr + (rand() - 0.5) * 2.2;
        const z = Math.sin(a) * rr + (rand() - 0.5) * 2.2;
        k.add(CONE8, rand() < 0.5 ? '#5b7a3a' : '#8a8a4a', { x, y: level - 0.4, z, sx: 0.16, sy: 1.6 + rand(), sz: 0.16 });
      }
    }
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2;
      const rr = r * (0.35 + rand() * 0.5);
      k.add(CYL8, '#4f7d3a', { x: Math.cos(a) * rr, y: level + 0.02, z: Math.sin(a) * rr, sx: 1.2, sy: 0.05, sz: 1.2 });
    }
    // a jetty out from the road side, and a rowing boat tied to it
    const z0 = r + 3;
    const z1 = r * 0.62;
    k.add(BOX, '#7a5c43', { y: level + 0.4, z: (z0 + z1) / 2, sx: 1.8, sy: 0.16, sz: z0 - z1 });
    for (let z = z1 + 0.5; z < z0; z += 2.5) for (const s of [-1, 1]) k.add(BOX, '#5a3d2a', { x: s * 0.8, y: level - 1.5, z, sx: 0.2, sy: 2.2, sz: 0.2 });
    k.add(new THREE.CylinderGeometry(0.5, 0.3, 1, 6).translate(0, 0.5, 0), '#8f4a2f', { x: 2.2, y: level - 0.15, z: z1 + 2, rx: Math.PI / 2, sx: 1.3, sy: 3.6, sz: 0.9 });
  }

  private turbine(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const y = this.ground(p, 0, 0) - 1;
    const H = 62 + rand() * 8;
    k.add(cyl(10, 0.55), '#eef0f2', { y, sx: 3.2, sy: H, sz: 3.2 });
    k.add(BOX, '#e3e6ea', { y: y + H - 0.6, z: -0.8, sx: 2.2, sy: 2.4, sz: 6 });
    g.add(BOX, '#ff3b30', { y: y + H + 1.8, z: -2.5, sx: 0.4, sy: 0.4, sz: 0.4 });
    const rotor = new Kit();
    rotor.add(CONE8, '#eef0f2', { rx: Math.PI / 2, sx: 1.6, sy: 1.8, sz: 1.6 });
    for (let i = 0; i < 3; i++) {
      const rz = (i * Math.PI * 2) / 3;
      rotor.add(new THREE.CylinderGeometry(0.18, 0.55, 1, 4).translate(0, 0.5, 0), '#f4f6f8', { z: 0.3, rz, sx: 1.3, sy: 28, sz: 0.4 });
    }
    const m = rotor.build(this.solid)!;
    m.position.set(0, y + H + 0.6, 2.4);
    m.rotation.z = rand() * 3;
    grp.add(m);
    this.spinners.push({ obj: m, speed: 0.7 + rand() * 0.25 });
  }

  /** a wall of `h` from a to b (local), on the lowest ground along it */
  private wall(k: Kit, p: Placed, a: [number, number], b: [number, number], h: number, t: number, color: Col) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const ry = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const y = Math.min(this.ground(p, ...a), this.ground(p, ...b), this.ground(p, mx, mz));
    k.add(BOX, color, { x: mx, y: y - 3, z: mz, ry, sx: len, sy: h + 3, sz: t });
    return y + h;
  }

  /** crenels round a square or circular top */
  private crenels(k: Kit, x: number, y: number, z: number, size: number, round: boolean, color: Col) {
    if (round) {
      const n = 10;
      for (let i = 0; i < n; i += 1) {
        if (i % 2) continue;
        const a = (i / n) * Math.PI * 2;
        k.add(BOX, color, { x: x + Math.cos(a) * size * 0.46, y, z: z + Math.sin(a) * size * 0.46, ry: -a, sx: 0.8, sy: 1, sz: 1.2 });
      }
      return;
    }
    for (const s of [-1, 1])
      for (let u = -size / 2 + 0.5; u <= size / 2; u += 1.6) {
        k.add(BOX, color, { x: x + u, y, z: z + (s * size) / 2, sx: 0.8, sy: 1, sz: 0.8 });
        k.add(BOX, color, { x: x + (s * size) / 2, y, z: z + u, sx: 0.8, sy: 1, sz: 0.8 });
      }
  }

  private castle(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const stone = '#8e8577';
    const dark = '#7a7266';
    // the keep
    const ky = this.base(p, 0, -6, 10, 10);
    k.add(BOX, stone, { y: ky - 5, z: -6, sx: 10, sy: 21, sz: 10 });
    this.crenels(k, 0, ky + 16, -6, 10, false, stone);
    for (const yy of [5, 10]) for (const x of [-2.5, 2.5]) g.add(BOX, this.window, { x, y: ky + yy, z: -0.97, sx: 0.5, sy: 1.4, sz: 0.06 });
    k.add(BOX, '#2b2e36', { y: ky + 16, z: -6, sx: 0.15, sy: 6, sz: 0.15 });
    k.add(BOX, '#c0392b', { x: 1.3, y: ky + 20.4, z: -6, sx: 2.6, sy: 1.5, sz: 0.06 });
    // round towers, one with a slate roof, one broken off
    const towers: [number, number, number][] = [
      [-15, 6, 12],
      [14, 8, 9],
      [-4, 16, 7.5],
    ];
    towers.forEach(([x, z, h], i) => {
      const y = this.base(p, x, z, 7, 7);
      k.add(CYL12, i === 1 ? dark : stone, { x, y: y - 4, z, sx: 7, sy: h + 4, sz: 7 });
      if (i === 0) k.add(CONE8, '#4c5260', { x, y: y + h, z, sx: 8, sy: 6, sz: 8 });
      else if (i === 2) this.crenels(k, x, y + h, z, 7, true, stone);
      g.add(BOX, this.window, { x, y: y + h * 0.6, z: z + 3.45, sx: 0.4, sy: 1.1, sz: 0.06 });
    });
    // curtain walls, with a gap where they've fallen
    this.wall(k, p, [-15, 6], [-5, -1], 6, 1.6, stone);
    this.wall(k, p, [5, -1], [9, 4], 6, 1.6, stone);
    this.wall(k, p, [-15, 6], [-9, 13], 5, 1.6, dark);
    this.wall(k, p, [-1, 17], [14, 8], 4, 1.6, stone);
    // rubble from the fallen wall
    for (let i = 0; i < 9; i++) {
      const x = 9 + rand() * 6;
      const z = 6 + rand() * 4;
      const s = 0.6 + rand() * 1.1;
      k.add(ROCK, dark, { x, y: this.ground(p, x, z), z, rx: rand() * 3, ry: rand() * 3, sx: s, sy: s * 0.7, sz: s });
    }
  }

  private stones(k: Kit, p: Placed, rand: () => number) {
    const R = 8.5;
    const n = 12;
    // three trilithons: pairs of matching uprights with a lintel across them
    const pairs = [0, 4, 8];
    const tops: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * R;
      const z = Math.sin(a) * R;
      const y = this.ground(p, x, z);
      const col = rand() < 0.3 ? '#7d8a6a' : rand() < 0.5 ? '#9a958c' : '#8c877f';
      const paired = pairs.includes(i) || pairs.includes(i - 1);
      const h = paired ? 3.8 : 2.4 + rand() * 1.4;
      tops.push(y + h - 0.5);
      if (i === 6) {
        // a fallen one
        k.add(BOX, col, { x: x * 1.15, y: y - 0.2, z: z * 1.15, ry: -a + 0.4, sx: 3.2, sy: 0.9, sz: 1.4 });
        continue;
      }
      const lean = paired ? 0 : 0.12;
      k.add(BOX, col, { x, y: y - 0.5, z, ry: -a + Math.PI / 2, rx: (rand() - 0.5) * lean, rz: (rand() - 0.5) * lean, sx: 1.5, sy: h, sz: 0.9 });
    }
    const chord = 2 * R * Math.sin(Math.PI / n);
    for (const i of pairs) {
      const am = ((i + 0.5) / n) * Math.PI * 2;
      const rr = R * Math.cos(Math.PI / n);
      k.add(BOX, '#8c877f', { x: Math.cos(am) * rr, y: Math.min(tops[i], tops[i + 1]) - 0.05, z: Math.sin(am) * rr, ry: -am + Math.PI / 2, sx: chord + 1.5, sy: 0.8, sz: 1 });
    }
    k.add(BOX, '#8c877f', { y: this.ground(p, 0, 0) - 0.3, sx: 2.6, sy: 0.9, sz: 1.3 });
  }

  private lookout(k: Kit, g: Kit, p: Placed) {
    const wood = this.look.wood;
    const y = this.ground(p, 0, 0);
    const H = 14;
    const feet = [-1, 1].flatMap((a) => [-1, 1].map((b) => [a, b] as const));
    const legs = feet.map(([a, b]) => [new THREE.Vector3(a * 3.2, this.ground(p, a * 3.2, b * 3.2) - 0.5, b * 3.2), new THREE.Vector3(a * 1.8, y + H, b * 1.8)]);
    for (const [a, b] of legs) k.tube(BOX, wood, a, b, 0.3);
    // cross-bracing on each face
    for (let i = 0; i < 4; i++) {
      const [a0, a1] = legs[[0, 1, 3, 2][i]];
      const [b0, b1] = legs[[1, 3, 2, 0][i]];
      for (const t of [0.15, 0.55]) {
        const u = t + 0.3;
        k.tube(BOX, wood, a0.clone().lerp(a1, t), b0.clone().lerp(b1, u), 0.14);
        k.tube(BOX, wood, b0.clone().lerp(b1, t), a0.clone().lerp(a1, u), 0.14);
      }
    }
    k.tube(BOX, '#4a3324', new THREE.Vector3(0, y - 0.3, 4.5), new THREE.Vector3(0, y + H, 2.1), 0.5);
    k.add(BOX, wood, { y: y + H, sx: 5.4, sy: 0.3, sz: 5.4 });
    k.add(BOX, '#6b4a33', { y: y + H + 0.3, sx: 4.2, sy: 0.9, sz: 4.2 });
    k.add(BOX, '#6b4a33', { y: y + H + 2.3, sx: 4.2, sy: 0.4, sz: 4.2 });
    for (const [a, b] of feet) k.add(BOX, wood, { x: a * 1.95, y: y + H + 0.3, z: b * 1.95, sx: 0.25, sy: 2.4, sz: 0.25 });
    g.add(BOX, this.window, { y: y + H + 1.2, sx: 3.9, sy: 1.1, sz: 3.9 });
    k.add(CONE4, '#3f3a3a', { y: y + H + 2.7, sx: 5.6, sy: 2, sz: 5.6 });
  }

  private cabins(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const L = this.look;
    const spots: [number, number, number][] = [
      [-9, -4, 0.3],
      [9, -6, -0.35],
      [0, -14, 0],
    ];
    spots.forEach(([x, z, ry], i) => {
      const log = pick(rand, ['#6b4a33', '#7a5236', '#5e4330']);
      this.house(k, g, p, x, z, { w: 6 + rand() * 1.5, d: 4.5 + rand(), h: 3, ry, wall: log, roof: pick(rand, L.roofs), roofH: 3, chimney: true, smoke: i === 0 });
    });
    // a woodpile and a campfire
    const wy = this.ground(p, 14, 2);
    for (let i = 0; i < 12; i++) k.add(CYL8, '#8a6a4d', { x: 13 + (i % 4) * 0.45, y: wy + 0.25 + Math.floor(i / 4) * 0.42, z: 2, rx: Math.PI / 2, sx: 0.45, sy: 2, sz: 0.45 });
    this.campfire(k, p, 0, 5, rand, grp);
  }

  /** a ring of stones with a flickering fire, and log benches round it */
  private campfire(k: Kit, p: Placed, x: number, z: number, rand: () => number, grp: THREE.Group) {
    const fy = this.ground(p, x, z);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.add(ROCK, '#6f6a64', { x: x + Math.cos(a) * 1.3, y: fy, z: z + Math.sin(a) * 1.3, sx: 0.6, sy: 0.45, sz: 0.6 });
    }
    for (let i = 0; i < 3; i++) k.add(BOX, '#4a3324', { x, y: fy + 0.15, z, ry: i, sx: 1.6, sy: 0.25, sz: 0.25 });
    const flame = new Kit();
    flame.add(CONE8, '#ff9a3c', { sx: 1.1, sy: 1.7, sz: 1.1 });
    flame.add(CONE8, '#ffd36b', { sx: 0.6, sy: 1.1, sz: 0.6 });
    const f = flame.build(this.glowMat)!;
    f.position.set(x, fy + 0.2, z);
    grp.add(f);
    this.flames.push({ obj: f, phase: rand() * 10 });
    for (const a of [0.6, 2.4, 4.3]) {
      const bx = x + Math.cos(a) * 3;
      const bz = z + Math.sin(a) * 3;
      k.add(CYL8, '#6b4a33', { x: bx, y: this.ground(p, bx, bz) + 0.3, z: bz, ry: -a, rz: Math.PI / 2, sx: 0.6, sy: 2.4, sz: 0.6 });
    }
  }

  // ------------------------------------------------------------ more buildings

  /** a cyclists' café: a cottage with a striped awning, tables and parasols on a terrace, and bikes in the rack */
  private cafe(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const L = this.look;
    this.house(k, g, p, 0, -4, { w: 10, d: 6, h: 3.6, wall: pick(rand, L.walls), roof: pick(rand, L.roofs), chimney: true, smoke: true });
    const by = this.base(p, 0, -4, 11, 7);
    const [ca, cb] = this.variant('cafe', [
      ['#c0392b', '#f4efe6'],
      ['#2e7d4f', '#f4efe6'],
      ['#2c6fa8', '#f4efe6'],
      ['#e0a32e', '#6b3a2a'],
    ]);
    // the awning over the front, sloping down towards the road
    for (let i = 0; i < 6; i++) k.add(BOX, i % 2 ? cb : ca, { x: -4.25 + i * 1.7, y: by + 3.4, z: -1, rx: 0.32, sx: 1.7, sy: 0.08, sz: 2.4 });
    // tables, chairs and parasols out front
    for (const x of [-3.8, 0, 3.8]) {
      const top = this.ground(p, x, 3.6) - 0.05;
      k.add(BOX, '#2b2e36', { x, y: top, z: 3.6, sx: 0.08, sy: 2.2, sz: 0.08 });
      k.add(CYL8, '#e9e4da', { x, y: top + 0.72, z: 3.6, sx: 1, sy: 0.05, sz: 1 });
      k.add(CONE8, ca, { x, y: top + 1.85, z: 3.6, sx: 2.8, sy: 0.7, sz: 2.8 });
      for (const s of [-1, 1]) k.add(BOX, '#6b4a33', { x: x + s * 0.85, y: top, z: 3.6, sx: 0.45, sy: 0.45, sz: 0.45 });
    }
    // bikes in a rack beside it, pointing at the road
    const ry = this.ground(p, 7.9, 3.4);
    k.add(BOX, '#9aa3ab', { x: 7.9, y: ry + 0.65, z: 3.4, sx: 3.6, sy: 0.06, sz: 0.06 });
    for (const s of [-1, 1]) k.add(BOX, '#9aa3ab', { x: 7.9 + s * 1.8, y: ry - 0.2, z: 3.4, sx: 0.06, sy: 0.9, sz: 0.06 });
    for (let i = 0; i < 4; i++) {
      const x = 6.5 + i * 0.95;
      this.bike(k, x, this.ground(p, x, 3.4), 3.4, Math.PI / 2, pick(rand, BRIGHT));
    }
  }

  /** a bike standing on its wheels, its length along local x before turning by ry */
  private bike(k: Kit, x: number, y: number, z: number, ry: number, color: Col) {
    k.push(x, y, z, ry);
    const v = (a: number, b: number) => new THREE.Vector3(a, b, 0);
    for (const wx of [-0.52, 0.52]) k.add(WHEEL, '#2b2e36', { x: wx, y: 0.34 });
    const [R, F, B, S, H] = [v(-0.52, 0.34), v(0.52, 0.34), v(-0.05, 0.3), v(-0.2, 0.86), v(0.38, 0.86)];
    for (const [a, b] of [
      [R, S],
      [R, B],
      [B, S],
      [B, H],
      [S, H],
      [H, F],
    ])
      k.tube(BOX, color, a, b, 0.05);
    k.add(BOX, '#2b2e36', { x: -0.22, y: 0.88, sx: 0.26, sy: 0.06, sz: 0.11 });
    k.add(BOX, '#2b2e36', { x: 0.36, y: 0.95, sx: 0.06, sy: 0.05, sz: 0.46 });
    k.pop();
  }

  /** a little chapel with a bell-cote, a churchyard and a yew */
  private chapel(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const ember = this.o.route.id === 'emberwood';
    const wall = ember ? '#8f877a' : '#ece6d8';
    const roof = ember ? '#3f3a3a' : '#4c5260';
    const stone = this.look.stone;
    // the nave runs back from the road, its gable end and door facing it
    this.house(k, g, p, 0, -2, { w: 9, d: 5, h: 4, ry: Math.PI / 2, wall, roof, roofH: 3.2, door: false });
    const y = this.base(p, 0, -2, 10, 6, Math.PI / 2);
    k.add(BOX, '#3b2a22', { y: y + 0.4, z: 2.52, sx: 1.3, sy: 2.3, sz: 0.12 });
    g.add(CYL12, this.window, { y: y + 3.4, z: 2.52, rx: Math.PI / 2, sx: 1.1, sy: 0.08, sz: 1.1 });
    // the bell-cote on the gable's peak
    const apex = y + 0.4 + 4 + 3.2;
    for (const s of [-1, 1]) k.add(BOX, wall, { x: s * 0.5, y: apex - 0.5, z: 2.2, sx: 0.32, sy: 2.1, sz: 0.55 });
    k.add(BOX, wall, { y: apex + 1.5, z: 2.2, sx: 1.4, sy: 0.32, sz: 0.65 });
    k.add(CONE4, roof, { y: apex + 1.8, z: 2.2, sx: 1.6, sy: 0.9, sz: 1 });
    k.add(CONE8, '#c9a13a', { y: apex + 0.55, z: 2.2, sx: 0.6, sy: 0.65, sz: 0.6 });
    k.add(BOX, '#c9a13a', { y: apex + 2.6, z: 2.2, sx: 0.1, sy: 0.9, sz: 0.1 });
    k.add(BOX, '#c9a13a', { y: apex + 3.1, z: 2.2, sx: 0.5, sy: 0.1, sz: 0.1 });
    // gravestones beside it, some leaning
    for (let i = 0; i < 9; i++) {
      const x = 4.6 + (i % 3) * 1.6 + (rand() - 0.5) * 0.4;
      const z = -6 + Math.floor(i / 3) * 2.6;
      const gy = this.ground(p, x, z) - 0.3;
      const col = pick(rand, ['#9a958c', '#8c877f', '#a7a196']);
      const t = { ry: (rand() - 0.5) * 0.3, rz: (rand() - 0.5) * 0.2 };
      if (rand() < 0.3) {
        k.add(BOX, col, { x, y: gy, z, ...t, sx: 0.18, sy: 1.5, sz: 0.18 });
        k.add(BOX, col, { x, y: gy + 1.05, z, ...t, sx: 0.7, sy: 0.16, sz: 0.16 });
      } else k.add(BOX, col, { x, y: gy, z, ...t, sx: 0.75, sy: 1.15 + rand() * 0.3, sz: 0.2 });
    }
    // a yew, and a low wall with a gate along the front
    const yy = this.ground(p, -4.5, -5.5);
    k.add(CYL8, '#4a3324', { x: -4.5, y: yy - 0.3, z: -5.5, sx: 0.5, sy: 1.6, sz: 0.5 });
    k.add(CONE8, '#2f4a33', { x: -4.5, y: yy + 0.8, z: -5.5, sx: 3.4, sy: 5.6, sz: 3.4 });
    this.wall(k, p, [-6, 4.6], [-1, 4.6], 0.9, 0.6, stone);
    this.wall(k, p, [1, 4.6], [8.6, 4.6], 0.9, 0.6, stone);
    this.wall(k, p, [8.6, 4.6], [8.6, -7.6], 0.9, 0.6, stone);
  }

  /** a ruined abbey: an arcade of tall pointed windows, half fallen on the road side, and a west front still standing */
  private abbey(k: Kit, p: Placed, rand: () => number) {
    const stone = '#a39a8a';
    const dark = '#8e8577';
    const half = 4.5;
    for (const side of [-1, 1]) {
      const z = side * half;
      const piers: { x: number; y: number; h: number }[] = [];
      for (let i = 0; i <= 6; i++) {
        const x = -12 + i * 4;
        const h = i === 0 ? 10 : side < 0 ? (i < 5 ? 9.4 + rand() : 3.5 + rand() * 3) : 2.5 + rand() * 7.5;
        const y = this.base(p, x, z, 1.6, 1.6);
        k.add(BOX, stone, { x, y: y - 3, z, sx: 1.5, sy: h + 3, sz: 1.3 });
        piers.push({ x, y, h });
      }
      for (let i = 0; i < 6; i++) {
        const a = piers[i];
        const b = piers[i + 1];
        const m = a.x + 2;
        this.wall(k, p, [a.x + 0.75, z], [b.x - 0.75, z], 1.4, 1, dark);
        const y = Math.min(a.y, b.y);
        const reach = Math.min(a.y + a.h, b.y + b.h) - y;
        if (reach < 8.2) continue;
        // a pointed arch, and wall above it
        k.tube(BOX, stone, new THREE.Vector3(a.x + 0.6, y + 6, z), new THREE.Vector3(m, y + 7.9, z), 0.6);
        k.tube(BOX, stone, new THREE.Vector3(b.x - 0.6, y + 6, z), new THREE.Vector3(m, y + 7.9, z), 0.6);
        k.add(BOX, stone, { x: m, y: y + 7.6, z, sx: 2.6, sy: reach - 7.6, sz: 1 });
      }
    }
    // the west front: a tall window under a gable
    const wy = this.base(p, -12, 0, 1.6, 9);
    for (const s of [-1, 1]) k.add(BOX, stone, { x: -12, y: wy - 3, z: s * 2.6, sx: 1.2, sy: 13, sz: 2.6 });
    k.add(BOX, stone, { x: -12, y: wy + 7.6, z: 0, sx: 1.2, sy: 2.4, sz: 2.8 });
    k.tube(BOX, stone, new THREE.Vector3(-12, wy + 5.8, -1.3), new THREE.Vector3(-12, wy + 7.7, 0), 0.6);
    k.tube(BOX, stone, new THREE.Vector3(-12, wy + 5.8, 1.3), new THREE.Vector3(-12, wy + 7.7, 0), 0.6);
    k.add(PRISM, stone, { x: -12, y: wy + 10, sx: 1.2, sy: 4, sz: 10.2 });
    // the east end has fallen to a stub, its stones scattered
    this.wall(k, p, [12, -half], [12, half], 2.2, 1.2, dark);
    for (let i = 0; i < 16; i++) {
      const x = -10 + rand() * 22;
      const z = 2 + rand() * 5;
      const s = 0.6 + rand() * 1.2;
      k.add(ROCK, rand() < 0.5 ? stone : dark, { x, y: this.ground(p, x, z), z, rx: rand() * 3, ry: rand() * 3, sx: s, sy: s * 0.7, sz: s });
    }
  }

  /** a small observatory on a rise: a white drum, a dome that slowly turns, a telescope out of its slit */
  private observatory(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const y = this.base(p, 0, 0, 8, 8);
    const white = '#eceae4';
    k.add(CYL12, white, { y: y - 3, sx: 8, sy: 8, sz: 8 });
    k.add(CYL12, '#9aa3ab', { y: y + 4.9, sx: 8.4, sy: 0.3, sz: 8.4 });
    k.add(BOX, '#3b2a22', { y: y + 0.1, z: 3.85, sx: 1.3, sy: 2.3, sz: 0.3 });
    for (const a of [-0.75, 0.75]) g.add(BOX, this.window, { x: Math.sin(a) * 3.96, y: y + 2.6, z: Math.cos(a) * 3.96, ry: a, sx: 0.7, sy: 0.9, sz: 0.1 });
    this.house(k, g, p, 6.5, -2.5, { w: 5, d: 4, h: 3, ry: -0.4, wall: white, roof: '#5b5f6e', roofH: 2 });
    const dome = new Kit();
    dome.add(DOME, '#d6dbe0', { sx: 8.4, sy: 8.4, sz: 8.4 });
    // the shutter, over the top and down one side
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * (Math.PI / 2) * 0.92;
      dome.add(BOX, '#2b2e36', { y: Math.cos(a) * 4.12, z: Math.sin(a) * 4.12, rx: a, sx: 1.2, sy: 0.12, sz: 1.15 });
    }
    dome.add(CYL8, '#3a3d44', { y: 1, rx: 0.7, sx: 0.9, sy: 4.4, sz: 0.9 });
    const m = dome.build(this.solid)!;
    m.castShadow = !this.o.low;
    m.position.set(0, y + 5, 0);
    m.rotation.y = rand() * 6;
    grp.add(m);
    this.spinners.push({ obj: m, speed: 0.04, y: true });
  }

  /** tents round a campfire, a camper van and a picnic table */
  private campsite(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    this.campfire(k, p, 0, 0, rand, grp);
    const spots: [number, number][] = [
      [-11, -3],
      [-6, -10],
      [3, -12],
      [11, -6],
      [13, 3],
    ];
    spots.forEach(([x, z], i) => {
      const y = this.base(p, x, z, 3.4, 3.4) - 0.05;
      // each tent's door (local +x) faces the fire
      k.push(x, y, z, Math.atan2(z, -x));
      const col = BRIGHT[(i * 3 + Math.floor(rand() * 2)) % BRIGHT.length];
      if (i % 2) {
        k.add(DOME, col, { sx: 3.2, sy: 2.6, sz: 3.2 });
        k.add(BOX, '#2b2e36', { x: 1.45, y: 0.05, sx: 0.12, sy: 0.9, sz: 0.8 });
      } else {
        k.add(PRISM, col, { sx: 3.4, sy: 1.7, sz: 2.6 });
        k.add(PRISM, '#2b2e36', { x: 1.68, y: 0.02, sx: 0.04, sy: 1.1, sz: 1.2 });
      }
      k.pop();
    });
    // a camper van, two-tone
    const vy = this.base(p, -9, 9, 5, 2.4, 0.4);
    const paint = pick(rand, ['#e67e22', '#3aa0a0', '#c0392b', '#7fb3d5']);
    k.push(-9, vy, 9, 0.4);
    g.push(-9, vy, 9, 0.4);
    k.add(BOX, paint, { y: 0.35, sx: 4.6, sy: 1.05, sz: 2 });
    k.add(BOX, '#f4f1ea', { y: 1.4, sx: 4.6, sy: 1.05, sz: 2 });
    k.add(BOX, '#f4f1ea', { x: -0.4, y: 2.45, sx: 3.2, sy: 0.25, sz: 1.8 });
    g.add(BOX, this.window, { x: 2.31, y: 1.5, sx: 0.04, sy: 0.75, sz: 1.7 });
    for (const s of [-1, 1]) g.add(BOX, this.window, { x: -0.6, y: 1.55, z: s * 1.01, sx: 2.6, sy: 0.6, sz: 0.04 });
    for (const wx of [-1.5, 1.5]) for (const s of [-1, 1]) k.add(CYL12, '#2b2e36', { x: wx, y: 0.38, z: s > 0 ? 0.95 : -1.2, rx: Math.PI / 2, sx: 0.76, sy: 0.25, sz: 0.76 });
    k.pop();
    g.pop();
    // a picnic table
    const py = this.ground(p, 6, 7);
    k.push(6, py, 7, 0.2);
    k.add(BOX, '#8a6a4d', { y: 0.72, sx: 2.4, sy: 0.08, sz: 0.9 });
    for (const s of [-1, 1]) {
      k.add(BOX, '#8a6a4d', { y: 0.42, z: s * 0.75, sx: 2.4, sy: 0.06, sz: 0.35 });
      k.add(BOX, '#6b4a33', { x: s * 0.9, y: -0.3, sx: 0.12, sy: 1.05, sz: 1.7 });
    }
    k.pop();
  }

  /** an open-sided sawmill: the saw under a roof, stacked logs, planks drying and a smoking sawdust burner */
  private sawmill(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const wood = this.look.wood;
    const bark = '#5e4330';
    const y = this.base(p, 0, -2, 15, 9);
    k.add(BOX, '#8f8a80', { y: y - 2, z: -2, sx: 15, sy: 2.25, sz: 9 });
    for (const x of [-7, -2.33, 2.33, 7]) for (const z of [-6, 2]) k.add(BOX, wood, { x, y, z, sx: 0.4, sy: 5, sz: 0.4 });
    k.add(PRISM, '#5b5f6e', { y: y + 5, z: -2, sx: 15.6, sy: 2.4, sz: 9.6 });
    k.add(BOX, '#7a5236', { y, z: -6.1, sx: 14.4, sy: 5, sz: 0.25 });
    g.add(BOX, this.window, { x: -4, y: y + 3.6, z: -5.95, sx: 1.4, sy: 0.6, sz: 0.06 });
    // the saw bench, a log on it and the blade standing up through it
    k.add(BOX, '#5a3d2a', { y: y + 0.25, z: -2, sx: 8, sy: 0.8, sz: 1.2 });
    k.add(CYL8, bark, { x: 4, y: y + 1.4, z: -2, rz: Math.PI / 2, sx: 0.7, sy: 5, sz: 0.7 });
    k.add(CYL12, '#c4ccd2', { x: -2, y: y + 1.3, z: -2.03, rx: Math.PI / 2, sx: 1.8, sy: 0.06, sz: 1.8 });
    // logs stacked in pyramids
    for (const cx of [-10, 0]) {
      const gy = this.base(p, cx, 6.5, 6, 3.2);
      for (let r = 0; r < 4; r++)
        for (let j = 0; j < 4 - r; j++)
          k.add(CYL8, rand() < 0.5 ? bark : '#6b4a33', { x: cx + 3, y: gy + 0.4 + r * 0.68, z: 6.5 + (j - (3 - r) / 2) * 0.8, rz: Math.PI / 2, sx: 0.8, sy: 6, sz: 0.8 });
    }
    // planks drying in stacks, with spacers between the layers
    const py = this.base(p, 11, 4, 4, 2);
    for (let l = 0; l < 5; l++) {
      k.add(BOX, l % 2 ? '#c9a777' : '#d9b98a', { x: 11, y: py + l * 0.34, z: 4, sx: 4, sy: 0.26, sz: 1.8 });
      for (const s of [-1.6, 0, 1.6]) k.add(BOX, '#7a5c43', { x: 11 + s, y: py + l * 0.34 + 0.26, z: 4, sx: 0.12, sy: 0.08, sz: 1.9 });
    }
    // the burner, a rusty cone that smokes
    const by = this.ground(p, -12, -6) - 0.5;
    k.add(cyl(10, 0.25), '#8a5a3a', { x: -12, y: by, z: -6, sx: 3.2, sy: 7.5, sz: 3.2 });
    k.add(CYL8, '#5a5550', { x: -12, y: by + 7.5, z: -6, sx: 0.9, sy: 1, sz: 0.9 });
    this.emitters.push(k.point(-12, by + 8.5, -6));
  }

  // ------------------------------------------------------------ fields and roadside

  private sheepAt: { p: THREE.Vector3; ry: number; s: number }[] = [];

  private sheepField(k: Kit, p: Placed, rand: () => number) {
    const n = 16 + Math.floor(rand() * 10);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * (p.r - 8);
      const x = Math.cos(a) * rr;
      // towards the road side of the field, where riders see them
      const z = Math.sin(a) * rr * 0.8 + 3;
      const c = Math.cos(p.rot);
      const s = Math.sin(p.rot);
      const wx = p.x + x * c + z * s;
      const wz = p.z - x * s + z * c;
      this.sheepAt.push({ p: new THREE.Vector3(wx, this.o.terrain.heightAt(wx, wz), wz), ry: rand() * Math.PI * 2, s: 1.3 + rand() * 0.4 });
    }
    // a dry-stone wall along the front of the field
    for (let x = -p.r; x < p.r; x += 4) {
      const y = Math.min(this.ground(p, x, p.r - 4), this.ground(p, x + 4, p.r - 4));
      k.add(BOX, rand() < 0.5 ? '#a29a8a' : '#968e7f', { x: x + 2, y: y - 0.5, z: p.r - 4, sx: 4.05, sy: 1.5, sz: 0.8 });
    }
  }

  /**
   * A four-legged animal standing at (x, z), facing ry: a box body on four legs, and a neck reaching up to its head, or
   * down to the grass.
   */
  private beast(k: Kit, p: Placed, x: number, z: number, ry: number, b: Beast, rand: () => number) {
    const s = b.s;
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x * s, y * s, z * s);
    const add = (geo: THREE.BufferGeometry, col: Col, t: Xf) =>
      k.add(geo, col, { ...t, x: (t.x ?? 0) * s, y: (t.y ?? 0) * s, z: (t.z ?? 0) * s, sx: (t.sx ?? 1) * s, sy: (t.sy ?? 1) * s, sz: (t.sz ?? 1) * s });
    k.push(x, this.ground(p, x, z) - 0.08, z, ry);
    const L = b.len / 2;
    add(BOX, b.coat, { y: b.leg - 0.05, sx: b.w, sy: b.h, sz: b.len });
    if (b.patches)
      for (let i = 0; i < 3; i++) {
        const ph = b.h * (0.3 + rand() * 0.35);
        const pl = b.len * (0.2 + rand() * 0.15);
        add(BOX, b.patches, { y: b.leg - 0.06 + rand() * (b.h - ph), z: (rand() - 0.5) * (b.len - pl), sx: b.w + 0.04, sy: ph, sz: pl });
      }
    const lw = b.w * 0.22;
    for (const [a, c] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      add(BOX, b.legs ?? b.coat, { x: a * (b.w / 2 - lw / 2), z: c * (L - 0.16), sx: lw, sy: b.leg + 0.05, sz: lw });
    const head = b.graze ? v(0, 0.28 + b.head[1] / 2, L + b.neck * 0.55) : v(0, b.leg + b.h + b.neck * 0.7, L + b.neck * 0.45);
    k.tube(BOX, b.coat, v(0, b.leg + b.h * 0.7, L - 0.12), head, b.w * 0.45 * s);
    const hy = head.y / s;
    const hz = head.z / s;
    add(BOX, b.face ?? b.coat, { y: hy - b.head[1] / 2, z: hz + b.head[2] * 0.2, rx: b.graze ? 0.7 : 0.15, sx: b.head[0], sy: b.head[1], sz: b.head[2] });
    for (const e of [-1, 1]) add(BOX, b.face ?? b.coat, { x: e * b.head[0] * 0.6, y: hy + b.head[1] * 0.3, z: hz - 0.05, sx: b.head[0] * 0.5, sy: 0.07, sz: 0.1 });
    k.tube(BOX, b.tail ?? b.coat, v(0, b.leg + b.h - 0.1, -L), v(0, b.leg + b.h * 0.25, -L - 0.12), 0.09 * s);
    if (b.antlers)
      for (const e of [-1, 1]) {
        const root = v(e * 0.08, hy + b.head[1] / 2, hz - 0.05);
        const tip = v(e * 0.42, hy + b.head[1] / 2 + 0.6, hz - 0.15);
        k.tube(BOX, '#d9c9a8', root, tip, 0.05 * s);
        const mid = root.clone().lerp(tip, 0.5);
        k.tube(BOX, '#d9c9a8', mid, mid.clone().add(v(0, 0.25, 0.18)), 0.04 * s);
      }
    k.pop();
  }

  /** a fenced field of cattle, one breed to a field, with a water trough */
  private cows(k: Kit, p: Placed, rand: () => number) {
    const H = 19;
    this.fence(k, p, -H, H, H, H);
    this.fence(k, p, H, H, H, -H);
    this.fence(k, p, H, -H, -H, -H);
    this.fence(k, p, -H, -H, -H, H);
    const ty = this.ground(p, -12, -10);
    k.add(BOX, '#8a8f94', { x: -12, y: ty - 0.3, z: -10, sx: 3.2, sy: 1, sz: 1.1 });
    k.add(BOX, '#4f8fc4', { x: -12, y: ty + 0.62, z: -10, sx: 2.9, sy: 0.06, sz: 0.85 });
    const breed = this.variant<Partial<Beast>>('cows', [
      { coat: '#f1eee8', patches: '#26221f' },
      { coat: '#8a5a33', face: '#6b4429' },
      { coat: '#b8642f', face: '#a4572a' },
      { coat: '#2a2526' },
    ]);
    for (const [x, z] of scatter(rand, 10 + Math.floor(rand() * 4), H - 3, H - 3, 4.5)) {
      if (Math.hypot(x + 12, z + 10) < 3.5) continue;
      this.beast(k, p, x, z, rand() * Math.PI * 2, { s: 1.3, len: 1.9, w: 0.85, h: 0.85, leg: 0.7, neck: 0.35, head: [0.45, 0.48, 0.62], coat: '#000', graze: rand() < 0.6, ...breed }, rand);
    }
  }

  /** a paddock of horses behind white rails, with a stable and a couple of jumps */
  private horses(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const H = 15;
    const white = '#f2efe8';
    this.fence(k, p, -H, H, H, H, white, white);
    this.fence(k, p, H, H, H, -H, white, white);
    this.fence(k, p, H, -H, -H, -H, white, white);
    this.fence(k, p, -H, -H, -H, H, white, white);
    this.house(k, g, p, -7, -10, { w: 10, d: 5, h: 3.2, wall: '#7a5236', roof: '#4b3b33', roofH: 2.2, door: false });
    for (const [jx, jz, jr] of [
      [6, -4, 0.3],
      [-3, 6, 1.4],
    ]) {
      k.push(jx, this.ground(p, jx, jz), jz, jr);
      for (const s of [-1, 1]) k.add(BOX, white, { x: s * 1.7, y: -0.3, sx: 0.22, sy: 1.8, sz: 0.22 });
      for (const h of [0.6, 1.15]) for (let i = 0; i < 4; i++) k.add(BOX, i % 2 ? '#ffffff' : '#c0392b', { x: -1.2 + i * 0.8, y: h, sx: 0.8, sy: 0.1, sz: 0.1 });
      k.pop();
    }
    const coats: [string, string][] = [
      ['#6b3f22', '#2a2220'],
      ['#8f5530', '#6b3f22'],
      ['#cfcac2', '#e8e4dc'],
      ['#2a2526', '#1d1a1a'],
      ['#a0703f', '#f0e6d2'],
    ];
    for (const [x, z] of scatter(rand, 5 + Math.floor(rand() * 2), H - 3, H - 3, 5)) {
      if (z < -6 || Math.hypot(x - 6, z + 4) < 3 || Math.hypot(x + 3, z - 6) < 3) continue;
      const [coat, dark] = pick(rand, coats);
      this.beast(k, p, x, z, rand() * Math.PI * 2, { s: 1.3, len: 1.7, w: 0.6, h: 0.7, leg: 1, neck: 0.8, head: [0.3, 0.36, 0.72], coat, tail: dark, legs: coat === '#6b3f22' ? dark : coat, graze: rand() < 0.4 }, rand);
    }
  }

  /** deer in a clearing, a stag among them, with a fallen log and a few boulders */
  private deer(k: Kit, p: Placed, rand: () => number) {
    k.add(CYL8, '#5a3d2a', { x: -6, y: this.ground(p, -6, -6) + 0.4, z: -6, ry: 0.5, rz: Math.PI / 2, sx: 0.9, sy: 7, sz: 0.9 });
    for (let i = 0; i < 4; i++) {
      const x = (rand() - 0.5) * 30;
      const z = (rand() - 0.5) * 24;
      const s = 1 + rand() * 1.5;
      k.add(ROCK, '#7d776e', { x, y: this.ground(p, x, z) - 0.2, z, ry: rand() * 3, sx: s, sy: s * 0.7, sz: s });
    }
    scatter(rand, 7 + Math.floor(rand() * 4), 15, 13, 3.5).forEach(([x, z], i) =>
      this.beast(
        k,
        p,
        x,
        z,
        rand() * Math.PI * 2,
        { s: 1.3, len: 1.15, w: 0.42, h: 0.5, leg: 0.85, neck: 0.55, head: [0.24, 0.26, 0.46], coat: '#9a6a40', legs: '#8a5c36', face: '#8a5c36', tail: '#f2ece0', antlers: i === 0 || rand() < 0.15, graze: i > 0 && rand() < 0.5 },
        rand,
      ),
    );
  }

  /** rows of fruit trees (or one in blossom), and crates of the crop at the front */
  private orchard(k: Kit, p: Placed, rand: () => number) {
    const [crowns, fruit] = this.variant<[string[], string | null]>('orchard', [
      [['#3f6e2f', '#4a7a3a'], '#d63a2f'],
      [['#f4c6d6', '#f7d9e3', '#eab3c8'], null],
      [['#4a7a3a', '#557f3a'], '#e8a33a'],
      [['#4f7d3a', '#3f6e2f'], '#e9d24a'],
    ]);
    for (let ix = 0; ix < 6; ix++)
      for (let iz = 0; iz < 5; iz++) {
        const x = -16 + ix * 6.4 + (rand() - 0.5) * 0.6;
        const z = -15 + iz * 6.6 + (rand() - 0.5) * 0.6;
        const y = this.ground(p, x, z);
        const s = 0.85 + rand() * 0.3;
        k.add(CYL8, '#6b4a33', { x, y: y - 0.3, z, sx: 0.4 * s, sy: 2.2 * s, sz: 0.4 * s });
        const cy = y + 2.9 * s;
        k.add(BLOB, pick(rand, crowns), { x, y: cy, z, ry: rand() * 3, sx: 3.8 * s, sy: 3 * s, sz: 3.8 * s });
        if (fruit)
          for (let j = 0; j < 6; j++) {
            const a = rand() * Math.PI * 2;
            k.add(ROCK, fruit, { x: x + Math.cos(a) * 1.75 * s, y: cy + (rand() - 0.35) * s, z: z + Math.sin(a) * 1.75 * s, sx: 0.38, sy: 0.38, sz: 0.38 });
          }
      }
    for (let i = 0; i < 4; i++) {
      const x = 7 + (i % 3) * 1.15;
      const y = this.ground(p, 7, 15.5) + (i === 3 ? 0.62 : 0) - 0.05;
      k.add(BOX, '#b08a5a', { x, y, z: 15.5, sx: 1, sy: 0.6, sz: 0.7 });
      k.add(BOX, fruit ?? '#e9e2d2', { x, y: y + 0.5, z: 15.5, sx: 0.85, sy: 0.12, sz: 0.55 });
    }
  }

  /** a field of flowers in rows running away from the road: tulips in stripes, lavender with beehives, or sunflowers */
  private flowers(k: Kit, p: Placed, rand: () => number) {
    const kind = this.variant('flowers', ['tulips', 'lavender', 'sunflowers'] as const);
    if (kind === 'tulips') {
      const cols = ['#e74c3c', '#f1c40f', '#ff6f91', '#ffffff', '#e67e22', '#9b59b6'];
      const o = Math.floor(rand() * cols.length);
      for (let i = 0, x = -14.4; x <= 14.4; x += 2.4, i++)
        for (let z = -18; z < 14; z += 4) {
          const y = Math.min(this.ground(p, x, z), this.ground(p, x, z + 4));
          k.add(BOX, '#4f7d3a', { x, y: y - 0.4, z: z + 2, sx: 1.7, sy: 0.75, sz: 4.02 });
          k.add(BOX, cols[(i + o) % cols.length], { x, y: y + 0.35, z: z + 2, sx: 1.6, sy: 0.3, sz: 4 });
        }
    } else if (kind === 'lavender') {
      for (let x = -14; x <= 14; x += 2.8)
        for (let z = -18; z <= 14; z += 1.6)
          k.add(ROCK, rand() < 0.5 ? '#8a6cc0' : '#7a5cb0', { x: x + (rand() - 0.5) * 0.2, y: this.ground(p, x, z) + 0.15, z, ry: rand() * 3, sx: 1.4, sy: 1.1, sz: 1.7 });
      for (let i = 0; i < 5; i++) {
        const z = -6 + i * 3;
        const y = this.ground(p, 19, z) - 0.1;
        const c = pick(rand, ['#f2efe8', '#f3d77a', '#9fc3d9', '#f2b8a0']);
        k.add(BOX, c, { x: 19, y, z, sx: 1, sy: 0.46, sz: 1 });
        k.add(BOX, c, { x: 19, y: y + 0.48, z, sx: 1, sy: 0.42, sz: 1 });
        k.add(BOX, '#7a7f86', { x: 19, y: y + 0.92, z, sx: 1.15, sy: 0.12, sz: 1.15 });
      }
    } else {
      for (let x = -14; x <= 14; x += 2.6)
        for (let z = -16; z <= 12; z += 2.6) {
          const y = this.ground(p, x, z);
          const h = 2.2 + rand() * 0.6;
          k.add(BOX, '#4f7d3a', { x, y: y - 0.2, z, sx: 0.14, sy: h + 0.2, sz: 0.14 });
          k.add(CYL12, '#f2c230', { x, y: y + h, z: z + 0.06, rx: Math.PI / 2, sx: 1.1, sy: 0.1, sz: 1.1 });
          k.add(CYL8, '#5a3d1e', { x, y: y + h, z: z + 0.1, rx: Math.PI / 2, sx: 0.5, sy: 0.1, sz: 0.5 });
        }
      // a scarecrow at the front
      const y = this.ground(p, 0, 15.5);
      k.add(BOX, '#6b4a33', { y: y - 0.3, z: 15.5, sx: 0.15, sy: 3, sz: 0.15 });
      k.add(BOX, '#6b4a33', { y: y + 1.9, z: 15.5, sx: 2.2, sy: 0.12, sz: 0.12 });
      k.add(BOX, '#3a6ea5', { y: y + 1.1, z: 15.5, sx: 0.8, sy: 1.0, sz: 0.4 });
      k.add(BLOB, '#d9b45a', { y: y + 2.55, z: 15.5, sx: 0.55, sy: 0.6, sz: 0.55 });
      k.add(CONE8, '#4a3a2a', { y: y + 2.75, z: 15.5, sx: 1, sy: 0.55, sz: 1 });
    }
  }

  /** rows of vines on posts running away from the road, a stone press house and barrels */
  private vineyard(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const leaves = ['#4f7d3a', '#5f8a3a', '#6b8f35', '#b5892e'];
    for (let x = -15; x <= 15; x += 3.75) {
      for (let z = -16; z < 14; z += 4) {
        const y0 = this.ground(p, x, z);
        const y = Math.min(y0, this.ground(p, x, z + 4));
        k.add(BOX, '#7a5c43', { x, y: y0 - 0.4, z, sx: 0.12, sy: 2.2, sz: 0.12 });
        k.add(BOX, pick(rand, leaves), { x, y: y + 0.45, z: z + 2, sx: 0.8, sy: 1.05, sz: 3.7 });
        for (const s of [-1, 1]) if (rand() < 0.7) k.add(ROCK, '#4b2650', { x: x + s * 0.42, y: y + 0.8, z: z + 0.8 + rand() * 2.4, sx: 0.32, sy: 0.45, sz: 0.32 });
      }
      k.add(BOX, '#7a5c43', { x, y: this.ground(p, x, 14) - 0.4, z: 14, sx: 0.12, sy: 2.2, sz: 0.12 });
    }
    this.house(k, g, p, -2, -23, { w: 8, d: 5, h: 3.4, wall: pick(rand, this.look.walls), roof: pick(rand, this.look.roofs) });
    for (let i = 0; i < 3; i++) {
      const x = 4 + i * 1.3;
      k.add(CYL12, '#7a4a2a', { x, y: this.ground(p, x, -21) - 0.1, z: -21, sx: 1.1, sy: 1.35, sz: 1.1 });
    }
  }

  private buildSheep() {
    const n = this.sheepAt.length;
    if (!n) return;
    const body = new THREE.InstancedMesh(BLOB, new THREE.MeshLambertMaterial({ color: '#f1ede4', flatShading: true }), n);
    const head = new THREE.InstancedMesh(BOX, new THREE.MeshLambertMaterial({ color: '#2a2526', flatShading: true }), n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    this.sheepAt.forEach((sh, i) => {
      q.setFromAxisAngle(Y, sh.ry);
      m.compose(sh.p.clone().setY(sh.p.y + 0.7 * sh.s), q, new THREE.Vector3(1.0, 0.75, 1.45).multiplyScalar(sh.s));
      body.setMatrixAt(i, m);
      const fwd = new THREE.Vector3(Math.sin(sh.ry), 0, Math.cos(sh.ry)).multiplyScalar(0.8 * sh.s);
      // heads down, grazing
      m.compose(sh.p.clone().add(fwd).setY(sh.p.y + 0.35 * sh.s), q, new THREE.Vector3(0.38, 0.42, 0.5).multiplyScalar(sh.s));
      head.setMatrixAt(i, m);
    });
    body.castShadow = !this.o.low;
    this.group.add(body, head);
  }

  /** stretches of road lined with tall poplars */
  private buildAvenues() {
    const spans = SCENERY[this.o.route.id].avenues;
    const pts: { x: number; y: number; z: number; h: number }[] = [];
    const rand = rng(77);
    for (const [a, b] of spans)
      for (let d = a; d <= b; d += 12)
        for (const l of [-9, 9]) {
          const v = this.verge(d + (l > 0 ? 6 : 0), l);
          if (!this.o.terrain.clearOfRoad(v.x, v.z, 3.5 + 2.5)) continue;
          pts.push({ x: v.x, y: v.y, z: v.z, h: 11 + rand() * 4 });
        }
    if (!pts.length) return;
    const crown = new THREE.InstancedMesh(BLOB, new THREE.MeshLambertMaterial({ flatShading: true }), pts.length);
    const trunk = new THREE.InstancedMesh(CYL8, new THREE.MeshLambertMaterial({ color: '#5a4030' }), pts.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const greens = ['#3d6b35', '#4a7a3a', '#365e30', '#b9a03a'].map((c) => new THREE.Color(c));
    pts.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, t.y + 1.2 + t.h * 0.5, t.z), q, new THREE.Vector3(2.6, t.h, 2.6));
      crown.setMatrixAt(i, m);
      crown.setColorAt(i, greens[Math.floor(rand() ** 2 * greens.length)]);
      m.compose(new THREE.Vector3(t.x, t.y - 0.3, t.z), q, new THREE.Vector3(0.4, 3, 0.4));
      trunk.setMatrixAt(i, m);
    });
    crown.castShadow = !this.o.low;
    this.group.add(crown, trunk);
  }

  /** lanterns up the climbs; crowds and bunting at the start line and summits */
  private buildRoadside() {
    const r = this.o.route;
    const k = new Kit();
    const g = new Kit();
    if (SCENERY[r.id].lanterns)
      for (const c of segmentsOf(r, 'climb')) {
        let i = 0;
        for (let d = c.startM + 40; d < c.endM - 20; d += 55, i++) {
          const l = i % 2 ? 5.2 : -5.2;
          const v = this.verge(d, l);
          k.push(v.x, v.y, v.z, v.ry);
          k.add(BOX, '#2b2e36', { y: -0.3, sx: 0.14, sy: 3.1, sz: 0.14 });
          // local +x points across the road from the right-hand side (see verge), so the arm reaches over the verge
          k.add(BOX, '#2b2e36', { x: Math.sign(l) * 0.35, y: 2.65, sx: 0.8, sy: 0.08, sz: 0.08 });
          k.add(CONE4, '#2b2e36', { x: Math.sign(l) * 0.7, y: 2.62, sx: 0.5, sy: 0.25, sz: 0.5 });
          k.pop();
          g.push(v.x, v.y, v.z, v.ry);
          g.add(BOX, o_lamp(this.o.dusk), { x: Math.sign(l) * 0.7, y: 2.1, sx: 0.32, sy: 0.5, sz: 0.32 });
          g.pop();
        }
      }

    const rand = rng(31);
    const people: NonNullable<Landmarks['crowd']>['people'] = [];
    let flagCount = 0;
    const zones = crowdZones(r);
    zones.forEach(([a, b], zi) => {
      // bunting across the road, clear of the arches
      for (let d = a + 6; d < b; d += 14) {
        if (Math.abs(d) < 10 || r.segments.some((s) => Math.abs(d - s.endM) < 10 || Math.abs(d - s.startM) < 10)) continue;
        const L = this.verge(d, -4.7);
        const R = this.verge(d, 4.7);
        const p = routeAt(r, d);
        for (const v of [L, R]) {
          k.push(v.x, v.y, v.z, v.ry);
          k.add(BOX, '#2b2e36', { y: -0.3, sx: 0.12, sy: 6.4, sz: 0.12 });
          k.pop();
        }
        const N = 12;
        let prev: THREE.Vector3 | null = null;
        for (let j = 0; j <= N; j++) {
          const u = j / N;
          const l = -4.7 + 9.4 * u;
          const at = new THREE.Vector3(p.x - p.dz * l, p.y + 5.9 - 0.7 * (1 - (2 * u - 1) ** 2), p.z + p.dx * l);
          if (prev) {
            k.tube(BOX, '#2b2e36', prev, at, 0.03);
            const mid = prev.clone().lerp(at, 0.5);
            k.add(new THREE.ConeGeometry(0.5, 1, 3).rotateX(Math.PI).translate(0, -0.5, 0), PENNANTS[(j + zi) % PENNANTS.length], {
              x: mid.x,
              y: mid.y,
              z: mid.z,
              ry: Math.atan2(p.dx, p.dz),
              sx: 0.62,
              sy: 0.7,
              sz: 0.08,
            });
          }
          prev = at;
        }
      }
      // spectators along both sides
      for (let d = a; d < b; d += 1.4)
        for (const sgn of [-1, 1]) {
          if (rand() < 0.3) continue;
          const l = sgn * (4.8 + rand() * 2.2);
          const v = this.verge(d + rand(), l);
          people.push({ p: new THREE.Vector3(v.x, v.y, v.z), ry: v.ry + (sgn > 0 ? -Math.PI / 2 : Math.PI / 2) + (rand() - 0.5), zone: zi, phase: rand() * 10, flag: rand() < 0.25 ? flagCount++ : -1 });
        }
    });
    this.addKits(this.group, k, g);
    if (!people.length) return;
    const n = people.length;
    const bodies = new THREE.InstancedMesh(cyl(6, 0.4), new THREE.MeshLambertMaterial({ flatShading: true }), n);
    const heads = new THREE.InstancedMesh(BLOB, new THREE.MeshLambertMaterial({ flatShading: true }), n);
    const fk = new Kit();
    fk.add(BOX, '#3a3a3a', { x: 0.25, y: 1.2, sx: 0.04, sy: 1.3, sz: 0.04 });
    fk.add(BOX, '#ffffff', { x: 0.25 + 0.4, y: 2.05, sx: 0.8, sy: 0.5, sz: 0.03 });
    const fg = fk.build(this.solid)!.geometry;
    const flags = new THREE.InstancedMesh(fg, this.solid, Math.max(1, flagCount));
    flags.count = flagCount;
    const skins = ['#f1c7a5', '#d9a47e', '#a86f4c', '#6b4530'].map((c) => new THREE.Color(c));
    people.forEach((pp, i) => {
      bodies.setColorAt(i, new THREE.Color(pick(rand, SHIRTS)));
      heads.setColorAt(i, pick(rand, skins));
      if (pp.flag >= 0) flags.setColorAt(pp.flag, new THREE.Color(pick(rand, PENNANTS)));
    });
    this.crowd = { bodies, heads, flags, people, zones: zones.map(([a, b]) => (a + b) / 2), jumping: true };
    this.placeCrowd(0, -1);
    this.group.add(bodies, heads, flags);
  }

  /** stand the crowd up, the ones near the rider jumping and waving */
  private placeCrowd(time: number, riderZone: number) {
    const c = this.crowd!;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    c.people.forEach((pp, i) => {
      const hop = pp.zone === riderZone ? Math.max(0, Math.sin(time * 7 + pp.phase)) * 0.28 : 0;
      q.setFromAxisAngle(Y, pp.ry);
      const base = pp.p.clone().setY(pp.p.y + hop - 0.05);
      m.compose(base, q, new THREE.Vector3(0.55, 1.3, 0.4));
      c.bodies.setMatrixAt(i, m);
      m.compose(base.clone().setY(base.y + 1.52), q, new THREE.Vector3(0.36, 0.4, 0.36));
      c.heads.setMatrixAt(i, m);
      if (pp.flag >= 0) {
        const wave = pp.zone === riderZone ? Math.sin(time * 5 + pp.phase) * 0.5 : 0;
        q.setFromEuler(new THREE.Euler(0, pp.ry, wave, 'YXZ'));
        m.compose(base, q, new THREE.Vector3(1, 1, 1));
        c.flags.setMatrixAt(pp.flag, m);
      }
    });
    c.bodies.instanceMatrix.needsUpdate = c.heads.instanceMatrix.needsUpdate = c.flags.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ sky

  private buildBalloons() {
    const r = this.o.route;
    const rand = rng(1234 + r.lengthM);
    const n = SCENERY[r.id].balloons;
    for (let i = 0; i < n; i++) {
      const d = ((i + rand() * 0.6) / n) * r.lengthM;
      const p = routeAt(r, d);
      const l = (rand() < 0.5 ? -1 : 1) * (70 + rand() * 180);
      const x = p.x - p.dz * l;
      const z = p.z + p.dx * l;
      const y = this.o.terrain.heightAt(x, z) + 40 + rand() * 70;
      const [ca, cb] = BALLOONS[(i + r.id.length) % BALLOONS.length];
      // the envelope: a sphere, narrowed underneath, in vertical stripes
      const env = new THREE.SphereGeometry(1, 16, 10).toNonIndexed();
      const pos = env.getAttribute('position');
      const col = new Float32Array(pos.count * 3);
      const A = new THREE.Color(ca);
      const B = new THREE.Color(cb);
      for (let t = 0; t < pos.count; t += 3) {
        let cx = 0;
        let cz = 0;
        for (let j = 0; j < 3; j++) {
          cx += pos.getX(t + j);
          cz += pos.getZ(t + j);
        }
        const stripe = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 16) % 2 ? A : B;
        for (let j = 0; j < 3; j++) col.set([stripe.r, stripe.g, stripe.b], (t + j) * 3);
      }
      for (let j = 0; j < pos.count; j++) {
        const yy = pos.getY(j);
        const k = yy < 0 ? 1 + yy * 0.62 : 1;
        pos.setXYZ(j, pos.getX(j) * k, yy * 1.15, pos.getZ(j) * k);
      }
      env.setAttribute('color', new THREE.BufferAttribute(col, 3));
      env.deleteAttribute('uv');
      env.computeVertexNormals();
      const R = 11 + rand() * 4;
      const kit = new Kit();
      kit.add(BOX, '#7a5c43', { y: -R * 1.15 - 3.2, sx: 1.6, sy: 1.2, sz: 1.6 });
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        kit.tube(BOX, '#3a3a3a', new THREE.Vector3(a * 0.7, -R * 1.15 - 2, b * 0.7), new THREE.Vector3(a * R * 0.3, -R * 1.07, b * R * 0.3), 0.06);
      const obj = new THREE.Group();
      const envMesh = new THREE.Mesh(env, this.solid);
      envMesh.scale.setScalar(R);
      obj.add(envMesh);
      this.addKits(obj, kit);
      const burner = new THREE.Mesh(BLOB, new THREE.MeshBasicMaterial({ color: '#ffb347' }));
      burner.position.y = -R * 1.15 - 1.6;
      burner.scale.set(0.7, 1.2, 0.7);
      obj.add(burner);
      obj.position.set(x, y, z);
      this.group.add(obj);
      this.balloons.push({ obj, base: obj.position.clone(), phase: rand() * 100, burner });
    }
  }

  private buildBirds() {
    const r = this.o.route;
    const rand = rng(555);
    const n = SCENERY[r.id].flocks;
    const flocks: NonNullable<Landmarks['birds']>['flocks'] = [];
    let total = 0;
    for (let i = 0; i < n; i++) {
      const d = ((i + 0.3 + rand() * 0.4) / n) * r.lengthM;
      const p = routeAt(r, d);
      const l = (rand() < 0.5 ? -1 : 1) * (30 + rand() * 120);
      const x = p.x - p.dz * l;
      const z = p.z + p.dx * l;
      const count = 6 + Math.floor(rand() * 5);
      flocks.push({ c: new THREE.Vector3(x, this.o.terrain.heightAt(x, z) + 28 + rand() * 25, z), r: 25 + rand() * 25, speed: 0.18 + rand() * 0.1, n: count });
      total += count;
    }
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 1.0, 0, -0.15, 0, 0, -0.3], 3));
    wing.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: this.o.dusk ? '#2a2233' : '#3a3a44', side: THREE.DoubleSide });
    const left = new THREE.InstancedMesh(wing, mat, total);
    const right = new THREE.InstancedMesh(wing, mat, total);
    left.frustumCulled = right.frustumCulled = false;
    this.birds = { left, right, flocks };
    this.group.add(left, right);
  }

  private buildSmoke() {
    if (!this.emitters.length) return;
    const n = this.emitters.length * PUFFS;
    this.smoke = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshLambertMaterial({ color: this.o.dusk ? '#b9aebf' : '#d8d6d4', flatShading: true, transparent: true, opacity: 0.55, depthWrite: false }),
      n,
    );
    this.smoke.frustumCulled = false;
    this.group.add(this.smoke);
  }

  // ------------------------------------------------------------ per frame

  update(dt: number, time: number, riderD: number) {
    for (const s of this.spinners) s.obj.rotation[s.y ? 'y' : 'z'] += dt * s.speed;
    for (const f of this.flames) {
      const t = time * 9 + f.phase;
      f.obj.scale.set(1 + Math.sin(t) * 0.1, 1 + Math.sin(t * 1.7) * 0.22 + Math.sin(t * 0.6) * 0.1, 1 + Math.cos(t) * 0.1);
    }
    for (const b of this.balloons) {
      const t = time * 0.05 + b.phase;
      b.obj.position.set(b.base.x + Math.sin(t) * 25, b.base.y + Math.sin(time * 0.35 + b.phase) * 4, b.base.z + Math.cos(t * 0.8) * 25);
      b.obj.rotation.y = t * 0.6;
      // the burner fires now and then
      b.burner.visible = Math.sin(time * 0.9 + b.phase * 3) > 0.6;
    }

    if (this.birds) {
      const { left, right, flocks } = this.birds;
      const d = this.dummy;
      d.rotation.order = 'YZX';
      let i = 0;
      flocks.forEach((f, fi) => {
        for (let j = 0; j < f.n; j++, i++) {
          const a = time * f.speed + j * 0.16 + fi;
          const rr = f.r + (j % 3) * 3;
          d.position.set(f.c.x + Math.cos(a) * rr, f.c.y + Math.sin(time * 0.7 + j) * 1.5 + (j % 2) * 2, f.c.z + Math.sin(a) * rr);
          const flap = Math.sin(time * 9 + j * 1.3) * 0.6;
          d.scale.set(1.3, 1.3, 1.3);
          d.rotation.set(0, -a, flap);
          d.updateMatrix();
          right.setMatrixAt(i, d.matrix);
          d.scale.x = -1.3;
          d.rotation.z = -flap;
          d.updateMatrix();
          left.setMatrixAt(i, d.matrix);
        }
      });
      left.instanceMatrix.needsUpdate = right.instanceMatrix.needsUpdate = true;
    }

    if (this.smoke) {
      const d = this.dummy;
      d.rotation.set(0, 0, 0);
      this.emitters.forEach((e, ei) => {
        for (let k = 0; k < PUFFS; k++) {
          const u = (time * 0.14 + k / PUFFS + ei * 0.37) % 1;
          d.position.set(e.x + u * 5, e.y + u * 10, e.z + u * 2);
          d.scale.setScalar((0.35 + u * 1.5) * (u > 0.7 ? (1 - u) / 0.3 : 1));
          d.updateMatrix();
          this.smoke!.setMatrixAt(ei * PUFFS + k, d.matrix);
        }
      });
      this.smoke.instanceMatrix.needsUpdate = true;
    }

    if (this.crowd) {
      // the zone the rider is in or close to cheers; nobody else needs moving
      const lap = lapPos(this.o.route, riderD);
      const L = this.o.route.lengthM;
      const near = this.crowd.zones.findIndex((c) => {
        const diff = Math.abs(lap - ((c + L) % L));
        return Math.min(diff, L - diff) < 220;
      });
      if (near >= 0 || this.crowd.jumping) this.placeCrowd(time, near);
      this.crowd.jumping = near >= 0;
    }
  }
}

const PUFFS = 6;
/**
 * Buildings are drawn larger than life, to stand up to the stylised trees (5–14 m) and read from the road. The plan's
 * footprints (landmarkPlan.ts RADIUS) allow for it.
 */
const SCALE: Record<Placed['kind'], number> = {
  farm: 1.35,
  windmill: 1.5,
  village: 1.35,
  pond: 1,
  turbine: 1,
  castle: 1.4,
  stones: 1.3,
  lookout: 1.3,
  cabins: 1.3,
  sheep: 1,
  cows: 1,
  horses: 1,
  deer: 1,
  orchard: 1,
  flowers: 1,
  vineyard: 1,
  cafe: 1.15,
  chapel: 1.3,
  abbey: 1.3,
  observatory: 1.3,
  campsite: 1.3,
  sawmill: 1.2,
};
const o_lamp = (dusk: boolean) => (dusk ? '#ffc66b' : '#ffe6a8');
