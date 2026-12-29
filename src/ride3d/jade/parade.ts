/** The dragon that dances on the square: one long costume over a row of dancers, with drums, a crowd and fireworks. */
import * as THREE from 'three/webgpu';
import type { Person } from '../folk';
import { BLOB, BOX, CONE4, CONE8, cyl, CYL12, Kit, pick, rng, shade, SLAB } from '../kit';
import { asLight } from '../lights';
import { moves } from '../scenery';
import { TALL_M, Weebles } from '../weeble';
import { banner, DARK_WOOD, GOLD, paperLantern, RED, taiko } from './parts';
import { kits, yard, type JadeStage, type Move } from './stage';
import { PLAZA } from './street';

const UP_M = 0.19;
/** The way it dances, close behind the lanterns' posts, where riders see it best: once round this oval along the road, winding in and out by a share of it (m) */
export const DANCE = { x: (PLAZA.x0 + PLAZA.x1) / 2, z: -19, along: 17, deep: 7.2, wind: 0.14, waves: 5 };
/** the stage for the drums, behind the dance */
const DRUMS = { x: DANCE.x + 4, z: -36.5 };
const SPEED = 1.7;
/** its body is so many hoops, this far apart, over a dancer for every third one (m) */
const HOOPS = 34;
const HOOP_M = 0.62;
const EVERY = 3;
/** how close you have to be for it to move, and for the fireworks (m) */
const DANCE_M = 420;
const FIRE_M = 1500;

const SCALES = '#d8362a';

/** a hoop of its body: a barrel open below, with a fin along its back and gold at its hem */
function hoop() {
  const k = new Kit();
  const shell = new THREE.CylinderGeometry(0.62, 0.66, HOOP_M * 1.25, 9, 1, true, -Math.PI * 0.66, Math.PI * 1.32).rotateX(Math.PI / 2);
  k.add(shell, (x, y) => (y > 0.42 ? '#f2b632' : Math.abs(x) > 0.5 && y < -0.1 ? '#f2c63e' : SCALES));
  k.add(CONE4, '#35a06b', { y: 0.55, sx: 0.09, sy: 0.42, sz: 0.62 });
  for (const s of [-1, 1]) k.add(SLAB, '#35a06b', { x: s * 0.55, y: -0.36, rz: s * 0.2, sx: 0.04, sy: 0.3, sz: 0.4 });
  return k;
}

