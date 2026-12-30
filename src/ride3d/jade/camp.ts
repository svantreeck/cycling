/** The ninjas' training camp in the pines: a dark hall on a court of worn slabs, a lookout tower, posts to leap between, and stars thrown at targets across the road. */
import * as THREE from 'three/webgpu';
import type { Facing } from '../coverings';
import type { Person } from '../folk';
import { BLOB, BOX, CONE4, cyl, CYL12, CYL8, Kit, pick, rng, shade, SLAB, type Col } from '../kit';
import { boulder } from '../rocks';
import { moves } from '../scenery';
import { smooth } from '../terrain';
import { block, face, fitted } from '../walls';
import { WATCHERS } from './land';
import { banner, DARK_WOOD, eaves, gardenPine, hall, paperLantern } from './parts';
import { kits, yard, type JadeStage, type Move } from './stage';

const BLACK_TILES = { of: 'clay', color: '#343a44' } as const;
const LOG = cyl(7);
const LOGS = ['#6b4c38', '#7a5842', '#5f4332'];
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The court lies this far over the ground leveled for the camp, which isn't quite level as it's drawn, by the road (m). */
export const FLOOR_M = 0.26;
/** half as wide, from under the hall's platform to where it ends before the gate, its corners there cut off by so much; and the way in is half this wide, to here (m) */
export const COURT = { half: 32, back: -12.6, front: 21, cut: 3.5 };
export const WAY_IN = { half: 3.4, to: 29.2 };
/** the front of the hall, where most of them go */
const HALL = { x: -14, z: -19 };
const SLABS: Facing = { of: 'flags', color: '#a8a092' };
const CURB = '#7d776c';
/** its slabs are this many times as big as a temple's, and their color changes a little from one piece of it to the next, of so many (m): two rows of them, and two slabs */
const SLAB_SIZE = 1.6;
const PIECE = { x: 4.27, z: 3.2 };
/** beds of sand to land in, this far over the court (m) */
const SAND_M = 0.1;
const SAND = '#cfbb92';
const BEDS: [x0: number, x1: number, z0: number, z1: number][] = [[-32 + 1.4, -12, 12, 18.8], [3.4, 20.8, 12.4, 19.3], [21.6, 30.4, 6.6, 11.4]];

