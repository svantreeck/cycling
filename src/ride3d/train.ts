/** Hollowbrook's steam train: a green engine and its tender, four carriages in crimson and cream, and a red caboose. */
import * as THREE from 'three/webgpu';
import { NECK, reach, slice } from './egg';
import { BOX, CONE4, CYL12, CYL8, cyl, Kit, pick, rng, shade, SLAB, type Col } from './kit';
import { asLight, WINDOW } from './lights';
import { enamel } from './metal';
import { FLAT, glint, onWall, RELIEF } from './openings';
import type { Rail } from './rail';
import { TRAIN_M, type TrainAt } from './trainRun';
import { ENGINE, type Smoke } from './smoke';

const CARS = 4;
const ENGINE_M = 10.6;
const TENDER_M = 6.4;
const CABOOSE_M = 8.4;
const GAP_M = 0.6;
const CAR_M = (TRAIN_M - ENGINE_M - TENDER_M - CABOOSE_M - GAP_M * (CARS + 2)) / CARS;
/** the driving wheels */
const WHEEL_R = 0.88;
const CRANK_R = 0.36;
const DRIVERS_Z = [-1.9, 0.1, 2.1];

const GREEN = '#1f6b45';
const GREEN_DARK = '#17513a';
const BLACK = '#25262b';
const BRASS = '#e0b050';
const RED = '#b8332a';
const CRIMSON = '#8e2a2c';
const CREAM = '#f3e6c8';
const GOLD = '#d9b45a';
const DOOR = '#7a2224';
const IRON = '#3a3b42';
const COATS = ['#3f6f9c', '#c98a3a', '#4f8a5a', '#8a5a94', '#c25a4a', '#5c6b7c'];
const SKINS = ['#e0b08a', '#c48a62', '#8a5a3c', '#f0c8a4'];
const HAIR = ['#3a2a20', '#6b4a2c', '#c9a055', '#8d8a86', '#1f1c1c'];