/** its head, looking to +z, held up by the first dancer */
function head() {
  const k = new Kit();
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  k.add(BLOB, SCALES, { y: 0.1, sx: 1.5, sy: 1.25, sz: 1.6 });
  // the jaws, open
  k.add(BLOB, SCALES, { y: 0.1, z: 0.95, sx: 1.15, sy: 0.62, sz: 1.25 });
  k.add(BLOB, '#a8261c', { y: -0.36, z: 0.72, rx: 0.3, sx: 0.98, sy: 0.32, sz: 1.2 });
  k.add(BLOB, '#f2a7a0', { y: -0.24, z: 0.95, rx: 0.3, sx: 0.45, sy: 0.14, sz: 1 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) k.add(CONE4, '#fffaf0', { x: s * (0.2 + (i % 2) * 0.16), y: -0.06, z: 1.42 - i * 0.18, rx: Math.PI, sx: 0.1, sy: 0.18, sz: 0.1 });
    // eyes that bulge, under gold brows
    k.add(BLOB, '#fffaf0', { x: s * 0.42, y: 0.55, z: 0.5, sx: 0.46, sy: 0.46, sz: 0.4 });
    k.add(BLOB, '#1d1a1c', { x: s * 0.45, y: 0.57, z: 0.68, sx: 0.2, sy: 0.24, sz: 0.12 });
    k.add(SLAB, '#f2b632', { x: s * 0.42, y: 0.83, z: 0.5, rz: s * 0.35, sx: 0.58, sy: 0.12, sz: 0.3 });
    k.add(BLOB, '#f2b632', { x: s * 0.24, y: 0.42, z: 1.4, sx: 0.26, sy: 0.22, sz: 0.24 });
    // horns that branch, ears and whiskers
    k.tube(HORN, '#f3dc9a', v(s * 0.3, 0.65, 0), v(s * 0.55, 1.35, -0.45), 0.17);
    k.tube(HORN, '#f3dc9a', v(s * 0.43, 1, -0.22), v(s * 0.8, 1.32, -0.2), 0.11);
    k.add(CONE4, '#35a06b', { x: s * 0.72, y: 0.35, z: -0.05, rz: -s * 1.2, sx: 0.36, sy: 0.55, sz: 0.12 });
    k.tube(HORN, '#f2b632', v(s * 0.45, 0.1, 1.35), v(s * 1.05, 0.35, 1.7), 0.06);
    k.tube(HORN, '#f2b632', v(s * 1.05, 0.35, 1.7), v(s * 1.3, -0.1, 1.5), 0.045);
  }
  // a mane, and a beard
  for (let i = 0; i < 11; i++) {
    const a = ((i - 5) / 5) * 1.9;
    k.add(CONE8, i % 2 ? '#35a06b' : '#f2b632', { x: Math.sin(a) * 0.62, y: 0.1 + Math.cos(a) * 0.55, z: -0.5, rz: -a, rx: -0.5, sx: 0.32, sy: 0.85, sz: 0.24 });
  }
  for (const x of [-0.2, 0, 0.2]) k.add(CONE8, '#fffaf0', { x, y: -0.45, z: 1.1, rx: Math.PI - 0.3, sx: 0.14, sy: 0.5, sz: 0.1 });
  return k;
}
const HORN = cyl(6, 0.32);