/** The court they train on, and the way in from the gate, with a curb round it all that holds it up where the ground falls away. */
function court(k: Kit) {
  const rand = rng(1603);
  const { half, back, front, cut } = COURT;
  const wideAt = (z: number) => Math.min(half, half - (z - front + cut));
  /** by the way between the gate and the hall it's worn pale, by its edges there's moss */
  const tone = (x: number, z: number) => {
    const t = Math.min(1, Math.max(0, (z - HALL.z) / (front - HALL.z)));
    const worn = Math.exp(-(((x - HALL.x * (1 - t)) / 5) ** 2));
    const mossy = 1 - smooth(Math.min(wideAt(z) - Math.abs(x), front - z) / 6);
    return shade(SLABS.color, 0.95 + rand() * 0.07 + worn * 0.1).lerp(MOSS, mossy * (0.15 + rand() * 0.3));
  };
  /** a piece of it, from z0 to z1, its corners at x */
  const slabs = (z0: number, z1: number, [a0, b0, a1, b1]: [number, number, number, number]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([a0, 0, z0, a1, 0, z1, b0, 0, z0, b0, 0, z0, a1, 0, z1, b1, 0, z1].map((n) => n / SLAB_SIZE), 3));
    const [x, z] = [(a0 + b0 + a1 + b1) / 4, (z0 + z1) / 2];
    face(k, { of: SLABS.of, color: tone(x, z) }, fitted(g).scale(SLAB_SIZE, SLAB_SIZE, SLAB_SIZE));
  };
  const rows = [back];
  for (let z = back + PIECE.z; z < front - cut - 1; z += PIECE.z) rows.push(z);
  rows.push(front - cut, front);
  const cols = Math.round((half * 2) / PIECE.x);
  for (let j = 1; j < rows.length; j++) {
    const [z0, z1] = [rows[j - 1], rows[j]];
    const at = (i: number, z: number) => (-1 + (2 * i) / cols) * wideAt(z);
    for (let i = 0; i < cols; i++) slabs(z0, z1, [at(i, z0), at(i + 1, z0), at(i, z1), at(i + 1, z1)]);
  }
  const { half: way, to } = WAY_IN;
  for (let j = 0; j < 3; j++) {
    const [z0, z1] = [0, 1].map((n) => front + ((to - front) * (j + n)) / 3);
    for (const s of [0, 1]) slabs(z0, z1, [-way + s * way, s * way, -way + s * way, s * way]);
  }

  // the curb, down one side of the way in and round to the back
  for (const s of [-1, 1]) {
    const round = [[way, to], [way, front], [half - cut, front], [half, front - cut], [half, back], [s > 0 ? HALL.x + 12 : -HALL.x + 12, back]];
    for (let i = 1; i < round.length; i++) {
      const [[ax, az], [bx, bz]] = [round[i - 1], round[i]];
      const [ex, ez] = [(bx - ax) * s, bz - az];
      block(k, CURB, Math.hypot(ex, ez) + 0.4, 1.9, 0.5, { x: (s * (ax + bx)) / 2, y: -1.78, z: (az + bz) / 2, ry: Math.atan2(-ez, ex) });
    }
  }
  // and a step at the gate
  block(k, CURB, way * 2, 1.5, 0.5, { y: -1.49, z: to });

  for (const [x0, x1, z0, z1] of BEDS) {
    const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
    block(k, SAND, w, SAND_M + 0.2, d, { x, y: -0.2, z }, 'plaster');
    for (const s of [-1, 1]) {
      k.add(BOX, LOGS[2], { x, y: -0.1, z: z + (s * d) / 2, sx: w + 0.32, sy: 0.3, sz: 0.32 });
      k.add(BOX, LOGS[2], { x: x + (s * w) / 2, y: -0.1, z, sx: 0.32, sy: 0.299, sz: d });
    }
  }
}
const MOSS = new THREE.Color('#7f8a5c');

/** a man of straw on a post */
function dummy(k: Kit, x: number, z: number, ry: number) {
  k.push(x, 0, z, ry);
  k.add(LOG, LOGS[0], { y: -0.4, sx: 0.18, sy: 1.5, sz: 0.18 });
  k.add(CYL12, '#dcb95f', { y: 0.65, sx: 0.62, sy: 1, sz: 0.5 });
  k.add(BLOB, '#e6c876', { y: 1.95, sx: 0.5, sy: 0.54, sz: 0.5 });
  k.tube(LOG, '#cfa94e', v(-0.85, 1.42, 0), v(0.85, 1.42, 0), 0.24);
  for (const y of [0.8, 1.15, 1.5]) k.add(CYL12, '#8a3b2f', { y, sx: 0.65, sy: 0.06, sz: 0.53 });
  k.pop();
}

/** a round target on legs, its face to +z; the middle of it is 1.5 m up */
function target(k: Kit, x: number, y: number, z: number, ry: number) {
  k.push(x, y, z, ry);
  for (const s of [-1, 1]) k.tube(LOG, LOGS[1], v(s * 0.75, -0.4, 0.15), v(s * 0.35, 2.3, -0.12), 0.12);
  k.tube(LOG, LOGS[1], v(0, -0.4, -1), v(0, 1.9, -0.15), 0.12);
  for (const [r, c] of [[0.92, '#dcc07a'], [0.7, '#b8382c'], [0.46, '#f3ecdc'], [0.2, '#b8382c']] as const) k.add(CYL12, c, { y: 1.5, z: 0.03 + (0.92 - r) * 0.06, rx: Math.PI / 2, sx: r * 2, sy: 0.06, sz: r * 2 });
  k.pop();
}

