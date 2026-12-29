/**
 * Life along Willow Valley's river: painted narrowboats moored to its far bank, a watermill with its wheel turning, and
 * people fishing from little stages. riverScene.ts draws the river itself.
 */
import * as THREE from 'three/webgpu';
import { LINE } from './camp';
import { Folk, type Person } from './folk';
import { BLOB, BOX, CYL12, CYL8, cyl, Kit, pick, rng, SLAB, WHEEL, type Col } from './kit';
import { BLOOMS, door, onWall, pane, TRIM } from './openings';
import type { River } from './river';
import { gable } from './roofs';
import { moves } from './scenery';
import { across } from './sidePath';
import { block, face, fitted } from './walls';

export type RiversideKind = 'boat' | 'mill' | 'stage';
export interface Riverside {
  kind: RiversideKind;
  /** how far along the river its middle is (m) */
  s: number;
  /** the bank it's on, always the one across from the road: 1 right, -1 left */
  side: 1 | -1;
  /** half the length of bank it takes up, and how far back from the water (m) */
  half: number;
  deep: number;
}

const MILL_S = 1180;
/** two or three boats lie together, then none for a while */
const BOATS_S = [320, 360, 640, 1280, 1320, 2100, 2140, 2180, 2930, 3285, 3325, 4180];
const STAGES_S = [470, 1420, 2010, 2560, 3080, 3900];
const ROOM: Record<RiversideKind, [number, number]> = { boat: [19.5, 7], mill: [17, 19], stage: [6.5, 6] };

/** What's where along the river. No trees or willows grow there. */
export function planRiverside(river: River): Riverside[] {
  const at = (kind: RiversideKind, s: number): Riverside => ({ kind, s, side: river.sideAt(river.dAt(s)) > 0 ? 1 : -1, half: ROOM[kind][0], deep: ROOM[kind][1] });
  return [at('mill', MILL_S), ...BOATS_S.map((s) => at('boat', s)), ...STAGES_S.map((s) => at('stage', s))];
}

/** Would something `margin` wide at x, z stand on any of it, or in front of it? */
export function onRiverside(river: River, plan: Riverside[], x: number, z: number, margin: number) {
  const near = river.nearest(x, z);
  if (!near) return false;
  const p = river.at(near.s);
  const l = (x - p.x) * -p.dz + (z - p.z) * p.dx;
  return plan.some((o) => Math.abs(near.s - o.s) < o.half + margin && l * o.side > 0 && Math.abs(l) < river.half(o.s) + o.deep + margin);
}

export interface RiversideOpts {
  river: River;
  dusk: boolean;
  low: boolean;
  /** height of the ground as drawn */
  ground: (x: number, z: number) => number;
}

/** paint for a boat: its cabin, the panels on it, and the band round its hull */
const LIVERIES: [Col, Col, Col][] = [
  ['#1f5b46', '#b3322c', '#e8c257'],
  ['#a62f2b', '#1f4a7a', '#f0e6cc'],
  ['#24487c', '#c8452f', '#e8c257'],
  ['#5a2f56', '#2f7a63', '#f0dca0'],
  ['#2b6f7a', '#e0a63a', '#f4efe0'],
  ['#2f3f3a', '#c08a35', '#c8452f'],
];
const IRON = '#2b2e36';
const STONE = '#c9bb9c';
const WOOD = '#7a5a40';
const WHEEL_R = 2.9;
/** it's all seen from across the water, so it's built this much larger than it's measured here, and its people a little */
const SIZE: Record<RiversideKind, number> = { boat: 2.15, mill: 1.3, stage: 1.3 };
const FOLK_SIZE: Record<RiversideKind, number> = { boat: 1.6, mill: 1.3, stage: 1.3 };

export class RiversideScene {
  readonly group = new THREE.Group();
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private lamps = new THREE.MeshBasicMaterial({ vertexColors: true });
  private folk: Folk[] = [];
  private wheel = new THREE.Group();
  /** which way the wheel turns, seen from the river: 1 is counterclockwise */
  private turns: 1 | -1 = 1;