/** Where on the street (x, z) one is `s` meters along the dance, as it runs round and round. */
export function danceWay() {
  const { x, z, along, deep, wind, waves } = DANCE;
  // points close together on the oval, and how far along it each one is
  const N = 720;
  const points: [number, number][] = [];
  const far = [0];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 1 + wind * Math.sin(a * waves);
    points.push([x + Math.sin(a) * along * r, z + Math.cos(a) * deep * r]);
    if (i) far.push(far[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const long = far[N];
  return (s: number): [number, number] => {
    const on = ((s % long) + long) % long;
    let i = Math.min(N - 1, Math.floor((on / long) * N));
    while (i > 0 && far[i] > on) i--;
    while (i < N - 1 && far[i + 1] < on) i++;
    const u = (on - far[i]) / (far[i + 1] - far[i]);
    const [a, b] = [points[i], points[i + 1]];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  };
}

export function buildParade(stage: JadeStage): Move {
  const { dusk, low } = stage.o;
  const at = yard(stage, 'street');
  const rand = rng(1301);

  const set = kits(stage);
  set.in(at, at.ry, () => {
    const { k, g } = set;
    // a stage for the drums at the back, hung with lanterns
    const [x, z] = [DRUMS.x, DRUMS.z];
    k.add(BOX, '#8a5f42', { x, y: 0, z, sx: 17, sy: 1.15, sz: 6 });
    k.add(BOX, RED, { x, y: 0.95, z: z + 3, sx: 17.2, sy: 0.24, sz: 0.2 });
    for (const [dx, r] of [[-5.4, 0.85], [0, 1.25], [5.4, 0.85]]) taiko(k, x + dx, 1.15, z, 0, r);
    for (const e of [-1, 1]) {
      k.add(CYL12, RED, { x: x + e * 8.1, y: 1.1, z: z - 2.6, sx: 0.36, sy: 5.2, sz: 0.36 });
      for (const f of [0, 1]) {
        k.push(x + e * (10.5 + f * 3), 0, z + 1);
        banner(k, 6.2, f ? '#2f4f7f' : RED);
        k.pop();
      }
    }
    k.add(SLAB, RED, { x, y: 6.1, z: z - 2.6, sx: 17.4, sy: 0.4, sz: 0.4 });
    k.add(SLAB, '#f3ecdc', { x, y: 4.6, z: z - 2.75, sx: 15.6, sy: 2.6, sz: 0.06 });
    k.add(CYL12, RED, { x, y: 4.6, z: z - 2.72, rx: Math.PI / 2, sx: 1.9, sy: 0.06, sz: 1.9 });
    for (let i = 0; i < 8; i++) paperLantern(k, g, dusk, x - 7 + i * 2, 5.9, z - 2.3, 1.05, i % 2 ? undefined : dusk ? '#ffc35e' : '#f0c25a');
    // something to eat, round the edge
    for (const [sx, color] of [[PLAZA.x1 - 5, '#a8322a'], [PLAZA.x1 - 12, '#2f4f7f'], [PLAZA.x0 + 25, '#3f6b52']] as const) {
      k.push(sx, UP_M, PLAZA.z + 5);
      for (const px of [-1.5, 1.5]) for (const pz of [-0.8, 0.8]) k.add(BOX, DARK_WOOD, { x: px, z: pz, sx: 0.12, sy: 2.7, sz: 0.12 });
      k.add(BOX, '#a07c58', { z: 0.5, sx: 3.2, sy: 1, sz: 0.7 });
      for (let i = 0; i < 9; i++) k.add(SLAB, i % 2 ? '#f6f1e4' : color, { x: (i - 4) * 0.4, y: 2.78, rx: 0.16, sx: 0.4, sy: 0.07, sz: 2.5 });
      for (let i = 0; i < 6; i++) k.add(BLOB, pick(rand, ['#f2e2c0', '#e8912a', '#d98ab0']), { x: (i - 2.5) * 0.45, y: 1.12, z: 0.5, sx: 0.3, sy: 0.26, sz: 0.3 });
      k.pop();
      for (const e of [-1, 1]) paperLantern(k, g, dusk, sx + e * 1.4, 2.8, PLAZA.z + 6.2, 0.8);
    }
  });
  set.done();

  // those who watch, all round, and those who play
  const people: Person[] = [];
  const n = low ? 32 : 60;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    // it's open toward the road, for those who ride by, and toward the drums
    if (Math.cos(a) > 0.6 || Math.cos(a) < -0.9) continue;
    const out = 1 + DANCE.wind;
    const [x, z] = [Math.sin(a) * (DANCE.along * out + 2.6 + (i % 2) * 1.3), Math.cos(a) * (DANCE.deep * out + 2.2 + (i % 2) * 1.3)];
    people.push({ ...at.at(DANCE.x + x, DANCE.z + z, UP_M), ry: at.turn(Math.atan2(-x, -z)), does: i % 3 ? 'jump' : 'cheer', size: i % 5 ? 1 : 0.7, wears: i % 3 === 0 ? 'kimono' : undefined });
  }
  for (const dx of [-5.4, 0, 5.4]) people.push({ ...at.at(DRUMS.x + dx, DRUMS.z + 1.9, 1.15), ry: at.turn(Math.PI), does: 'jump', wears: 'drummer' });
  for (const sx of [PLAZA.x1 - 5, PLAZA.x1 - 12, PLAZA.x0 + 25]) people.push({ ...at.at(sx, PLAZA.z + 4.9, UP_M), ry: at.turn(0), wears: 'drummer' });
  stage.people(people, 1302);

  // the dragon
  const dancers = new Weebles(Array.from({ length: Math.ceil(HOOPS / EVERY) + 1 }, () => '#f2c63e'), 1303, Array.from({ length: Math.ceil(HOOPS / EVERY) + 1 }, () => 'dancer' as const));
  const body = moves(new THREE.InstancedMesh(hoop().build(stage.solid)!.geometry, stage.solid, HOOPS));
  const face = moves(head().build(stage.solid)!);
  const tail = new Kit();
  for (const [a, c] of [[-0.5, '#f2b632'], [0, SCALES], [0.5, '#35a06b']] as const) tail.add(CONE8, c, { rx: -Math.PI / 2 + 0.35, ry: a, sx: 0.4, sy: 1.6, sz: 0.3 });
  const end = moves(tail.build(stage.solid)!);
  const pearl = new Kit();
  pearl.add(BLOB, dusk ? '#ffd98a' : '#f7efd8', { sx: 0.62, sy: 0.62, sz: 0.62 });
  const ball = moves(pearl.build(dusk ? stage.glow : stage.solid)!);
  const stick = new Kit();
  stick.add(cyl(5), DARK_WOOD, { sx: 0.07, sy: 1.6, sz: 0.07 });
  stick.add(CYL12, GOLD, { y: 1.5, sx: 0.3, sy: 0.08, sz: 0.3 });
  const pole = moves(stick.build(stage.solid)!);
  for (const m of [body, face, end, pole]) m.castShadow = !low;
  body.frustumCulled = false;
  stage.group.add(dancers.group, body, face, end, ball, pole);

  const [p, q] = [new THREE.Vector3(), new THREE.Vector3()];
  const way = danceWay();
  /** where it is `s` meters along its dance, and how high its back is held there */
  const path = (s: number, to: THREE.Vector3) => {
    const [x, z] = way(s);
    const spot = at.at(x, z, UP_M);
    return to.set(spot.x, spot.y, spot.z);
  };
  const lift = (s: number, t: number) => 1.12 + Math.sin(s * 0.85 - t * 3.4) * 0.17;
  const [m, turn, e, one] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Vector3(1, 1, 1)];
  /** which way it goes there, and how steeply */
  const along = (s: number, t: number) => {
    path(s - 0.3, p);
    path(s + 0.3, q);
    return e.set(-Math.atan2(lift(s + 0.3, t) - lift(s - 0.3, t), 0.6), Math.atan2(q.x - p.x, q.z - p.z), 0);
  };
  const dance = (t: number) => {
    const s0 = t * SPEED;
    for (let i = 0; i < HOOPS; i++) {
      const s = s0 - i * HOOP_M;
      turn.setFromEuler(along(s, t));
      const size = i > HOOPS - 8 ? 1 - (i - HOOPS + 8) * 0.075 : 1;
      path(s, p).y += lift(s, t);
      body.setMatrixAt(i, m.compose(p, turn, one.set(size, size, 1)));
      if (i % EVERY === 1) {
        path(s, p);
        dancers.place((i - 1) / EVERY, p.x, p.y - 0.05, p.z, { ry: e.y, tall: TALL_M, roll: Math.sin(t * 7 + i) * 0.13 });
      }
    }
    one.set(1, 1, 1);
    body.instanceMatrix.needsUpdate = true;
    const first = s0 + 1;
    along(first, t);
    path(first, face.position).y += lift(first, t) + 0.35 + Math.sin(t * 2.3) * 0.12;
    face.rotation.set(Math.sin(t * 2.3) * 0.16, e.y + Math.sin(t * 1.7) * 0.32, Math.sin(t * 2.9) * 0.14, 'YXZ');
    const last = s0 - HOOPS * HOOP_M;
    end.rotation.copy(along(last, t));
    path(last, end.position).y += lift(last, t);
    // someone goes ahead with the pearl it's after
    const ahead = s0 + 4.6;
    along(ahead, t);
    path(ahead, p);
    const i = dancers.at.length / 16 - 1;
    dancers.place(i, p.x, p.y - 0.05, p.z, { ry: e.y + Math.PI + Math.sin(t * 1.3) * 0.5, tall: TALL_M, roll: Math.sin(t * 6) * 0.14 });
    pole.position.copy(p).add(q.set(0, 0.75, 0));
    pole.rotation.set(0.25 * Math.sin(t * 2), 0, 0.3 * Math.sin(t * 1.6));
    ball.position.set(0, 1.85, 0).applyEuler(pole.rotation).add(pole.position);
  };
  dance(0);

  const fire = fireworks(stage, at.at(DANCE.x, PLAZA.z - 60), 1304);
  const here = at.at(DANCE.x, DANCE.z);
  return (time, x, z) => {
    const away = Math.hypot(here.x - x, here.z - z);
    const near = away < DANCE_M;
    for (const o of [dancers.group, body, face, end, ball, pole]) o.visible = near;
    if (near) dance(time);
    fire(time, away < FIRE_M);
  };
}