export function buildCamp(stage: JadeStage): Move {
  const { dusk, low } = stage.o;
  const at = yard(stage, 'camp', FLOOR_M);
  const rand = rng(1601);
  const [w, d] = [at.along - 2, at.deep - 2];
  const people: Person[] = [];
  const ninja = (x: number, z: number, up: number, a: number, more: Partial<Person> = {}) => people.push({ ...at.at(x, z, up), ry: at.turn(a), wears: 'ninja', shirt: '#262a35', ...more });

  /** how high the ground is there, for what stands beside the court */
  const ground = (x: number, z: number) => {
    const p = at.at(x, z);
    return stage.o.ground(p.x, p.z) - at.y;
  };

  const floor = kits(stage);
  floor.in(at, at.ry, () => court(floor.k));
  floor.done();

  const set = kits(stage);
  const top = 3.9 + 0.9;
  set.in(at.at(HALL.x, HALL.z), at.ry, () => {
    hall(set.k, set.g, { w: 24, d: 12, h: 3.9, rise: 5, over: 1.7, base: 0.9, roof: BLACK_TILES, wall: '#5a4234', wood: '#33262a', bays: 5, dusk });
  });
  set.in(at, at.ry, () => {
    const { k, g } = set;
    // sharpened logs round the back and the sides, and a gate toward the road
    const stake = (x: number, z: number) => {
      const h = 3 + rand() * 0.5;
      const y = ground(x, z) - 0.5;
      k.add(LOG, pick(rand, LOGS), { x, y, z, sx: 0.52, sy: h, sz: 0.52 });
      k.add(CONE8, '#a58763', { x, y: y + h, z, sx: 0.52, sy: 0.5, sz: 0.52 });
    };
    for (let x = -w; x <= w; x += 0.62) stake(x, -d);
    for (let z = -d; z <= d - 4; z += 0.62) for (const s of [-1, 1]) stake(s * w, z);
    for (const s of [-1, 1]) {
      k.add(LOG, '#3a2a26', { x: s * 4.2, y: -1, z: d, sx: 0.6, sy: 6.5, sz: 0.6 });
      paperLantern(k, g, dusk, s * 3.1, 4.6, d, 1.1);
      k.push(s * 6.4, ground(s * 6.4, d), d);
      banner(k, 5.6, '#262a35', '#e6463a');
      k.pop();
    }
    k.tube(LOG, '#3a2a26', v(-5.6, 5.1, d), v(5.6, 5.1, d), 0.5);
    k.add(SLAB, '#262a35', { y: 4.1, z: d + 0.05, sx: 3.4, sy: 1.1, sz: 0.1 });
    // a throwing star for a sign
    for (let i = 0; i < 4; i++) k.add(SLAB, '#c9d1d7', { x: Math.sin((i * Math.PI) / 2) * 0.22, y: 4.1 + Math.cos((i * Math.PI) / 2) * 0.22, z: d + 0.12, rz: Math.PI / 4 - (i * Math.PI) / 2, sx: 0.28, sy: 0.28, sz: 0.04 });

    // the lookout tower
    const [tx, tz] = [w - 7, -d + 8];
    for (const x of [-2, 2]) for (const z of [-2, 2]) k.tube(LOG, LOGS[0], v(tx + x * 1.25, -0.5, tz + z * 1.25), v(tx + x, 10, tz + z), 0.42);
    for (const y of [2.5, 5]) for (const s of [-1, 1]) {
      k.tube(LOG, LOGS[1], v(tx - 2.3, y, tz + s * 2.3), v(tx + 2.2, y + 2.3, tz + s * 2.2), 0.2);
      k.tube(LOG, LOGS[1], v(tx + s * 2.3, y, tz + 2.3), v(tx + s * 2.2, y + 2.3, tz - 2.2), 0.2);
    }
    k.add(BOX, '#7a5842', { x: tx, y: 7.4, z: tz, sx: 5.4, sy: 0.3, sz: 5.4 });
    for (const s of [-1, 1]) {
      k.add(SLAB, '#6b4c38', { x: tx, y: 8.4, z: tz + s * 2.6, sx: 5.4, sy: 0.7, sz: 0.1 });
      k.add(SLAB, '#6b4c38', { x: tx + s * 2.6, y: 8.4, z: tz, sx: 0.1, sy: 0.7, sz: 5.4 });
    }
    k.push(tx, 0, tz);
    eaves(k, BLACK_TILES, { w: 7.4, d: 7.4, top: [0.5, 0.5], h: 2.6, y: 10 });
    k.pop();
    for (let i = 0; i < 12; i++) k.add(SLAB, LOGS[2], { x: tx, y: 0.3 + i * 0.6, z: tz + 2.95 - i * 0.03, sx: 1, sy: 0.08, sz: 0.08 });
    for (const s of [-1, 1]) k.tube(LOG, LOGS[2], v(tx + s * 0.5, -0.4, tz + 3), v(tx + s * 0.5, 7.6, tz + 2.65), 0.1);
    ninja(tx, tz + 1.4, 7.7, 0);
    // stones to step on, from the court to its ladder
    for (let i = 0; i < 3; i++) {
      const [x, z] = [31.4 + i * 1.1, -13.8 - i * 0.9];
      k.add(CYL8, CURB, { x, y: ground(x, z) - 0.1, z, ry: i, sx: 0.95, sy: 0.18, sz: 0.75 });
    }

    // posts of all heights, to leap from one to the next
    [[6, 14, 1.2], [8.6, 16.5, 1.9], [11.4, 14.4, 2.6], [13.6, 17.4, 1.7], [16.4, 15, 2.3], [19, 17.6, 1.4], [5.2, 18.6, 0.8]].forEach(([x, z, h], i) => {
      k.add(LOG, pick(rand, LOGS), { x, y: -0.5, z, sx: 0.85, sy: h + 0.5, sz: 0.85 });
      k.add(CYL8, '#c9a878', { x, y: h, z, sx: 0.8, sy: 0.04, sz: 0.8 });
      if (i % 2 === 0) ninja(x, z, h + 0.08, i * 1.3, { does: 'jump' });
    });
    // a frame with ropes, one of them climbed
    const [fx, fz] = [26, 9];
    for (const s of [-1, 1]) k.add(LOG, LOGS[0], { x: fx + s * 4, y: -0.5, z: fz, sx: 0.42, sy: 6.6, sz: 0.42 });
    k.tube(LOG, LOGS[1], v(fx - 4.6, 6, fz), v(fx + 4.6, 6, fz), 0.4);
    for (const x of [-2.4, 0, 2.4]) for (let i = 0; i < 6; i++) {
      k.add(LOG, '#d8c08a', { x: fx + x, y: 0.4 + i * 0.93, z: fz, sx: 0.09, sy: 0.94, sz: 0.09 });
      k.add(BLOB, '#c9ab6a', { x: fx + x, y: 0.5 + i * 0.93, z: fz, sx: 0.2, sy: 0.2, sz: 0.2 });
    }
    ninja(fx, fz + 0.45, 2.6, Math.PI);
    ninja(fx - 2.4, fz + 0.45, 0.9, Math.PI);

    // men of straw, and those who fight them
    for (let i = 0; i < 4; i++) {
      const [x, z] = [-30 + i * 5.2, 14 + (i % 2) * 2];
      dummy(k, x, z, 0.3 * (i - 1.5));
      ninja(x + 0.4, z + 1.7, SAND_M, Math.PI, { does: i % 2 ? undefined : 'jump' });
    }
    // swords and staffs in a rack
    for (const s of [-1, 1]) k.add(BOX, DARK_WOOD, { x: -5 + s * 1.7, y: -0.3, z: -1.5, sx: 0.14, sy: 2, sz: 0.5 });
    for (const y of [0.6, 1.4]) k.add(SLAB, DARK_WOOD, { x: -5, y, z: -1.5, sx: 3.4, sy: 0.1, sz: 0.4 });
    for (let i = 0; i < 7; i++) {
      k.tube(LOG, i % 2 ? '#a8322a' : '#23222a', v(-6.3 + i * 0.44, 0, -1.1), v(-6.3 + i * 0.44, 2.2 - (i % 3) * 0.4, -1.5), 0.09);
    }
    for (const [x, z, s] of [[-37, 20, 8], [36, 20, 7], [-38, -8, 9]]) gardenPine(k, rand, x, ground(x, z), z, s);
  });
  set.done();

  // on the roof: one along the ridge, two on the slopes, and one upside down's friend at the corner
  const ridge = top + 5 + 0.35;
  ninja(HALL.x - 6, HALL.z, ridge, 0, { to: at.at(HALL.x + 6, HALL.z, ridge), speed: 2.6 });
  ninja(HALL.x - 4, HALL.z + 3.7, top + 2.15, 0.2);
  ninja(HALL.x + 5, HALL.z + 4.4, top + 1.75, -0.3);
  // the class, in rows before their teacher
  for (let row = 0; row < 3; row++) for (let i = 0; i < (low ? 3 : 5); i++) ninja(-24 + i * 2.6, -1 + row * 2.4, 0, Math.PI, { does: 'jump', phase: 0, speed: 1 });
  people.push({ ...at.at(-18.8, -5), ry: at.turn(0), wears: 'samurai', shirt: '#4a4038' });
  // those who think nobody sees them, by the gate and among the trees
  for (const [x, z] of [[-9.5, d + 1.6], [9.8, d + 2.4], [w + 3, 12], [-w - 3, 16]]) ninja(x, z, ground(x, z), 0);
  for (const [x, z, x1] of [[28, 20.1, 12], [-6, 6, 14]]) ninja(x, z, 0, 0, { to: at.at(x1, z), speed: 3.4 });
  stage.people(people, 1602);

  return throwing(stage);
}
const CONE8 = new THREE.ConeGeometry(0.5, 1, 7).translate(0, 0.5, 0);