  constructor(
    private o: RiversideOpts,
    plan: Riverside[],
  ) {
    const rand = rng(601);
    plan.forEach((p, i) => {
      const people: Person[] = [];
      this.at(p.kind, p.s, p.side, o.river.half(p.s), (k, g, spot) => {
        if (p.kind === 'mill') people.push(...this.mill(k, g, spot));
        else if (p.kind === 'boat') people.push(...this.boat(k, g, rand, LIVERIES[i % LIVERIES.length], spot));
        else people.push(...stage(k, rand, spot));
      });
      if (!people.length) return;
      const folk = new Folk(people, 900 + i);
      this.folk.push(folk);
      this.group.add(folk.group);
    });
  }

  private get glass(): Col {
    return this.o.dusk ? '#ffcf7a' : '#5c7f93';
  }

  /** Build something in a frame at the water's edge (z = 0, y = 0 on the water) that looks across the river. */
  private at(kind: RiversideKind, s: number, side: 1 | -1, out: number, draw: (k: Kit, g: Kit, spot: Spot) => void) {
    const f = across(this.o.river, s, side, out);
    const size = SIZE[kind];
    const k = new Kit();
    const g = this.o.dusk ? new Kit() : k;
    for (const kit of new Set([k, g])) kit.push(f.x, f.y, f.z, f.ry, 0, size);
    const place = (x: number, y: number, z: number) => k.point(x, y, z);
    draw(k, g, {
      place,
      down: side > 0 ? -1 : 1,
      land: (x, z) => {
        const p = place(x, 0, z);
        return (this.o.ground(p.x, p.z) - f.y) / size;
      },
      someone: (x, y, z, turn, more = {}) => ({ ...place(x, y, z), ry: f.ry + turn, ...more, size: (more.size ?? 1) * FOLK_SIZE[kind] }),
    });
    for (const [kit, mat] of g === k ? [[k, this.solid] as const] : [[k, this.solid] as const, [g, this.lamps] as const]) {
      const m = kit.build(mat);
      if (!m) continue;
      m.traverse((x) => {
        x.castShadow = x.receiveShadow = mat === this.solid && !this.o.low;
      });
      this.group.add(m);
    }
  }