const SPARKS = 84;
const COLORS = ['#ff5a4a', '#ffc94a', '#5ad1ff', '#8dff7a', '#ff8ae0', '#fff3c4', '#b69aff'];

/** Rockets that go up one after another and burst, for as long as somebody's near enough to see them. */
function fireworks(stage: JadeStage, from: { x: number; y: number; z: number }, seed: number) {
  const { low } = stage.o;
  const shells = low ? 3 : 6;
  /** from one of its bursts to the next, on the way up, and until it has gone out (s) */
  const [CYCLE, RISE, OUT] = [6.2, 1.5, 2.7];
  const mat = asLight(new THREE.MeshBasicMaterial({ fog: false }));
  const mesh = moves(new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5, 0), mat, shells * SPARKS));
  mesh.frustumCulled = false;
  mesh.visible = false;
  stage.group.add(mesh);
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < shells * SPARKS; i++) {
    mesh.setMatrixAt(i, none);
    mesh.setColorAt(i, new THREE.Color('#ffffff'));
  }
  const rand = rng(seed);
  // the ways the sparks fly, evenly all round
  const ways = Array.from({ length: SPARKS }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / SPARKS;
    const [r, a] = [Math.sqrt(1 - y * y), i * 2.39996];
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(0.86 + rand() * 0.28);
  });
  const bursts = Array.from({ length: shells }, () => ({ nth: -1, x: 0, z: 0, up: 60, wide: 20, ring: false }));
  const [m, c] = [new THREE.Matrix4(), new THREE.Color()];
  return (time: number, near: boolean) => {
    mesh.visible = near;
    if (!near) return;
    bursts.forEach((b, k) => {
      const t = time + (k * CYCLE) / shells + 100;
      const nth = Math.floor(t / CYCLE);
      const base = k * SPARKS;
      if (nth !== b.nth) {
        // another rocket: its own height, size and colors
        const dice = rng(seed + k * 977 + nth * 31);
        Object.assign(b, { nth, x: (dice() - 0.5) * 90, z: (dice() - 0.5) * 50, up: 55 + dice() * 34, wide: 17 + dice() * 13, ring: dice() < 0.22 });
        const [one, two] = [pick(dice, COLORS), pick(dice, COLORS)];
        for (let i = 0; i < SPARKS; i++) mesh.setColorAt(base + i, c.set(i % 3 ? one : shade(two, 1)));
        mesh.instanceColor!.needsUpdate = true;
      }
      const s = t % CYCLE;
      const [x, y, z] = [from.x + b.x, from.y, from.z + b.z];
      for (let i = 0; i < SPARKS; i++) {
        if (s < RISE) {
          // a tail of a few sparks going up
          const u = s / RISE - i * 0.035;
          if (i > 6 || u < 0) mesh.setMatrixAt(base + i, none);
          else mesh.setMatrixAt(base + i, m.makeScale(0.9 - i * 0.1, 2.4 - i * 0.25, 0.9 - i * 0.1).setPosition(x, y + b.up * (1 - (1 - u) ** 2), z));
          continue;
        }
        const f = s - RISE - (i % 5) * 0.05;
        if (f <= 0 || f > OUT) {
          mesh.setMatrixAt(base + i, none);
          continue;
        }
        const way = ways[i];
        const r = b.wide * (1 - Math.exp(-2.6 * f));
        const size = 1.9 * (1 - (f / OUT) ** 2);
        mesh.setMatrixAt(base + i, m.makeScale(size, size * 1.35, size).setPosition(x + way.x * r, y + b.up + (b.ring ? way.y * 0.15 : way.y) * r - 2.6 * f * f, z + way.z * r));
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}