const THROWERS = 5;
/** Across the road stars fly from a row of ninjas to a row of targets, away from the road. */
function throwing(stage: JadeStage): Move {
  const { low, dusk } = stage.o;
  const at = yard(stage, 'range');
  const set = kits(stage);
  const people: Person[] = [];
  const lanes = Array.from({ length: THROWERS }, (_, i) => -14 + i * 7);
  const FROM = 9;
  const TO = -13;
  set.in(at, at.ry, () => {
    const { k, g } = set;
    for (const x of lanes) {
      target(k, x, 0, TO, 0);
      people.push({ ...at.at(x, FROM, 0.07), ry: at.turn(Math.PI), wears: 'ninja', shirt: '#262a35' });
      // those that hit
      for (let i = 0; i < 3; i++) star(k, x + Math.cos(i * 2.2 + x) * 0.35, 1.5 + Math.sin(i * 2.2 + x) * 0.35, TO + 0.16, 0.24);
    }
    for (let i = 0; i < 3; i++) {
      k.push(-22 + i * 1.2, 0, FROM - 2 - i * 5, Math.PI / 2);
      banner(k, 4.8, i % 2 ? '#a8322a' : '#262a35');
      k.pop();
    }
    for (const s of [-1, 1]) {
      k.add(LOG, LOGS[0], { x: s * 19, y: -0.5, z: FROM + 1, sx: 0.24, sy: 3, sz: 0.24 });
      paperLantern(k, g, dusk, s * 19, 2.9, FROM + 1.3, 0.9);
    }
    for (let x = -18; x < 18; x += 3) k.add(LOG, LOGS[1], { x, y: 0.25, z: FROM - 1.2, rz: -Math.PI / 2, sx: 0.24, sy: 3, sz: 0.24 });
  });
  people.push({ ...at.at(18.4, 5), ry: at.turn(-2), wears: 'retainer', shirt: '#4a4038' });
  set.done();
  stage.people(people, 1612);

  const one = new Kit();
  star(one, 0, 0, 0, 0.42);
  const stars = moves(new THREE.InstancedMesh(one.build(stage.solid)!.geometry, stage.solid, THROWERS));
  stars.frustumCulled = false;
  stage.group.add(stars);
  const [m, q, e, s] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Vector3()];
  const p = new THREE.Vector3();
  const fly = (t: number) => {
    lanes.forEach((x, i) => {
      // each throws in turn
      const u = ((t * 0.75 + i * 0.37) % 1) / 0.42;
      const spot = at.at(x, FROM - 0.6 + (TO + 0.3 - FROM + 0.6) * Math.min(1, u), 1.1 + Math.sin(Math.min(1, u) * Math.PI) * 0.7 + Math.min(1, u) * 0.4);
      const size = u < 1 ? 1 : 0;
      stars.setMatrixAt(i, m.compose(p.set(spot.x, spot.y, spot.z), q.setFromEuler(e.set(Math.PI / 2 - 0.2, at.ry, t * 24)), s.setScalar(size)));
    });
    stars.instanceMatrix.needsUpdate = true;
  };
  fly(0);
  return (time, x, z) => {
    stars.visible = !low && Math.hypot(at.x - x, at.z - z) < 200;
    if (stars.visible) fly(time);
  };
}