  /** A narrowboat along the bank, bow to +x: a long painted cabin, with pots, logs and a bike on its roof. */
  private boat(k: Kit, g: Kit, rand: () => number, [paint, panel, band]: [Col, Col, Col], { land, someone }: Spot): Person[] {
    const [long, half] = [14.5, 1.05];
    // far enough out for the bank to bend a little beside it
    const z = 1.6;
    k.add(HULL, '#23262b', { y: -0.35, z, sx: long, sy: 0.85, sz: half * 2 });
    k.add(HULL, band, { y: 0.5, z, sx: long + 0.04, sy: 0.1, sz: half * 2 + 0.06 });
    k.add(HULL, '#8a6a4c', { y: 0.6, z, sx: long - 0.3, sy: 0.03, sz: half * 2 - 0.24 });
    const [from, to, floor, high] = [-4.6, 4.3, 0.6, 1.3];
    const [mid, w] = [(from + to) / 2, to - from];
    k.add(BOX, paint, { x: mid, y: floor, z, sx: w, sy: high, sz: 1.66 });
    k.add(BOX, '#d8cfba', { x: mid, y: floor + high, z, sx: w + 0.16, sy: 0.07, sz: 1.76 });
    for (const e of [-1, 1]) {
      const side = z + e * 0.84;
      const turn = e > 0 ? 0 : Math.PI;
      // the panels, outlined like a signwriter would
      for (const [x, wide] of [[-3.05, 2.5], [1.25, 5.5]] as const) {
        k.add(SLAB, band, { x, y: floor + 0.64, z: side, sx: wide + 0.1, sy: 0.98, sz: 0.02 });
        k.add(SLAB, panel, { x, y: floor + 0.64, z: side + e * 0.012, sx: wide, sy: 0.88, sz: 0.02 });
      }
      for (const x of [-0.6, 0.7, 2, 3.3]) onWall(k, g, x, floor + 0.7, side + e * 0.02, turn, () => {
        k.add(CYL12, '#d8b04a', { rx: Math.PI / 2, sx: 0.56, sy: 0.06, sz: 0.56 });
        g.add(CYL12, this.glass, { rx: Math.PI / 2, z: 0.03, sx: 0.44, sy: 0.05, sz: 0.44 });
      });
      // a rose in the middle of the after panel
      onWall(k, g, -3.05, floor + 0.64, side + e * 0.03, turn, () => {
        for (let i = 0; i < 5; i++) k.add(BLOB, i % 2 ? '#e8b23a' : '#f3f0ea', { x: Math.cos(i * 1.257) * 0.2, y: Math.sin(i * 1.257) * 0.2, sx: 0.24, sy: 0.24, sz: 0.05 });
        k.add(BLOB, '#d9486a', { z: 0.01, sx: 0.2, sy: 0.2, sz: 0.06 });
      });
      for (const x of [-4.4, 4.9]) k.add(WHEEL, '#1c1e22', { x, y: 0.12, z: z + e * (half + 0.05), sx: 0.6, sy: 0.6, sz: 1.5 });
    }
    // the way in at the stern, and the tiller striped like a barber's pole
    k.add(BOX, panel, { x: from - 0.02, y: floor, z, sx: 0.06, sy: 1.15, sz: 0.8 });
    for (let i = 0; i < 6; i++) k.tube(CYL8, i % 2 ? '#c8382c' : '#f6f1e4', new THREE.Vector3(-7.05 + i * 0.25, 1.05 + i * 0.06, z), new THREE.Vector3(-6.8 + i * 0.25, 1.11 + i * 0.06, z), 0.09);
    k.add(BOX, '#23262b', { x: -7.1, y: 0.2, z, sx: 0.12, sy: 0.95, sz: 0.12 });
    // on the roof
    const roof = floor + high + 0.07;
    k.add(cyl(8, 0.42), IRON, { x: -3.6, y: roof, z: z + 0.3, sx: 0.3, sy: 0.75, sz: 0.3 });
    for (const y of [0.3, 0.6]) k.add(CYL8, '#d8b04a', { x: -3.6, y: roof + y, z: z + 0.3, sx: 0.3, sy: 0.05, sz: 0.3 });
    for (let i = 0; i < 4; i++) {
      const x = -2.3 + i * 0.75 + rand() * 0.2;
      k.add(cyl(8, 0.62), pick(rand, ['#c8382c', '#24487c', '#1f5b46', '#e0a63a']), { x, y: roof, z: z - 0.35, sx: 0.32, sy: 0.3, sz: 0.32 });
      k.add(BLOB, '#4f8a42', { x, y: roof + 0.4, z: z - 0.35, sx: 0.46, sy: 0.38, sz: 0.46 });
      const bloom = pick(rand, BLOOMS);
      for (let j = 0; j < 5; j++) k.add(BLOB, bloom, { x: x + (rand() - 0.5) * 0.4, y: roof + 0.45 + rand() * 0.16, z: z - 0.35 + (rand() - 0.5) * 0.4, sx: 0.14, sy: 0.13, sz: 0.14 });
    }
    if (rand() < 0.6) {
      // a bike lying ready for the towpath
      for (const e of [-0.5, 0.5]) k.add(WHEEL, '#1c1e22', { x: 1.9 + e, y: roof + 0.36, z: z + 0.45 });
      for (const [a, b] of [[[-0.5, 0.36], [-0.15, 0.85]], [[-0.15, 0.85], [0.35, 0.82]], [[0.35, 0.82], [0.5, 0.36]], [[0, 0.36], [0.35, 0.82]], [[0, 0.36], [-0.15, 0.85]], [[-0.5, 0.36], [0, 0.36]]])
        k.tube(BOX, band, new THREE.Vector3(1.9 + a[0], roof + a[1], z + 0.45), new THREE.Vector3(1.9 + b[0], roof + b[1], z + 0.45), 0.05);
    }
    for (let i = 0; i < 9; i++) k.add(CYL8, i % 2 ? '#7d5a3e' : '#94704c', { x: 3.1, y: roof + 0.1 + Math.floor(i / 4) * 0.17, z: z - 0.6 + (i % 4) * 0.2, rz: Math.PI / 2, sx: 0.18, sy: 0.75, sz: 0.18 });
    k.add(SLAB, '#d9b98a', { x: 0.6, y: roof + 0.05, z: z + 0.68, sx: 5.5, sy: 0.05, sz: 0.09 });
    // tied up fore and aft
    for (const x of [-6.6, 6.4]) {
      const [px, pz] = [x + Math.sign(x) * 1.6, -1.6];
      const y = land(px, pz);
      k.add(BOX, WOOD, { x: px, y: y - 0.4, z: pz, sx: 0.16, sy: 0.95, sz: 0.16 });
      k.tube(LINE, '#d8c9a4', new THREE.Vector3(x, 0.66, z - 0.5), new THREE.Vector3(px, y + 0.4, pz), 0.05);
    }
    return rand() < 0.65 ? [someone(-5.6, 0.62, z, (rand() - 0.5) * 1.4, { does: rand() < 0.5 ? 'cheer' : undefined })] : [];
  }

