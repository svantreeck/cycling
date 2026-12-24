/** The ski slope above the village: a chairlift that goes over the road, skiers on their way down, and a snow groomer at work. */
import * as THREE from 'three';
import { lively } from '../effects';
import { BOX, CYL12, CYL8, Kit, pick, rng } from '../kit';
import { asLight } from '../lights';
import { TALL_M, Weebles } from '../weeble';
import { PISTE } from './land';
import type { EmberStage } from './stage';

const STEEL = '#8d96a3';
const DARK = '#2b2e36';
const JACKETS = ['#e8483f', '#2f7fd0', '#f2b632', '#3f9d5b', '#8a4fb0', '#f08a3c', '#2fb0a8', '#e87aa4', '#f6f1e4'];
/** everything here keeps still while the rider is further than this from the village (m) */
const SEEN_M = 1500;

/** the lift, by the village's own measures: its line, and where it starts and ends, from the road (right is +) */
const LIFT_ALONG = -120;
const LIFT = { from: 40, to: -505 };
/** the two ways are this far apart; chairs hang this far apart and move this fast (m, m/s) */
const WAYS_M = 5.4;
const CHAIRS_M = 21;
const LIFT_MPS = 2.3;
/** the pylons stand here, and are this tall */
const PYLONS = [18, -20, -90, -165, -240, -315, -390, -465];
const PYLON_M = 11.5;
const STATION_M = 5;

const SKIERS = 34;
const LOW_SKIERS = 12;

/** Returns what moves it all. */
export function buildSlopes(stage: EmberStage) {
  const lift = buildLift(stage);
  const skiers = buildSkiers(stage);
  const groomer = buildGroomer(stage);
  buildPiste(stage);
  const { x: vx, z: vz } = stage.o.ember.fromVillage(0, 0);
  return (time: number, x: number, z: number) => {
    if (Math.hypot(x - vx, z - vz) > SEEN_M) return;
    lift(time);
    skiers(time);
    groomer(time);
  };
}