/** a throwing star, flat in x and y */
function star(k: Kit, x: number, y: number, z: number, size: number, color: Col = '#aeb8c0') {
  for (let i = 0; i < 4; i++) k.add(CONE4, color, { x: x + Math.sin((i * Math.PI) / 2) * size * 0.1, y: y + Math.cos((i * Math.PI) / 2) * size * 0.1, z, rz: (-i * Math.PI) / 2, sx: size * 0.32, sy: size * 0.5, sz: 0.03 });
}

/** Ninjas among the pines on the way to their camp: behind rocks and logs, and on the stumps of trees. */
export function buildWatchers(stage: JadeStage) {
  const rand = rng(1801);
  const set = kits(stage);
  const people: Person[] = [];
  const { jade, ground } = stage.o;
  jade.watchers.forEach((p, i) => {
    const road = jade.beside(WATCHERS[i][0] - 14, 0);
    // toward whoever's coming
    const ry = Math.atan2(road.x - p.x, road.z - p.z);
    const [fx, fz] = [Math.sin(ry), Math.cos(ry)];
    const y = ground(p.x, p.z);
    const s = 1.5 + rand() * 0.4;
    const ninja = (ahead: number, aside: number, up: number, more: Partial<Person> = {}) => people.push({ x: p.x + fx * ahead + fz * aside, y: y + up, z: p.z + fz * ahead - fx * aside, ry, wears: 'ninja', shirt: '#2a2d38', ...more });
    set.in({ x: p.x, y, z: p.z }, ry, () => {
      const { k } = set;
      if (i % 3 === 0) {
        // peeping out from behind a rock
        boulder(k, '#8d8a82', { y: 0.35, sx: s * 1.5, sy: s * 0.85, sz: s }, 0.25);
        ninja(-1.5, 0.75, 0);
      } else if (i % 3 === 1) {
        // on a tree stump, on guard
        k.add(CYL12, '#6b4a33', { y: -0.4, sx: 1.7, sy: 1.5, sz: 1.7 });
        k.add(CYL12, '#c9a878', { y: 1.1, sx: 1.5, sy: 0.03, sz: 1.5 });
        ninja(0, 0, 1.13);
      } else {
        // two of them, one keeping lookout while the other hides behind a log
        k.add(CYL12, '#5f4330', { x: 1.7, y: 0.4, rz: Math.PI / 2, sx: 0.95, sy: 3.4, sz: 0.95 });
        for (const e of [-1, 1]) k.add(CYL12, '#c9a878', { x: e * 1.71 + (e > 0 ? 0.01 : 0), y: 0.4, rz: Math.PI / 2, sx: 0.8, sy: 0.03, sz: 0.8 });
        ninja(-1.1, -0.6, 0);
        ninja(-1.2, 0.8, 0, { size: 0.9 });
      }
    });
  });
  // and three who dash across the road, well before the rider gets there
  for (let i = 0; i < 3; i++) {
    const [d, l] = [4060 + i * 1.7, 9.5 + i * 0.8];
    const [a, b] = [jade.beside(d, -l), jade.beside(d + 3, l)];
    // the road and its verges are higher than the land
    const ups = Array.from({ length: 25 }, (_, n) => {
      const f = n / 24;
      const h = ground(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f);
      return Math.max(h, stage.o.terrain.vergeAt(d + 3 * f, (2 * f - 1) * l));
    });
    people.push({ ...a, y: ups[0], ry: Math.atan2(b.x - a.x, b.z - a.z), over: { ...b, y: ups[24], from: 85 - i * 5, long: 30 }, ups, wears: 'ninja', shirt: '#2a2d38' });
  }
  set.done();
  stage.people(people, 1802);
}