  /** A watermill: stone below, boards above, a hoist over the yard and the wheel in the river. */
  private mill(k: Kit, g: Kit, { place, down, land, someone }: Spot): Person[] {
    const window = this.glass;
    const [w, d, low, high] = [9.5, 7, 3.4, 2.9];
    const back = -1.4 - d / 2;
    const y0 = 0.9;
    k.push(0, 0, back);
    if (g !== k) g.push(0, 0, back);
    block(k, STONE, w, low + y0 + 3, d, { y: -3 });
    k.add(BOX, WOOD, { y: y0 + low, sx: w + 0.24, sy: 0.2, sz: d + 0.24 });
    block(k, '#efe6d2', w, high, d, { y: y0 + low + 0.2 }, 'planks');
    const eaves = y0 + low + high + 0.2;
    gable(k, { of: 'clay', color: '#b4593c' }, { w, d, h: 3.2, y: eaves, trim: TRIM, wall: { of: 'planks', color: '#efe6d2' }, over: 0.5, eaves: 0.55 });
    const wall = (x: number, y: number, ry: number, draw: () => void) => onWall(k, g, x + Math.sin(ry) * (w / 2), y, Math.cos(ry) * (d / 2), ry, draw);
    const [ground, upper] = [y0 + 1.9, y0 + low + 1.75];
    for (const x of [-3.3, 3.3]) wall(x, ground, 0, () => pane(k, g, 1, 1.3, { window, head: 'lintel', shutters: '#3f6f8a' }));
    for (const x of [-3.2, 0, 3.2]) wall(x, upper, 0, () => pane(k, g, 1, 1.4, { window, shutters: '#3f6f8a', box: x ? '#d9486a' : undefined }));
    for (const y of [ground, upper]) wall(0, y, -Math.PI / 2, () => pane(k, g, 1, 1.3, { window, shutters: '#3f6f8a' }));
    wall(0, y0, Math.PI / 2, () => door(k, 1.5, 2.3, '#3f6f8a', STONE));
    // the hoist, in a hood under the ridge, with a sack on its way up
    k.push(w / 2 + 0.9, eaves + 0.2, 0, Math.PI / 2);
    k.add(BOX, '#efe6d2', { z: -0.3, sx: 1.9, sy: 1.6, sz: 1.9 });
    k.add(BOX, '#4d3828', { z: 0.63, y: 0.15, sx: 1.1, sy: 1.25, sz: 0.06 });
    k.pop();
    k.push(w / 2 + 0.6, 0, 0);
    gable(k, { of: 'clay', color: '#b4593c' }, { w: 2, d: 1.9, h: 1, y: eaves + 1.8, trim: TRIM, wall: '#efe6d2', over: 0.25, eaves: 0.25 });
    k.pop();
    k.tube(LINE, IRON, new THREE.Vector3(w / 2 + 1.75, eaves + 0.3, 0), new THREE.Vector3(w / 2 + 1.75, y0 + 3.6, 0), 0.05);
    const sack = (x: number, y: number, z: number, lean = 0) => {
      k.add(BLOB, '#e3d5b0', { x, y: y + 0.42, z, rz: lean, sx: 0.62, sy: 0.95, sz: 0.52 });
      k.add(cyl(6, 0.8), '#d2c299', { x: x - lean * 0.5, y: y + 0.8, z, sx: 0.2, sy: 0.2, sz: 0.2 });
    };
    sack(w / 2 + 1.75, y0 + 2.65, 0);
    k.pop();
    if (g !== k) g.pop();

    // the yard: sacks by the door, an old millstone against the wall, barrels
    const yard = (x: number, z: number) => land(x, z);
    const end = w / 2;
    for (const [x, z, lean] of [[end + 0.55, back + 1.7, 0.1], [end + 1.15, back + 1.9, -0.15], [end + 0.6, back + 2.4, 0]]) sack(x, yard(x, z), z, lean);
    for (const e of [0, 1]) k.add(cyl(16), e ? '#6f695e' : '#a8a08f', { x: end + 0.32 + e * 0.16, y: yard(end + 0.4, back - 2) + 0.75, z: back - 2, rz: Math.PI / 2 - 0.16, sx: e ? 0.3 : 1.6, sy: e ? 0.2 : 0.3, sz: e ? 0.3 : 1.6 });
    // steps up to the door
    for (let i = 0; i < 3; i++) block(k, '#b8ab8e', 2.6 - i * 0.8, 1.6, 2, { x: end + (2.6 - i * 0.8) / 2, y: y0 - 1.6 - (2 - i) * 0.24, z: back });

    // the wheel's stone piers, its axle, and the sluice that lets the water at it
    const hub = 1.75;
    k.add(CYL8, WOOD, { y: hub, z: -1.6, rx: Math.PI / 2, sx: 0.42, sy: 3.6, sz: 0.42 });
    block(k, STONE, 1.1, hub + 2.6, 0.7, { y: -3, z: 2.05 });
    block(k, '#d8ccb0', 1.3, 0.2, 0.9, { y: hub - 0.4, z: 2.05 });
    const gate = -down * (WHEEL_R + 1.6);
    for (const z of [-0.7, 2.2]) k.add(BOX, WOOD, { x: gate, y: -2, z, sx: 0.26, sy: 4.3, sz: 0.26 });
    k.add(BOX, WOOD, { x: gate, y: 2.1, z: 0.75, sx: 0.3, sy: 0.24, sz: 3.4 });
    face(k, { of: 'planks', color: '#8a6a4c' }, fitted(new THREE.BoxGeometry(0.12, 1.5, 2.7)), { x: gate, y: 0.65, z: 0.75 });
    k.add(CYL12, IRON, { x: gate, y: 2.62, z: 0.75, rx: Math.PI / 2, sx: 0.6, sy: 0.08, sz: 0.6 });
    // white water where the wheel throws it out
    const rand = rng(12);
    for (let i = 0; i < 16; i++) k.add(BLOB, i % 3 ? '#f4fafa' : '#d9ecee', { x: down * (WHEEL_R * 0.5 + rand() * 3.4), y: 0.02, z: 0.1 + rand() * 1.5, ry: rand() * 3, sx: 0.5 + rand() * 0.8, sy: 0.16, sz: 0.3 + rand() * 0.4 });

    // the wheel turns, so it's a thing of its own
    const wk = new Kit();
    const [dark, wet] = ['#5d4735', '#4a3a2e'];
    for (const z of [-0.55, 0.55]) {
      wk.add(new THREE.TorusGeometry(WHEEL_R - 0.2, 0.11, 4, 28), dark, { z });
      for (let i = 0; i < 4; i++) wk.add(SLAB, dark, { z, rz: (i / 4) * Math.PI, sx: (WHEEL_R - 0.2) * 2, sy: 0.16, sz: 0.1 });
    }
    const n = 20;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      wk.add(SLAB, i % 2 ? wet : '#6b5240', { x: Math.cos(a) * (WHEEL_R - 0.25), y: Math.sin(a) * (WHEEL_R - 0.25), rz: a, sx: 0.62, sy: 0.07, sz: 1.3 });
    }
    wk.add(CYL12, IRON, { z: -0.7, rx: Math.PI / 2, sx: 0.75, sy: 1.4, sz: 0.75 });
    const m = wk.build(this.solid)!;
    m.castShadow = m.receiveShadow = !this.o.low;
    this.wheel.position.copy(place(0, hub, 0.75));
    const ahead = place(0, hub, 1.75);
    this.wheel.rotation.y = Math.atan2(ahead.x - this.wheel.position.x, ahead.z - this.wheel.position.z);
    this.wheel.scale.setScalar(SIZE.mill);
    this.wheel.add(moves(m));
    this.group.add(this.wheel);
    this.turns = down;