function buildLift(stage: EmberStage) {
  const { ember, ground, low } = stage.o;
  const rand = rng(571);
  const at = (along: number, out: number, up = 0) => {
    const { x, z } = ember.fromVillage(along, out);
    return new THREE.Vector3(x, ground(x, z) + up, z);
  };
  const { x: fx, z: fz } = ember.fromVillage(0, -1);
  const mid = ember.fromVillage(0, 0);
  // the way up the slope
  const way = Math.atan2(fx - mid.x, fz - mid.z);
  const k = new Kit();

  // the cable, from the middle of one station's wheel over the pylons to the other's
  const line = [LIFT.from, ...PYLONS, LIFT.to].map((out, i, all) => at(LIFT_ALONG, out, i === 0 || i === all.length - 1 ? STATION_M : PYLON_M));
  const across = new THREE.Vector3(ember.fromVillage(1, 0).x - mid.x, 0, ember.fromVillage(1, 0).z - mid.z);
  for (const p of PYLONS) {
    const foot = at(LIFT_ALONG, p, 0);
    k.push(foot.x, foot.y, foot.z, way);
    k.add(BOX, '#b9b4aa', { y: -1.5, sx: 1.7, sy: 2.1, sz: 1.7 });
    k.add(CYL12, STEEL, { y: 0.4, sx: 0.75, sy: PYLON_M - 0.2, sz: 0.75 });
    k.add(BOX, STEEL, { y: PYLON_M - 0.05, sx: WAYS_M + 1.6, sy: 0.34, sz: 0.45 });
    for (const s of [-1, 1]) {
      k.add(BOX, DARK, { x: (s * WAYS_M) / 2, y: PYLON_M - 0.32, sx: 0.3, sy: 0.3, sz: 2.8 });
      k.add(BOX, '#f2b632', { x: s * (WAYS_M / 2 + 0.75), y: PYLON_M - 0.1, sx: 0.16, sy: 0.44, sz: 0.55 });
    }
    k.pop();
  }
  for (const s of [-1, 1])
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]].map((p) => p.clone().addScaledVector(across, (s * WAYS_M) / 2));
      k.tube(BOX, DARK, a, b, 0.09);
    }
  // the stations: a big wheel under a roof
  for (const [p, turn] of [[line[0], way + Math.PI], [line[line.length - 1], way]] as [THREE.Vector3, number][]) {
    k.push(p.x, p.y - STATION_M, p.z, turn);
    k.add(BOX, '#b9b4aa', { y: -2, z: 1, sx: 9, sy: 2.15, sz: 9 });
    k.add(CYL12, STEEL, { y: STATION_M - 0.15, sx: WAYS_M, sy: 0.3, sz: WAYS_M });
    k.add(CYL12, '#c8452e', { y: STATION_M - 0.2, sx: WAYS_M * 0.72, sy: 0.4, sz: WAYS_M * 0.72 });
    k.add(CYL12, STEEL, { y: 0, sx: 0.9, sy: STATION_M, sz: 0.9 });
    for (const x of [-4, 4]) k.add(BOX, DARK, { x, y: 0, z: 3.4, sx: 0.4, sy: STATION_M + 1.4, sz: 0.4 });
    k.add(BOX, '#2f4f86', { y: STATION_M + 1.3, z: 1.2, sx: 9.6, sy: 0.7, sz: 8.6 });
    k.add(BOX, '#eef4ff', { y: STATION_M + 2, z: 1.2, sx: 9.6, sy: 0.4, sz: 8.6 });
    // the operator's hut
    k.add(BOX, '#8a5a3a', { x: 7, y: -1, z: 0, sx: 3, sy: 4, sz: 3 });
    k.add(BOX, '#eef4ff', { x: 7, y: 3, z: 0, sx: 3.6, sy: 0.4, sz: 3.6 });
    k.add(BOX, '#ffcf7a', { x: 5.45, y: 1.2, z: 0, sx: 0.1, sy: 1.1, sz: 1.8 });
    k.pop();
  }
  stage.put(k.build(stage.closed));

  // once round: up one side, about the top wheel, down the other, and about the bottom one
  const seg = line.slice(1).map((p, i) => p.distanceTo(line[i]));
  const long = seg.reduce((a, b) => a + b, 0);
  const half = (Math.PI * WAYS_M) / 2;
  const lap = 2 * (long + half);
  const spot = new THREE.Vector3();
  const on = (s: number, side: number) => {
    let i = 0;
    while (i < seg.length - 1 && s > seg[i]) s -= seg[i++];
    return spot.lerpVectors(line[i], line[i + 1], Math.min(1, s / seg[i])).addScaledVector(across, (side * WAYS_M) / 2);
  };
  const place = (s: number): number => {
    if (s < long) return on(s, -1), way;
    if (s < long + half) {
      const a = ((s - long) / half) * Math.PI;
      spot.copy(line[line.length - 1]).addScaledVector(across, (-Math.cos(a) * WAYS_M) / 2);
      spot.x += Math.sin(way) * Math.sin(a) * (WAYS_M / 2);
      spot.z += Math.cos(way) * Math.sin(a) * (WAYS_M / 2);
      return way - a;
    }
    if (s < 2 * long + half) return on(2 * long + half - s, 1), way + Math.PI;
    const a = ((s - 2 * long - half) / half) * Math.PI;
    spot.copy(line[0]).addScaledVector(across, (Math.cos(a) * WAYS_M) / 2);
    spot.x -= Math.sin(way) * Math.sin(a) * (WAYS_M / 2);
    spot.z -= Math.cos(way) * Math.sin(a) * (WAYS_M / 2);
    return way + Math.PI - a;
  };

  // a bench for two, hung from an arm
  const n = Math.floor(lap / CHAIRS_M);
  const chair = new Kit();
  chair.add(BOX, DARK, { y: -2.2, z: -0.1, sx: 0.09, sy: 2.2, sz: 0.09 });
  chair.add(BOX, DARK, { y: -2.25, z: 0, sx: 1.7, sy: 0.09, sz: 0.09 });
  for (const x of [-0.82, 0.82]) chair.add(BOX, DARK, { x, y: -3.35, z: -0.25, sx: 0.07, sy: 1.15, sz: 0.07 });
  chair.add(BOX, '#c8452e', { y: -3.4, z: 0.1, sx: 1.7, sy: 0.1, sz: 0.62 });
  chair.add(BOX, '#c8452e', { y: -3.3, z: -0.24, rx: -0.12, sx: 1.7, sy: 0.75, sz: 0.08 });
  const mat = lively(stage.closed.clone());
  const chairs = stage.many(chair, Array.from({ length: n }, () => new THREE.Matrix4()), { mat })!;
  const seats = Array.from({ length: n }, () => [rand() < 0.72, rand() < 0.6]);
  const riders = new Weebles(Array.from({ length: n * 2 }, () => pick(rand, JACKETS)), 573, !low);
  stage.group.add(riders.group);
  const m = new THREE.Matrix4();
  const move = (time: number) => {
    for (let i = 0; i < n; i++) {
      const s = (i * CHAIRS_M * (lap / (n * CHAIRS_M)) + time * LIFT_MPS) % lap;
      const ry = place(s);
      chairs.setMatrixAt(i, m.makeRotationY(ry).setPosition(spot));
      for (const e of [0, 1]) {
        // they get off at the top
        const sits = seats[i][e] && s < long;
        const x = (e - 0.5) * 0.78;
        riders.place(i * 2 + e, spot.x + Math.cos(ry) * x, sits ? spot.y - 3.4 : -500, spot.z - Math.sin(ry) * x, { ry, tall: TALL_M * 0.92 });
      }
    }
    chairs.instanceMatrix.needsUpdate = true;
    riders.moved();
  };
  move(0);
  // they go all the way up and down it
  const c = line[0].clone().lerp(line[line.length - 1], 0.5);
  const round = new THREE.Sphere(c, long / 2 + 20);
  chairs.boundingSphere = round;
  for (const o of riders.group.children) (o as THREE.InstancedMesh).boundingSphere = round.clone();
  return move;
}