/** a disc on its side: 1 across and 1 thick, turning about x */
const DISC = new THREE.CylinderGeometry(0.5, 0.5, 1, 28).rotateZ(Math.PI / 2);
/** a barrel along z: 1 across and 1 long, about its middle */
const BARREL = new THREE.CylinderGeometry(0.5, 0.5, 1, 28).rotateX(Math.PI / 2);
/** a rounded roof: 2 across, 1 high and 1 long along z, on y = 0 */
const VAULT = new THREE.CylinderGeometry(1, 1, 1, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
const ROD = cyl(5);
const ROUND = cyl(24);
/** those in the windows, from the chest up, one unit tall as they'd stand */
const CHEST = 0.3;
const [SITTER, FACE, HAIRDO] = ([[CHEST, NECK], [NECK, 0.83], [0.83, 1]] as const).map(([from, to]) => {
  // closer together toward the top, where the egg is roundest
  const side = Array.from({ length: 7 }, (_, i) => from + (to - from) * Math.sin((i / 6) * (Math.PI / 2))).map((y) => new THREE.Vector2(reach(y), y));
  return new THREE.ShapeGeometry(new THREE.Shape([...side, ...side.reverse().map(({ x, y }) => new THREE.Vector2(-x, y))]));
});
/** how often a puff of smoke comes out on the way (s) */
const PUFF_S = 0.085;
/** where it comes from */
const CHIMNEY_TOP = new THREE.Vector3(0, 4.6, 4.05);
/** standing at a station there are so many times fewer */
const AT_REST = 3.5;

interface Car {
  obj: THREE.Group;
  /** from the front of the train to its middle, and how far either side of that its wheels are */
  mid: number;
  reach: number;
}

export class Train {
  readonly group = new THREE.Group();
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  /** the engine's boiler, its cab and its tender */
  private gloss: THREE.MeshLambertMaterial;
  private glow = asLight(new THREE.MeshBasicMaterial({ vertexColors: true }));
  private windows = asLight(new THREE.MeshBasicMaterial({ vertexColors: true }), WINDOW);
  private cars: Car[] = [];
  private axles: THREE.Object3D[] = [];
  private rods!: THREE.Object3D;
  private turn = 0;
  private sincePuff = 0;

  constructor(
    private rail: Rail,
    private dusk: boolean,
    private low: boolean,
    private smoke?: Smoke,
  ) {
    this.gloss = low ? this.solid : enamel();
    let at = 0;
    const couple = (obj: THREE.Group, length: number) => {
      this.cars.push({ obj, mid: at + length / 2, reach: length * 0.32 });
      this.group.add(obj);
      at += length + GAP_M;
    };
    couple(this.engine(), ENGINE_M);
    couple(this.tender(), TENDER_M);
    for (let i = 0; i < CARS; i++) couple(this.carriage(i), CAR_M);
    couple(this.caboose(), CABOOSE_M);
  }

  /** `glow` has its lamps, and `panes` its windows, unless they're in `k` */
  private finish(obj: THREE.Group, k: Kit, glow?: Kit, panes?: Kit, mat = this.solid) {
    const m = k.build(mat);
    if (m) {
      m.castShadow = m.receiveShadow = !this.low;
      obj.add(m);
    }
    const g = glow?.build(this.glow);
    if (g) obj.add(g);
    const w = panes !== k && panes?.build(this.windows);
    if (w) obj.add(w);
    return obj;
  }

  /** a panel on a wall that faces +z, w × h round (x, y), with a thin line of gold round it */
  private panel(k: Kit, x: number, y: number, w: number, h: number, color: Col, z = 0) {
    k.add(RELIEF, GOLD, { x, y, z: z + 0.015, sx: w, sy: h, sz: 0.03 });
    k.add(RELIEF, color, { x, y, z: z + 0.04, sx: w - 0.07, sy: h - 0.07, sz: 0.03 });
  }

  // every vehicle: +z is forward, y = 0 on the rails, about its own middle

  private engine() {
    const obj = new THREE.Group();
    const k = new Kit();
    const body = new Kit();
    const glow = new Kit();
    const panes = this.dusk ? new Kit() : k;
    // frames and running boards
    k.add(BOX, BLACK, { y: 0.75, z: -0.2, sx: 1.5, sy: 0.6, sz: 9.6 });
    for (const x of [-1.12, 1.12]) {
      k.add(BOX, BLACK, { x, y: 1.52, z: 0.9, sx: 0.62, sy: 0.12, sz: 7.4 });
      k.add(BOX, RED, { x: x * 1.26, y: 1.42, z: 0.9, sx: 0.06, sy: 0.22, sz: 7.4 });
      // splashers over the driving wheels, just inside them
      for (const z of DRIVERS_Z) {
        k.add(DISC, GREEN_DARK, { x: x * 0.54, y: 1.15, z, sx: 0.2, sy: 1.9, sz: 1.9 });
        k.add(DISC, BRASS, { x: x * 0.6, y: 1.15, z, sx: 0.14, sy: 1.96, sz: 1.96 });
        k.add(DISC, GREEN_DARK, { x: x * 0.61, y: 1.15, z, sx: 0.14, sy: 1.8, sz: 1.8 });
      }
      // the handrail along the boiler, and a pipe under it
      k.add(BARREL, BRASS, { x: x * 0.93, y: 2.86, z: 1.3, sx: 0.06, sy: 0.06, sz: 6.4 });
      for (const z of [-1.2, 0.4, 2, 3.25, 4.4]) k.add(SLAB, BRASS, { x: x * 0.87, y: 2.85, z, sx: 0.16, sy: 0.07, sz: 0.07 });
      k.add(BARREL, '#b0703a', { x: x * 0.92, y: 2.1, z: 1.1, sx: 0.09, sy: 0.09, sz: 5.4 });
      // cylinders, low down at the front
      k.add(BARREL, GREEN_DARK, { x, y: 0.95, z: 3.75, sx: 0.72, sy: 0.72, sz: 1.35 });
      k.add(BARREL, BRASS, { x, y: 0.95, z: 4.45, sx: 0.5, sy: 0.5, sz: 0.1 });
    }
    // boiler, with brass bands, and the black smokebox in front of it
    body.add(BARREL, GREEN, { y: 2.45, z: 0.7, sx: 1.95, sy: 1.95, sz: 5.2 });
    for (const z of [-1.2, 0.4, 2, 3.25]) body.add(BARREL, BRASS, { y: 2.45, z, sx: 2.01, sy: 2.01, sz: 0.1 });
    k.add(BARREL, BLACK, { y: 2.45, z: 4, sx: 2.03, sy: 2.03, sz: 1.5 });
    k.add(BARREL, '#3a3b42', { y: 2.45, z: 4.78, sx: 1.5, sy: 1.5, sz: 0.12 });
    k.add(BARREL, BRASS, { y: 2.45, z: 4.88, sx: 0.28, sy: 0.28, sz: 0.12 });
    // its door: two hinges, a handle, and bolts all round
    for (const y of [2.15, 2.75]) k.add(SLAB, '#55575f', { x: -0.26, y, z: 4.85, sx: 0.8, sy: 0.08, sz: 0.05 });
    k.add(SLAB, '#c9ccd2', { x: 0.1, y: 2.36, z: 4.96, rz: 0.9, sx: 0.42, sy: 0.05, sz: 0.05 });
    for (let i = 0; i < 12; i++) k.add(SLAB, '#55575f', { x: Math.cos(i * 0.5236) * 0.87, y: 2.45 + Math.sin(i * 0.5236) * 0.87, z: 4.76, sx: 0.07, sy: 0.07, sz: 0.05 });
    for (const z of [3.4, 4.6]) k.add(BARREL, '#3a3b42', { y: 2.45, z, sx: 2.07, sy: 2.07, sz: 0.07 });
    k.add(BOX, BLACK, { y: 1.2, z: 3.9, sx: 1.5, sy: 0.6, sz: 1.5 });
    // chimney with a flared top, dome, safety valve and whistle
    k.add(ROUND, BLACK, { y: 3.35, z: 4.05, sx: 0.55, sy: 0.95, sz: 0.55 });
    k.add(ROUND, '#c98a3a', { y: 4.25, z: 4.05, sx: 0.78, sy: 0.16, sz: 0.78 });
    body.add(ROUND, BRASS, { y: 3.3, z: 1.6, sx: 0.8, sy: 0.4, sz: 0.8 });
    body.add(new THREE.SphereGeometry(0.4, 20, 12), BRASS, { y: 3.7, z: 1.6 });
    body.add(ROUND, BRASS, { y: 3.35, z: -0.6, sx: 0.34, sy: 0.55, sz: 0.34 });
    // cab
    body.add(BOX, GREEN, { y: 1.35, z: -3.15, sx: 2.6, sy: 1.35, sz: 2.4 });
    for (const x of [-1.25, 1.25]) for (const z of [-4.25, -2.05]) body.add(BOX, GREEN, { x, y: 2.7, z, sx: 0.12, sy: 1.15, sz: 0.22 });
    body.add(BOX, GREEN, { y: 2.7, z: -2.02, sx: 2.6, sy: 1.15, sz: 0.1 });
    for (const x of [-0.95, 0.95]) panes.add(BOX, this.dusk ? '#ffcf6b' : '#9fc3cf', { x, y: 3.05, z: -1.95, sx: 0.5, sy: 0.55, sz: 0.06 });
    k.add(BOX, BLACK, { y: 3.85, z: -3.15, sx: 2.9, sy: 0.12, sz: 2.9 });
    k.add(BOX, BLACK, { y: 3.97, z: -3.15, sx: 2.1, sy: 0.12, sz: 2.9 });
    for (const g of [-1, 1]) {
      for (const one of [k, body]) one.push(g * 1.3, 0, -3.15, (g * Math.PI) / 2);
      this.panel(body, 0, 2.03, 2.1, 1.1, GREEN_DARK);
      // the number plate
      this.panel(k, 0, 2.03, 1.1, 0.42, RED, 0.03);
      for (const x of [-0.3, 0, 0.3]) k.add(RELIEF, GOLD, { x, y: 2.03, z: 0.1, sx: 0.14, sy: 0.22, sz: 0.03 });
      // the rail to hold on to, and the steps up
      for (const x of [-1.13, 1.13]) k.add(ROD, BRASS, { x, y: 1.6, z: 0.09, sx: 0.05, sy: 1.5, sz: 0.05 });
      for (const y of [0.45, 0.85]) k.add(BOX, BLACK, { y, z: -0.02, sx: 0.7, sy: 0.06, sz: 0.34 });
      for (const x of [-0.36, 0.36]) k.add(BOX, BLACK, { x, y: 0.45, z: -0.1, sx: 0.05, sy: 0.95, sz: 0.2 });
      for (const one of [k, body]) one.pop();
    }
    // the driver, leaning out
    k.add(BOX, '#2f4a78', { x: 0.9, y: 2.6, z: -3.2, sx: 0.5, sy: 0.6, sz: 0.4 });
    k.add(new THREE.SphereGeometry(0.2, 8, 6), '#d9a077', { x: 0.95, y: 3.4, z: -3.15 });
    // buffer beam, buffers, lamps, and the small wheels in front
    k.add(BOX, RED, { y: 0.85, z: 4.75, sx: 2.5, sy: 0.55, sz: 0.2 });
    for (const x of [-0.85, 0.85]) k.add(BARREL, '#8d9096', { x, y: 1.12, z: 5.05, sx: 0.42, sy: 0.42, sz: 0.45 });
    for (const [x, y] of [[0, 3.44], [-0.85, 1.4], [0.85, 1.4]]) (this.dusk ? glow : k).add(BOX, '#fff1c4', { x, y, z: y > 3 ? 4.62 : 4.75, sx: 0.26, sy: 0.3, sz: 0.2 });
    for (const x of [-0.8, 0.8]) for (const z of [3.5, 4.4]) k.add(DISC, '#3a3b42', { x, y: 0.42, z, sx: 0.14, sy: 0.84, sz: 0.84 });
    this.finish(obj, k, glow, panes);
    this.finish(obj, body, undefined, undefined, this.gloss);

    // driving wheels: each pair turns together
    for (const z of DRIVERS_Z) {
      const w = new Kit();
      for (const x of [-0.8, 0.8]) {
        w.add(new THREE.TorusGeometry(WHEEL_R - 0.09, 0.1, 5, 18).rotateY(Math.PI / 2), BLACK, { x });
        w.add(DISC, RED, { x, sx: 0.18, sy: 0.4, sz: 0.4 });
        for (let i = 0; i < 5; i++) w.add(new THREE.BoxGeometry(0.09, WHEEL_R * 1.8, 0.1), RED, { x, rx: (i / 5) * Math.PI });
      }
      const axle = this.finish(new THREE.Group(), w);
      axle.position.set(0, WHEEL_R, z);
      this.axles.push(axle);
      obj.add(axle);
    }
    // the rods that join them, going round with their cranks
    const r = new Kit();
    for (const x of [-1.02, 1.02]) {
      r.add(new THREE.BoxGeometry(0.1, 0.2, 4.3), '#c9ccd2', { x, z: 0.1 });
      r.add(new THREE.BoxGeometry(0.09, 0.15, 2.4), '#c9ccd2', { x: x * 1.1, z: 1.5 });
    }
    this.rods = this.finish(new THREE.Group(), r);
    obj.add(this.rods);
    return obj;
  }

  private tender() {
    const k = new Kit();
    const body = new Kit();
    k.add(BOX, BLACK, { y: 0.7, sx: 2, sy: 0.55, sz: 6.2 });
    body.add(BOX, GREEN, { y: 1.25, sx: 2.6, sy: 1.6, sz: 6 });
    body.add(BOX, GREEN_DARK, { y: 2.8, sx: 2.75, sy: 0.12, sz: 6.15 });
    for (const g of [-1, 1]) {
      for (const one of [k, body]) one.push(g * 1.3, 0, 0, (g * Math.PI) / 2);
      this.panel(body, 0, 2.05, 5.5, 1.15, GREEN_DARK);
      this.panel(body, 0, 2.05, 5.2, 0.85, GREEN, 0.02);
      // bolts along the bottom, a rail over the coal, and a rail to hold on to at each end
      for (let i = 0; i < 14; i++) k.add(FLAT, '#2f8259', { x: (i - 6.5) * 0.42, y: 1.35, z: 0.02, sx: 0.07, sy: 0.07 });
      for (const y of [3.08, 3.26]) k.add(SLAB, BLACK, { y, z: -0.02, sx: 5.9, sy: 0.05, sz: 0.05 });
      for (let i = 0; i < 6; i++) k.add(BOX, BLACK, { x: (i - 2.5) * 1.17, y: 2.9, z: -0.02, sx: 0.06, sy: 0.4, sz: 0.06 });
      for (const x of [-2.87, 2.87]) k.add(ROD, BRASS, { x, y: 1.45, z: 0.09, sx: 0.05, sy: 1.2, sz: 0.05 });
      for (const one of [k, body]) one.pop();
    }
    // coal
    for (const [x, z, s] of [[0, 1.4, 1.5], [0.4, 0.2, 1.3], [-0.45, 0.4, 1.2], [0.1, -1, 1.2]]) k.add(new THREE.IcosahedronGeometry(0.5, 0), '#1b1b1f', { x, y: 2.95, z, sx: s * 1.2, sy: s * 0.8, sz: s * 1.3 });
    this.wheels(k, [-2, 0, 2]);
    return this.finish(this.finish(new THREE.Group(), body, undefined, undefined, this.gloss), k);
  }

  /** `nth` has people of its own in its windows */
  private carriage(nth: number) {
    const k = new Kit();
    const g = this.dusk ? new Kit() : k;
    const rand = rng(4100 + nth);
    const L = CAR_M;
    const bay = (L - 1.2) / 6;
    k.add(BOX, BLACK, { y: 0.75, sx: 2.1, sy: 0.4, sz: L - 0.2 });
    k.add(BOX, CRIMSON, { y: 1.1, sx: 2.7, sy: 1.15, sz: L });
    k.add(BOX, CREAM, { y: 2.25, sx: 2.7, sy: 1.2, sz: L });
    // the roof: a gutter, ribs across it, and ventilators along the top
    k.add(BOX, '#3f4048', { y: 3.42, sx: 2.88, sy: 0.08, sz: L + 0.16 });
    k.add(VAULT, '#62636d', { y: 3.5, sx: 1.42, sy: 0.42, sz: L + 0.2 });
    for (let i = -2; i <= 2; i++) k.add(VAULT, '#4f505a', { y: 3.5, z: i * bay * 1.45, sx: 1.445, sy: 0.445, sz: 0.08 });
    for (let i = -1.5; i <= 1.5; i++) {
      k.add(BOX, '#4f505a', { y: 3.88, z: i * bay * 1.45, sx: 0.2, sy: 0.12, sz: 0.2 });
      k.add(BARREL, '#7d7e88', { y: 4.05, z: i * bay * 1.45, sx: 0.26, sy: 0.22, sz: 0.6 });
    }
    for (const s of [-1, 1])
      onWall(k, g, s * 1.35, 0, 0, (s * Math.PI) / 2, () => {
        // lines of gold along the waist and the bottom, and a red board under the gutter
        k.add(RELIEF, GOLD, { y: 2.24, z: 0.02, sx: L, sy: 0.07, sz: 0.06 });
        k.add(RELIEF, GOLD, { y: 1.18, z: 0.01, sx: L, sy: 0.04, sz: 0.03 });
        k.add(RELIEF, CRIMSON, { y: 3.36, z: 0.02, sx: L, sy: 0.15, sz: 0.05 });
        k.add(BOX, '#5a4334', { y: 0.93, z: 0.08, sx: L - 0.6, sy: 0.06, sz: 0.3 });
        for (let i = 0; i < 7; i++) {
          const x = (i - 3) * bay;
          // a door at each end and in the middle
          if (i % 3 === 0) this.door(k, g, x);
          else this.seat(k, g, x, bay, rand);
        }
        // under the floor: rods that brace it, and a box between them
        for (const e of [-1, 1]) k.tube(ROD, IRON, new THREE.Vector3(e * 2.7, 0.8, -0.3), new THREE.Vector3(e * 1.1, 0.42, -0.3), 0.09);
        k.add(SLAB, IRON, { y: 0.42, z: -0.3, sx: 2.2, sy: 0.08, sz: 0.08 });
        k.add(BOX, '#33343b', { y: 0.45, z: -0.42, sx: 1.3, sy: 0.4, sz: 0.4 });
        // the frames that the wheels are in
        for (const e of [-1, 1]) {
          const x = e * (L / 2 - 2.2);
          k.add(SLAB, '#33343b', { x, y: 0.62, z: -0.42, sx: 2.7, sy: 0.18, sz: 0.1 });
          for (const w of [-0.8, 0.8]) k.add(SLAB, IRON, { x: x + w, y: 0.48, z: -0.4, sx: 0.3, sy: 0.34, sz: 0.18 });
        }
      });
    // the bellows between one carriage and the next, and the buffers
    for (const e of [-1, 1]) {
      for (const [out, wide] of [[0.06, 1.2], [0.15, 1.08], [0.24, 1.2]]) k.add(BOX, wide > 1.1 ? '#3a2a2a' : '#241a1b', { y: 1.15, z: e * (L / 2 + out), sx: wide, sy: 1.35 + wide * 0.6, sz: 0.1 });
      for (const x of [-0.85, 0.85]) k.add(BARREL, '#8d9096', { x, y: 0.98, z: e * (L / 2 + 0.1), sx: 0.36, sy: 0.36, sz: 0.36 });
    }
    this.wheels(k, [-L / 2 + 1.4, -L / 2 + 3, L / 2 - 3, L / 2 - 1.4]);
    return this.finish(new THREE.Group(), k, undefined, g);
  }

  /** a carriage's door in the wall that faces +z, its middle at x */
  private door(k: Kit, g: Kit, x: number) {
    k.add(RELIEF, shade(DOOR, 0.55), { x, y: 2.2, z: 0.02, sx: 0.98, sy: 2.14, sz: 0.06 });
    k.add(RELIEF, DOOR, { x, y: 2.2, z: 0.04, sx: 0.86, sy: 2.04, sz: 0.06 });
    this.panel(k, x, 1.68, 0.62, 0.78, shade(DOOR, 0.86), 0.07);
    k.add(RELIEF, GOLD, { x, y: 2.8, z: 0.08, sx: 0.62, sy: 0.78, sz: 0.04 });
    g.add(FLAT, glint(this.glass), { x, y: 2.8, z: 0.13, sx: 0.52, sy: 0.68 });
    // the handle, a rail on each side to hold on to, and the step
    k.add(SLAB, BRASS, { x: x + 0.31, y: 2.24, z: 0.12, sx: 0.16, sy: 0.05, sz: 0.06 });
    for (const e of [-1, 1]) k.add(ROD, BRASS, { x: x + e * 0.58, y: 1.6, z: 0.09, sx: 0.045, sy: 1.1, sz: 0.045 });
    k.add(BOX, '#5a4334', { x, y: 0.6, z: 0.12, sx: 0.9, sy: 0.06, sz: 0.34 });
  }

  /** A window with a panel under it, and often someone behind it, on their way to the beach. */
  private seat(k: Kit, g: Kit, x: number, bay: number, rand: () => number) {
    this.panel(k, x, 1.7, bay - 0.62, 0.76, shade(CRIMSON, 0.84));
    const [w, h, y] = [1.12, 0.78, 2.83];
    k.add(RELIEF, CRIMSON, { x, y, z: 0.02, sx: w + 0.18, sy: h + 0.16, sz: 0.06 });
    g.add(FLAT, glint(this.glass), { x, y, z: 0.075, sx: w, sy: h });
    // what's inside is dark against the light at dusk, and dim behind the glass by day
    const seen = this.dusk ? 0.42 : 0.8;
    const [there, off, size, coat, skin, hair] = [rand() < 0.75, (rand() - 0.5) * 0.36, 0.9 + rand() * 0.16, pick(rand, COATS), pick(rand, SKINS), pick(rand, HAIR)];
    if (there) {
      const foot = y - h / 2 - CHEST * size;
      for (const [shape, color] of [[SITTER, coat], [FACE, skin], [HAIRDO, hair]] as const) k.add(shape, shade(color, seen), { x: x + off, y: foot, z: 0.1, sx: size, sy: size });
      for (const e of [-0.07, 0.07]) k.add(FLAT, '#1c1614', { x: x + off * 1.2 + e, y: foot + 0.72 * size, z: 0.12, sx: 0.035, sy: 0.06 });
    }
    // curtains, and the bar across the top
    for (const e of [-1, 1]) k.add(FLAT, shade('#c98a4a', this.dusk ? 0.8 : 0.7), { x: x + e * (w / 2 - 0.07), y, z: 0.13, sx: 0.14, sy: h });
    k.add(FLAT, CRIMSON, { x, y: y + h * 0.36, z: 0.15, sx: w, sy: 0.05 });
    k.add(RELIEF, GOLD, { x, y: y - h / 2 - 0.05, z: 0.05, sx: w + 0.22, sy: 0.05, sz: 0.1 });
  }

  private get glass() {
    return this.dusk ? '#ffd27a' : '#54707f';
  }

  /** Where the crew rides: a platform at both ends, and a lookout on the roof. */
  private caboose() {
    const [k, glow] = [new Kit(), new Kit()];
    const [L, body, wide, floor, top] = [CABOOSE_M, 5.5, 2.6, 1, 3.3];
    const panes = this.dusk ? new Kit() : k;
    const pane = (t: object) => panes.add(BOX, this.glass, t);
    k.add(BOX, BLACK, { y: 0.62, sx: 2.1, sy: 0.4, sz: L - 0.2 });
    k.add(BOX, '#6b4a33', { y: floor - 0.02, sx: wide, sy: 0.1, sz: L });
    // red boards, with a dark line between each two
    k.add(BOX, RED, { y: floor + 0.08, sx: wide, sy: top - floor - 0.08, sz: body });
    for (const g of [-1, 1]) {
      for (let z = -body / 2 + 0.34; z < body / 2 - 0.2; z += 0.34) k.add(BOX, shade(RED, 0.72), { x: (g * wide) / 2, y: floor + 0.1, z, sx: 0.03, sy: top - floor - 0.3, sz: 0.045 });
      k.add(BOX, GOLD, { x: (g * wide) / 2, y: floor + 0.42, sx: 0.05, sy: 0.09, sz: body });
      for (const z of [-1.55, 1.55]) {
        k.add(BOX, CREAM, { x: (g * wide) / 2, y: 2.02, z, sx: 0.07, sy: 0.96, sz: 0.86 });
        pane({ x: (g * wide) / 2, y: 2.12, z, sx: 0.11, sy: 0.76, sz: 0.66 });
      }
      // the number board, and the end wall's door
      k.add(BOX, CREAM, { x: (g * wide) / 2, y: 2.24, sx: 0.06, sy: 0.4, sz: 1.3 });
      k.add(BOX, shade(RED, 0.6), { x: (g * wide) / 2, y: 2.36, sx: 0.08, sy: 0.16, sz: 0.94 });
      k.add(BOX, '#7a2224', { x: -0.45, y: floor + 0.08, z: (g * body) / 2, sx: 0.8, sy: 1.95, sz: 0.06 });
      pane({ x: -0.45, y: 2.2, z: (g * body) / 2, sx: 0.46, sy: 0.5, sz: 0.1 });
    }
    // the roof reaches out over both platforms
    k.add(BOX, '#4a4b54', { y: top, sx: wide + 0.24, sy: 0.14, sz: L });
    k.add(BOX, '#565760', { y: top + 0.14, sx: wide - 0.5, sy: 0.12, sz: L });
    // the lookout, with windows all round
    const up = top + 0.24;
    k.add(BOX, RED, { y: up, sx: 2.1, sy: 0.92, sz: 2.1 });
    k.add(BOX, '#4a4b54', { y: up + 0.92, sx: 2.4, sy: 0.1, sz: 2.46 });
    k.add(BOX, '#565760', { y: up + 1.02, sx: 1.6, sy: 0.09, sz: 2.46 });
    for (const g of [-1, 1])
      for (const at of [-0.5, 0.5]) {
        pane({ x: g * 1.05, y: up + 0.28, z: at, sx: 0.06, sy: 0.48, sz: 0.68 });
        pane({ x: at, y: up + 0.28, z: g * 1.05, sx: 0.68, sy: 0.48, sz: 0.06 });
      }
    // the stove's pipe
    k.add(CYL8, BLACK, { x: 0.7, y: top, z: 2, sx: 0.2, sy: 1.05, sz: 0.2 });
    k.add(CONE4, BLACK, { x: 0.7, y: top + 1.05, z: 2, sx: 0.4, sy: 0.2, sz: 0.4 });
    for (const g of [-1, 1]) {
      const end = (g * (L - 0.16)) / 2;
      // posts, rails with a gap for the steps, and a ladder up the outside
      for (const x of [-1.2, 1.2]) k.add(BOX, GOLD, { x, y: floor, z: end, sx: 0.07, sy: top - floor, sz: 0.07 });
      for (const y of [1.45, 1.9]) k.add(BOX, GOLD, { y, z: end, sx: 2.4, sy: 0.06, sz: 0.06 });
      for (const x of [-0.8, -0.4, 0]) k.add(BOX, GOLD, { x, y: floor, z: end, sx: 0.05, sy: 0.92, sz: 0.05 });
      for (const x of [0.42, 0.86]) k.add(BOX, BLACK, { x, y: floor, z: end + g * 0.07, sx: 0.06, sy: top - floor + 0.5, sz: 0.06 });
      for (let y = floor + 0.25; y < top + 0.4; y += 0.32) k.add(BOX, BLACK, { x: 0.64, y, z: end + g * 0.07, sx: 0.44, sy: 0.05, sz: 0.05 });
      for (const x of [-1.2, 1.2]) for (const [y, out] of [[0.36, 0.16], [0.68, 0]]) k.add(BOX, BLACK, { x: x + Math.sign(x) * out, y, z: end - g * 0.5, sx: 0.4, sy: 0.07, sz: 0.62 });
      // the brake
      k.add(CYL8, BLACK, { x: -1, y: floor, z: end - g * 0.16, sx: 0.06, sy: 1.25, sz: 0.06 });
      k.add(new THREE.TorusGeometry(0.24, 0.035, 4, 12).rotateX(Math.PI / 2), BLACK, { x: -1, y: floor + 1.25, z: end - g * 0.16 });
      // red lamps at the back, at both corners
      if (g < 0) for (const x of [-1.32, 1.32]) (this.dusk ? glow : k).add(BOX, '#ff5a4a', { x, y: 2.3, z: end, sx: 0.24, sy: 0.3, sz: 0.24 });
    }
    // the conductor, seeing you off
    const [cx, cz, tall] = [-0.35, -L / 2 + 0.72, 1.32];
    const coat = '#27406e';
    k.push(cx, floor + 0.08, cz, Math.PI, 0, tall);
    k.add(slice(0, NECK, 4, 1, undefined, 10), coat);
    k.add(slice(NECK, 1, 4, 1, undefined, 10), '#d9a47e');
    for (const y of [0.24, 0.36, 0.48]) k.add(BOX, GOLD, { y, z: 0.25, sx: 0.045, sy: 0.045, sz: 0.03 });
    for (const x of [-0.07, 0.07]) k.add(BOX, '#26201e', { x, y: 0.7, z: 0.2, sx: 0.03, sy: 0.055, sz: 0.03 });
    k.add(CYL12, coat, { y: 0.84, sx: 0.4, sy: 0.17, sz: 0.4 });
    k.add(CYL12, GOLD, { y: 0.85, sx: 0.41, sy: 0.035, sz: 0.41 });
    k.add(BOX, '#26201e', { y: 0.845, z: 0.21, sx: 0.26, sy: 0.025, sz: 0.14 });
    k.pop();
    this.wheels(k, [-L / 2 + 1.1, -L / 2 + 2.3, L / 2 - 2.3, L / 2 - 1.1]);
    return this.finish(new THREE.Group(), k, glow, panes);
  }

  private wheels(k: Kit, zs: number[]) {
    for (const x of [-0.8, 0.8]) for (const z of zs) k.add(DISC, IRON, { x, y: 0.46, z, sx: 0.14, sy: 0.92, sz: 0.92 });
    for (const x of [-0.86, 0.86]) for (const z of zs) k.add(DISC, '#6d6f78', { x, y: 0.46, z, sx: 0.06, sy: 0.4, sz: 0.4 });
  }

  /** Put the train where it is now; null when there's none about. */
  place(dt: number, at: TrainAt | null) {
    for (const { obj, mid, reach } of this.cars) {
      obj.visible = !!at;
      if (!at) continue;
      const s = at.s - at.dir * mid;
      // it stands on the line at both ends, so it follows the bends and the slopes
      const [f, r] = [this.rail.at(s + at.dir * reach), this.rail.at(s - at.dir * reach)];
      obj.position.set((f.x + r.x) / 2, (f.y + r.y) / 2, (f.z + r.z) / 2);
      obj.lookAt(f.x, f.y, f.z);
    }
    if (at) {
      this.turn += (at.v * dt) / WHEEL_R;
      for (const w of this.axles) w.rotation.x = this.turn;
      this.rods.position.set(0, WHEEL_R - Math.sin(this.turn) * CRANK_R, Math.cos(this.turn) * CRANK_R);
    }
    this.puff(dt, at);
  }

  private puff(dt: number, at: TrainAt | null) {
    this.sincePuff += dt;
    if (!at || !this.smoke || this.sincePuff < PUFF_S * (at.v ? 1 : AT_REST) * (this.low ? 2 : 1)) return;
    this.sincePuff = 0;
    const engine = this.cars[0].obj;
    engine.updateMatrixWorld();
    this.smoke.puff(engine.localToWorld(CHIMNEY_TOP.clone()), ENGINE, 0.8 + Math.random() * 0.4);
  }
}