    const stand = (x: number, z: number, turn: number, more: Partial<Person> = {}) => someone(x, land(x, z), z, turn, more);
    // the miller, white with flour, and someone come for a sack
    return [stand(end + 3, back + 2, 0.5, { shirt: '#f6f1e4', does: 'cheer' }), stand(end + 4.2, back + 1.6, -0.9), stand(-end - 2.2, -2.6, 0.2, { size: 0.62, does: 'jump' })];
  }

  /** `x`, `z` is where the rider is */
  update(time: number, x: number, z: number) {
    // the river pushes the paddles in it along
    this.wheel.children[0].rotation.z = time * 0.55 * this.turns;
    for (const f of this.folk) f.update(time, x, z);
  }
}

interface Spot {
  /** which way the river runs there: toward its +x or its -x */
  down: 1 | -1;
  /** a point of the frame in the world */
  place: (x: number, y: number, z: number) => THREE.Vector3;
  /** how high the ground is there, over the water */
  land: (x: number, z: number) => number;
  someone: (x: number, y: number, z: number, turn: number, more?: Partial<Person>) => Person;
}

/** a boat's hull 1 × 1 × 1 on y = 0, with a pointed bow at +x and a round stern */
const HULL = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.44, -0.5);
  s.lineTo(0.36, -0.5);
  s.quadraticCurveTo(0.45, -0.42, 0.5, 0);
  s.quadraticCurveTo(0.45, 0.42, 0.36, 0.5);
  s.lineTo(-0.44, 0.5);
  s.quadraticCurveTo(-0.5, 0.4, -0.5, 0);
  s.quadraticCurveTo(-0.5, -0.4, -0.44, -0.5);
  return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 5 }).rotateX(-Math.PI / 2);
})();