/** poles along both edges of the slope, gates for a slalom down one side of it, and a freshly groomed strip */
function buildPiste(stage: EmberStage) {
  const { ember, ground } = stage.o;
  const at = (along: number, up: number) => {
    const { x, z } = ember.fromVillage(along, -up);
    return { x, y: ground(x, z), z };
  };
  const k = new Kit();
  const { x: ax, z: az } = ember.fromVillage(1, 0);
  const mid = ember.fromVillage(0, 0);
  const ry = Math.atan2(-(az - mid.z), ax - mid.x);
  for (let up = PISTE.foot + 10; up < PISTE.top - 10; up += 26)
    for (const along of [PISTE.from + 6, PISTE.to - 6]) {
      const p = at(along, up);
      k.add(CYL8, '#2f6fd0', { ...p, y: p.y - 0.5, sx: 0.16, sy: 2.7, sz: 0.16 });
      k.add(CYL12, '#2f6fd0', { ...p, y: p.y + 2.1, rx: Math.PI / 2, sx: 0.75, sy: 0.08, sz: 0.75 });
    }
  for (let i = 0; i < 15; i++) {
    const p = at(-60 + (i % 2 ? 7 : -7), 130 + i * 26);
    const c = i % 2 ? '#2f6fd0' : '#e8483f';
    k.push(p.x, p.y, p.z, ry);
    for (const x of [-1.3, 1.3]) k.add(CYL8, c, { x, y: -0.4, sx: 0.1, sy: 2.3, sz: 0.1 });
    k.add(BOX, c, { y: 1, sx: 2.6, sy: 0.8, sz: 0.04 });
    k.pop();
  }
  // a net where the slope meets the village
  for (let along = PISTE.from + 30; along < PISTE.to - 10; along += 3) {
    if (Math.abs(along - LIFT_ALONG) < 12) continue;
    const p = at(along, 30);
    k.push(p.x, p.y, p.z, ry);
    k.add(CYL8, DARK, { y: -0.4, sx: 0.09, sy: 1.7, sz: 0.09 });
    for (const y of [0.45, 0.8, 1.15]) k.add(BOX, '#f08a3c', { x: 1.5, y, sx: 3, sy: 0.13, sz: 0.03 });
    k.pop();
  }
  stage.put(k.build(stage.solid));
}

/** Down the slope in long turns, each on their own line, and up again out of sight. */
function buildSkiers(stage: EmberStage) {
  const { ember, ground, low } = stage.o;
  const rand = rng(577);
  const n = low ? LOW_SKIERS : SKIERS;
  const [TOP, FOOT] = [PISTE.top - 25, 34];
  const list = Array.from({ length: n }, (_, i) => {
    const racer = i % 7 === 0;
    return {
      along: racer ? -60 : PISTE.from + 95 + rand() * (PISTE.to - PISTE.from - 125),
      wide: racer ? 7 : 7 + rand() * 11,
      turn: racer ? 52 : 46 + rand() * 40,
      speed: racer ? 13 : 6 + rand() * 4,
      from: rand(),
      tall: TALL_M * (rand() < 0.2 ? 0.7 : 1),
    };
  });
  const weebles = new Weebles(list.map(() => pick(rand, JACKETS)), 579, !low);
  const ski = new Kit();
  for (const x of [-0.13, 0.13]) {
    ski.add(BOX, '#ffffff', { x, y: 0.02, z: 0.08, sx: 0.11, sy: 0.035, sz: 1.5 });
    ski.add(BOX, '#ffffff', { x, y: 0.06, z: 0.88, rx: -0.5, sx: 0.11, sy: 0.035, sz: 0.2 });
  }
  for (const x of [-0.42, 0.42]) ski.add(BOX, '#30323c', { x, y: 0.1, z: -0.2, rx: -0.7, sx: 0.03, sy: 0.95, sz: 0.03 });
  const skis = stage.many(ski, list.map(() => new THREE.Matrix4()), { mat: lively(stage.closed.clone()) })!;
  list.forEach((_, i) => skis.setColorAt(i, new THREE.Color(pick(rand, JACKETS))));
  stage.group.add(weebles.group);
  const [m, q, e, p, one] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(), new THREE.Vector3(1, 1, 1)];
  const spot = (s: (typeof list)[number], up: number) => ember.fromVillage(s.along + s.wide * Math.sin(((TOP - up) / s.turn) * Math.PI), -up);
  const move = (time: number) => {
    list.forEach((s, i) => {
      const gone = (s.from * (TOP - FOOT) + time * s.speed) % (TOP - FOOT);
      const up = TOP - gone;
      const [a, b] = [spot(s, up), spot(s, up - 1.5)];
      const [ya, yb] = [ground(a.x, a.z), ground(b.x, b.z)];
      const ry = Math.atan2(b.x - a.x, b.z - a.z);
      const down = Math.atan2(ya - yb, Math.hypot(b.x - a.x, b.z - a.z));
      // leaning into the turn
      const roll = 0.34 * Math.sin(((TOP - up) / s.turn) * Math.PI);
      weebles.place(i, a.x, ya + 0.04, a.z, { ry, tall: s.tall, roll, tip: down + 0.12 });
      skis.setMatrixAt(i, m.compose(p.set(a.x, ya, a.z), q.setFromEuler(e.set(down, ry, roll * 0.5, 'YXZ')), one));
    });
    weebles.moved();
    skis.instanceMatrix.needsUpdate = true;
  };
  move(0);
  const c = ember.fromVillage((PISTE.from + PISTE.to) / 2, -PISTE.top / 2);
  const round = new THREE.Sphere(new THREE.Vector3(c.x, ground(c.x, c.z), c.z), 340);
  for (const o of [skis, ...weebles.group.children]) (o as THREE.InstancedMesh).boundingSphere = round.clone();
  return move;
}

/** a red snow groomer: +z is the front */
function snowcat() {
  const [k, lamps] = [new Kit(), new Kit()];
  for (const s of [-1, 1]) {
    k.add(BOX, '#1f2127', { x: s * 1.55, y: 0.12, sx: 1.15, sy: 0.85, sz: 4.7 });
    for (let i = -5; i <= 5; i++) k.add(BOX, '#4a4e59', { x: s * 1.55, y: 0.05, z: i * 0.43, sx: 1.25, sy: 1, sz: 0.1 });
  }
  k.add(BOX, '#c62f2a', { y: 0.8, sx: 2.5, sy: 0.75, sz: 4.4 });
  k.add(BOX, '#d8382f', { y: 1.5, z: 0.75, sx: 2.3, sy: 1.5, sz: 1.9 });
  k.add(BOX, '#26303f', { y: 1.85, z: 0.78, sx: 2.36, sy: 0.85, sz: 1.94 });
  k.add(BOX, '#d8382f', { y: 2.95, z: 0.7, sx: 2.5, sy: 0.14, sz: 2.1 });
  k.add(BOX, '#8a8f99', { y: 1.5, z: -1.4, sx: 2, sy: 0.7, sz: 1.5 });
  // the blade in front, and the tiller that leaves the ribs behind
  k.add(BOX, '#f2b632', { y: 0.05, z: 3.35, rx: -0.15, sx: 5, sy: 1.15, sz: 0.16 });
  for (const x of [-0.8, 0.8]) k.add(BOX, '#30323c', { x, y: 0.5, z: 2.7, sx: 0.2, sy: 0.2, sz: 1.3 });
  k.add(CYL8, '#30323c', { x: -2.4, y: 0.42, z: -3, rz: -Math.PI / 2, sx: 0.75, sy: 4.8, sz: 0.75 });
  k.add(BOX, '#30323c', { y: 0.5, z: -2.6, sx: 0.4, sy: 0.25, sz: 1.2 });
  for (const x of [-0.95, -0.35, 0.35, 0.95]) lamps.add(BOX, '#fff3cf', { x, y: 3.1, z: 1.7, sx: 0.32, sy: 0.22, sz: 0.14 });
  for (const x of [-0.8, 0.8]) lamps.add(BOX, '#fff3cf', { x, y: 1.15, z: 2.22, sx: 0.36, sy: 0.24, sz: 0.08 });
  return { k, lamps };
}