/** A little stage of boards out over the water, with someone fishing from it under a green umbrella. */
function stage(k: Kit, rand: () => number, { land, someone }: Spot): Person[] {
  const up = 0.62;
  const [from, to] = [-2.4, 2.2];
  face(k, { of: 'planks', color: '#a08462' }, fitted(new THREE.BoxGeometry(2.3, 0.12, to - from)), { y: up, z: (from + to) / 2 });
  for (const x of [-1, 1]) for (const z of [-0.2, 2]) k.add(BOX, WOOD, { x, y: -2.4, z, sx: 0.17, sy: 3.4 + (z > 1 ? 0.35 : 0), sz: 0.17 });
  const deck = up + 0.06;
  // their box, a bucket, and the net hung in the water
  k.add(BOX, '#3f6f5a', { x: 0.75, y: deck, z: 0.7, sx: 0.55, sy: 0.32, sz: 0.4 });
  k.add(cyl(10, 0.58), '#c8452f', { x: -0.8, y: deck, z: 1.1, sx: 0.34, sy: 0.32, sz: 0.34 });
  k.tube(CYL8, '#4f6f5a', new THREE.Vector3(1.05, deck, 1.7), new THREE.Vector3(1.35, -0.4, 2.3), 0.34);
  // the rod, its line and the float
  const [hand, tip, float] = [new THREE.Vector3(0.28, deck + 0.75, 1.2), new THREE.Vector3(1, deck + 2.5, 5.2), new THREE.Vector3(1.3 + rand(), 0.05, 6.4)];
  k.tube(LINE, '#2b2e36', hand, tip, 0.05);
  k.tube(LINE, '#e9ede8', tip, float, 0.02);
  k.add(BLOB, '#d9382c', { x: float.x, y: 0.06, z: float.z, sx: 0.16, sy: 0.22, sz: 0.16 });
  // the umbrella leans back behind them, its pole in the bank
  const [ux, uz] = [-0.9, -1];
  k.push(ux, Math.max(deck, land(ux, uz)), uz, 0.35, -0.22);
  k.add(CYL8, '#c9ced3', { y: -0.3, sx: 0.05, sy: 2.6, sz: 0.05 });
  k.add(new THREE.ConeGeometry(0.5, 1, 10, 1, true).translate(0, 0.5, 0), (x, _y, z) => (Math.floor((Math.atan2(x, z) / Math.PI + 1) * 5) % 2 ? '#3f7a4a' : '#4c8c57'), { y: 1.7, sx: 2.6, sy: 0.75, sz: 2.6 });
  k.pop();
  return [someone(0.1, deck, 0.55, 0.15, { pose: 'sit', shirt: pick(rand, ['#6a7f4a', '#c8743a', '#4f6f9a']) })];
}