function buildGroomer(stage: EmberStage) {
  const { ember, ground } = stage.o;
  const [FROM, TO, ALONG] = [58, 400, 44];
  const SPEED = 2.2;
  const TURN_S = 6;
  const cat = snowcat();
  const body = cat.k.build(stage.closed)!;
  const lamps = cat.lamps.build(stage.glow)!;
  const beacon = new THREE.Mesh(BOX.clone(), asLight(new THREE.MeshBasicMaterial({ color: '#ffa726' })));
  beacon.position.set(0, 3.1, 0.1);
  beacon.scale.set(0.26, 0.28, 0.26);
  const g = new THREE.Group();
  body.castShadow = !stage.o.low;
  body.receiveShadow = !stage.o.low;
  g.add(body, lamps, beacon);
  g.scale.setScalar(1.25);
  stage.group.add(g);

  // ribs in the snow where it's been, both ways
  const ribs = stage.picture(64, 8, (c) => {
    for (let x = 0; x < 64; x++) {
      const on = x % 8 < 4;
      c.fillStyle = on ? '#eff5ff' : '#bccbe6';
      c.fillRect(x, 0, 1, 8);
    }
  });
  ribs.wrapT = ribs.wrapS = THREE.RepeatWrapping;
  ribs.anisotropy = 8;
  const [pos, uv, idx]: number[][] = [[], [], []];
  const ACROSS = 6;
  for (let i = 0, up = FROM - 8; up <= TO + 8; i++, up += 3) {
    for (let j = 0; j <= ACROSS; j++) {
      const along = ALONG - 9 + (18 * j) / ACROSS;
      const { x, z } = ember.fromVillage(along, -up);
      pos.push(x, ground(x, z) + 0.12, z);
      uv.push(along / 4, up / 4);
      if (i && j) {
        const a = pos.length / 3 - 1;
        const b = a - ACROSS - 1;
        idx.push(a, b, a - 1, a - 1, b, b - 1);
      }
    }
  }
  const strip = new THREE.BufferGeometry();
  strip.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  strip.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  strip.setIndex(idx);
  strip.computeVertexNormals();
  const mesh = new THREE.Mesh(strip, new THREE.MeshLambertMaterial({ map: ribs, side: THREE.DoubleSide }));
  stage.put(mesh, { casts: false });

  // another, parked by the road with its lights off
  const parked = snowcat();
  const { x: px, z: pz } = ember.fromVillage(62, -34);
  const { x: tx, z: tz } = ember.fromVillage(20, 0);
  const second = parked.k.build(stage.closed)!;
  second.position.set(px, ground(px, pz), pz);
  second.rotation.y = Math.atan2(tx - px, tz - pz) + 0.5;
  second.scale.setScalar(1.25);
  stage.put(second);

  const run = (TO - FROM) / SPEED;
  const lap = 2 * (run + TURN_S);
  const look = new THREE.Vector3();
  const move = (time: number) => {
    const t = time % lap;
    const back = t >= lap / 2;
    const s = back ? t - lap / 2 : t;
    // up one half of the strip and down the other, turning about at each end
    const u = Math.min(1, s / run);
    const turn = Math.max(0, (s - run) / TURN_S) * Math.PI;
    const up = back ? TO - (TO - FROM) * u : FROM + (TO - FROM) * u;
    const side = (back ? 1 : -1) * Math.cos(turn) * 4.5;
    const over = (back ? -1 : 1) * Math.sin(turn) * 4.5;
    const here = ember.fromVillage(ALONG + side, -(up + over));
    // up the slope is 1, and it swings round to -1
    const [a, b] = [(back ? -1 : 1) * Math.cos(turn), (back ? -1 : 1) * Math.sin(turn)];
    const next = ember.fromVillage(ALONG + side + b * 3, -(up + over + a * 3));
    const y = ground(here.x, here.z);
    g.position.set(here.x, y + 0.1, here.z);
    g.lookAt(look.set(next.x, ground(next.x, next.z) + 0.1, next.z));
    beacon.rotation.y = time * 5;
    beacon.visible = time % 1 < 0.6;
  };
  move(0);
  return move;
}
