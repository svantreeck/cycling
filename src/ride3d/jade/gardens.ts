/**
 * What there is on the way round Jadewater between its great sights: samurai on horseback shooting at targets, a garden of
 * carp, carp of cloth streaming from their poles, a hot spring with monkeys in it, cranes by the water, and the road of
 * lanterns that leads here from the lake.
 */
import * as THREE from 'three/webgpu';
import { routeAt } from '../../game/routes';
import { worldRoads } from '../../game/world/roads';
import { horse } from '../animals';
import type { Person } from '../folk';
import { BLOB, BOX, CONE4, CONE8, cyl, CYL12, CYL8, Kit, pick, rng, SLAB, type Col } from '../kit';
import { boulder } from '../rocks';
import { moves } from '../scenery';
import { TALL_M, Weebles } from '../weeble';
import { banner, cherry, DARK_WOOD, eaves, gardenPine, GOLD, hall, JADE_TILES, paperLantern, RED, STONE, stoneLantern, torii } from './parts';
import { kits, yard, type JadeStage, type Move } from './stage';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const near = (p: { x: number; z: number }, x: number, z: number, m: number) => Math.hypot(p.x - x, p.z - z) < m;
const POLE = cyl(6);

/** Thin smoke or steam that rises from a spot, or from `spread` meters round it. */
export function smoke(stage: JadeStage, from: { x: number; y: number; z: number }, { puffs = 11, size = 1, rise = 6, spread = 0, thick = 0.3 } = {}): Move {
  const n = stage.o.low ? Math.ceil(puffs / 2) : puffs;
  const mesh = moves(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshLambertMaterial({ color: '#f1efe9', transparent: true, opacity: thick, depthWrite: false }), n));
  mesh.frustumCulled = false;
  stage.group.add(mesh);
  const m = new THREE.Matrix4();
  const puff = (t: number) => {
    for (let i = 0; i < n; i++) {
      const u = (t * 0.14 + i / n) % 1;
      const s = size * (0.35 + u * 1.5) * Math.min(1, (1 - u) * 3);
      const [ox, oz] = [Math.cos(i * 2.4) * spread * Math.sqrt((i + 0.5) / n), Math.sin(i * 2.4) * spread * Math.sqrt((i + 0.5) / n)];
      mesh.setMatrixAt(i, m.makeScale(s, s * 1.2, s).setPosition(from.x + ox + Math.sin(u * 5 + i) * u * 0.8 + u * 1.2, from.y + u * rise, from.z + oz + Math.cos(u * 4 + i) * u * 0.6));
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  puff(0);
  return (time, x, z) => {
    mesh.visible = near(from, x, z, 260);
    if (mesh.visible) puff(time);
  };
}

/** Samurai who ride up and down past targets, shooting as they go. */
export function buildRiders(stage: JadeStage): Move {
  const at = yard(stage, 'drill');
  const rand = rng(2001);
  const people: Person[] = [];
  const set = kits(stage);
  const half = at.along - 5;
  set.in(at, at.ry, () => {
    const { k, g } = set;
    // the track, roped off, and what they shoot at
    k.add(BOX, '#b89b6c', { y: -0.4, z: -2, sx: half * 2 + 6, sy: 0.44, sz: 4.4 });
    for (let x = -half - 2; x <= half + 2.1; x += (half * 2 + 4) / 14)
      for (const z of [-4.6, 0.6]) {
        k.add(POLE, '#efe6d2', { x, y: -0.4, z, sx: 0.12, sy: 1.35, sz: 0.12 });
        if (x < half) k.tube(cyl(3), '#a8322a', v(x, 0.82, z), v(x + (half * 2 + 4) / 14, 0.82, z), 0.05);
      }
    for (const x of [-24, 0, 24]) {
      k.add(POLE, DARK_WOOD, { x, y: -0.4, z: -9, sx: 0.14, sy: 2.7, sz: 0.14 });
      k.push(x, 2.5, -8.9, 0, 0);
      k.add(SLAB, '#e9dcc0', { rz: Math.PI / 4, sx: 1.15, sy: 1.15, sz: 0.08 });
      for (const [r, c] of [[0.8, RED], [0.52, '#f6f1e4'], [0.24, '#23222a']] as const) k.add(CYL12, c, { z: 0.02 + (0.8 - r) * 0.08, rx: Math.PI / 2, sx: r, sy: 0.05, sz: r });
      k.pop();
    }
    for (const x of [-34, -17, 17, 34]) {
      k.push(x, 0, 3.6);
      banner(k, 5, x % 34 ? '#2b3f66' : RED);
      k.pop();
    }
    // the tent of whoever's in charge: cloth walls in broad stripes
    for (let i = 0; i < 9; i++) k.add(SLAB, i % 2 ? '#2b3f66' : '#f3ecdc', { x: -5 + i * 1.25, y: 1, z: -14, sx: 1.25, sy: 2, sz: 0.06 });
    for (const x of [-5.6, 5.6]) k.add(POLE, DARK_WOOD, { x, y: -0.4, z: -14, sx: 0.14, sy: 2.6, sz: 0.14 });
    k.add(BOX, RED, { y: -0.2, z: -12.6, sx: 5, sy: 0.6, sz: 0.9 });
    k.push(half - 5, 0, 8.5, -2.2);
    horse(k, { s: 1, coat: '#6b4630', dark: '#26201e' }, rand);
    k.pop();
    for (const s of [-1, 1]) paperLantern(k, g, stage.o.dusk, s * 5.6, 2.1, -13.7, 0.8);
    gardenPine(k, rand, -half + 2, 0, -12, 6.5);
    cherry(k, rand, half - 3, 0, -12.5, 6);
  });
  set.done();
  for (const x of [-1.6, 0, 1.6]) people.push({ ...at.at(x, -12.6, 0.42), ry: at.turn(0), pose: 'sit', wears: x ? 'retainer' : 'samurai', shirt: '#4a4038' });
  for (let i = 0; i < 7; i++) people.push({ ...at.at(-18 + i * 5.2, 5 + (i % 2)), ry: at.turn(Math.PI), does: i % 2 ? 'cheer' : undefined, wears: i % 3 ? 'kimono' : 'retainer', shirt: pick(rand, ['#d98ab0', '#4f7fae', '#7fa65a']) });
  people.push({ ...at.at(half - 6.6, 9), ry: at.turn(1), wears: 'retainer', shirt: '#4a4038' });
  stage.people(people, 2002);

  const coats = ['#efe9dd', '#3a302c'];
  const horses = coats.map((coat, i) => {
    const k = new Kit();
    horse(k, { s: 1.05, coat, dark: i ? '#1d1a1a' : '#b9b0a0' }, rng(2003 + i));
    k.add(BLOB, RED, { y: 1.62, sx: 0.66, sy: 0.24, sz: 0.8 });
    // the bow, held out
    k.add(new THREE.TorusGeometry(0.85, 0.028, 4, 12, Math.PI * 0.9), '#23222a', { x: -0.55, y: 2.45, z: 0.15, ry: Math.PI / 2, rz: -Math.PI * 0.45 });
    const mesh = moves(k.build(stage.closed)!);
    mesh.castShadow = !stage.o.low;
    stage.group.add(mesh);
    return mesh;
  });
  const riders = new Weebles(coats.map(() => '#4a4038'), 2004, ['retainer', 'samurai']);
  stage.group.add(riders.group);
  const ride = (t: number) => {
    horses.forEach((mesh, i) => {
      // there and back, turning at the ends
      const u = ((t * 7.5) / (half * 2) + i * 0.9) % 2;
      const f = u < 1 ? u : 2 - u;
      const p = at.at(-half + f * half * 2, i ? -3 : -1.2);
      const ry = at.turn(u < 1 ? Math.PI / 2 : -Math.PI / 2);
      const up = Math.abs(Math.sin(t * 8 + i)) * 0.2;
      mesh.position.set(p.x, p.y + up, p.z);
      mesh.rotation.set(Math.sin(t * 8 + i) * 0.07, ry, 0, 'YXZ');
      riders.place(i, p.x, p.y + up + 1.58, p.z, { ry: ry + 0.35, tall: TALL_M, tip: Math.sin(t * 8 + i) * 0.05 });
    });
  };
  ride(0);
  return (time, x, z) => {
    const on = near(at, x, z, 320);
    for (const o of [...horses, riders.group]) o.visible = on;
    if (on) ride(time);
  };
}

/** a carp from above, 1 m long, its head to +z */
function koi(k: Kit, [a, b]: readonly [Col, Col]) {
  k.add(BLOB, a, { sx: 0.3, sy: 0.16, sz: 0.78 });
  k.add(BLOB, b, { y: 0.045, z: 0.14, sx: 0.23, sy: 0.12, sz: 0.24 });
  k.add(BLOB, b, { y: 0.045, z: -0.18, sx: 0.2, sy: 0.11, sz: 0.2 });
  k.add(CONE4, a, { z: -0.62, rx: Math.PI / 2, sx: 0.34, sy: 0.34, sz: 0.04 });
  for (const s of [-1, 1]) k.add(CONE4, a, { x: s * 0.2, z: 0.12, rz: s * 1.9, sx: 0.16, sy: 0.24, sz: 0.03 });
}

/** A pond of carp with a pavilion out on it, reached by a crooked bridge. */
export function buildCarpGarden(stage: JadeStage): Move {
  const { dusk } = stage.o;
  const at = yard(stage, 'koi');
  const rand = rng(2101);
  const set = kits(stage);
  set.in(at, at.ry, () => {
    const { k, g } = set;
    k.add(cyl(20), dusk ? '#6f86a6' : '#4f9fae', { y: -0.4, z: 1, sx: 48, sy: 0.5, sz: 33 });
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      boulder(k, pick(rand, ['#a19a8c', '#8f8a80', '#b0a898']), { x: Math.cos(a) * 24, y: 0.05, z: 1 + Math.sin(a) * 16.4, ry: i, sx: 2.6 + rand(), sy: 0.8 + rand() * 0.6, sz: 2 }, 0.3);
    }
    // the bridge goes this way and that, so that nothing bad can follow you over it
    const turns = [[-3, 20], [-3, 14], [3, 14], [3, 8], [-1, 8], [-1, 3]];
    for (let i = 1; i < turns.length; i++) {
      const [[ax, az], [bx, bz]] = [turns[i - 1], turns[i]];
      const [w, d] = [Math.abs(ax - bx) + 1.9, Math.abs(az - bz) + 1.9];
      k.add(BOX, '#a8764c', { x: (ax + bx) / 2, y: 0.5, z: (az + bz) / 2, sx: w, sy: 0.18 + i * 0.002, sz: d });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(BOX, RED, { x: (ax + bx) / 2 + (sx * (w - 0.2)) / 2, y: -0.3, z: (az + bz) / 2 + (sz * (d - 0.2)) / 2, sx: 0.18, sy: 1.75, sz: 0.18 });
      for (const s of [-1, 1]) {
        if (w > d) k.add(SLAB, RED, { x: (ax + bx) / 2, y: 1.3, z: az + (s * (d - 0.2)) / 2, sx: w - 3.4 > 0 ? w - 3.4 : w, sy: 0.12, sz: 0.12 });
        else k.add(SLAB, RED, { x: ax + (s * (w - 0.2)) / 2, y: 1.3, z: (az + bz) / 2, sx: 0.12, sy: 0.12, sz: d - 3.4 > 0 ? d - 3.4 : d });
      }
    }
    // up on to it
    for (let i = 0; i < 2; i++) k.add(BOX, '#94663f', { x: turns[0][0], y: -0.3, z: turns[0][1] + 1.2 + i * 0.44, sx: 1.7, sy: 0.75 - i * 0.22, sz: 0.46 });
    // the pavilion, six-sided
    k.push(-1, 0, -2);
    k.add(cyl(6), STONE, { y: -0.4, sx: 9.6, sy: 1.05, sz: 9.6 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      k.add(CYL8, RED, { x: Math.sin(a) * 3.7, y: 0.6, z: Math.cos(a) * 3.7, sx: 0.36, sy: 3.4, sz: 0.36 });
      paperLantern(k, g, dusk, Math.sin(a) * 4.4, 3.8, Math.cos(a) * 4.4, 0.75);
    }
    k.add(cyl(6), DARK_WOOD, { y: 3.9, sx: 8.4, sy: 0.35, sz: 8.4 });
    eaves(k, JADE_TILES, { w: 10.4, d: 10.4, top: [3.6, 3.6], h: 1.5, y: 4.2, lift: 0.9 });
    k.add(cyl(6), RED, { y: 5.6, sx: 3.7, sy: 0.9, sz: 3.7 });
    eaves(k, JADE_TILES, { w: 6, d: 6, top: [0.4, 0.4], h: 2.2, y: 6.4, lift: 0.7 });
    k.add(BLOB, GOLD, { y: 8.8, sx: 0.55, sy: 0.8, sz: 0.55 });
    k.pop();
    for (const [x, z] of [[-28, 14], [28, 12], [-29, -10]]) stoneLantern(k, g, dusk, { x, z, size: 1.4 });
    cherry(k, rand, -29, 0, 3, 7.4);
    cherry(k, rand, 27, 0, -14, 7);
    gardenPine(k, rand, 29, 0, 3, 6.6);
    gardenPine(k, rand, -20, 0, -20, 7.4);
  });
  set.done();
  stage.people([
    { ...at.at(-2.2, 0.4, 0.68), ry: at.turn(0.3), wears: 'kimono', shirt: '#d98ab0' },
    { ...at.at(0.4, 0.8, 0.68), ry: at.turn(-0.4), wears: 'bonze', shirt: '#d98a2b' },
    { ...at.at(3, 11, 0.7), ry: at.turn(1.4), wears: 'kimono', shirt: '#4f7fae' },
    { ...at.at(-12, 21), ry: at.turn(Math.PI), does: 'jump', size: 0.65 },
    { ...at.at(-10.4, 21.3), ry: at.turn(Math.PI), wears: 'kimono', shirt: '#7fa65a' },
  ], 2102);
  const colors = [['#f6f1e6', '#e8542f'], ['#ef7a2f', '#f6f1e6'], ['#f2c04a', '#d98a2b'], ['#f6f1e6', '#2b2e36']] as const;
  const fish = colors.map((c) => {
    const k = new Kit();
    koi(k, c);
    const all = moves(new THREE.InstancedMesh(k.build(stage.solid)!.geometry, stage.solid, 4));
    all.frustumCulled = false;
    stage.group.add(all);
    return all;
  });
  const [m, q, e, p, one] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Vector3(), v(1.25, 1.25, 1.25)];
  const swim = (t: number) =>
    fish.forEach((all, i) => {
      for (let j = 0; j < 4; j++) {
        const [r, dir] = [9 + ((i * 5 + j * 3) % 6), (i + j) % 2 ? 1 : -1];
        const a = (dir * t * 0.55) / r + i * 1.7 + j * 1.5;
        const spot = at.at(Math.cos(a) * r * 1.42, 1 + Math.sin(a) * r, 0.1);
        // the way it goes, with a wag of the tail
        const way = Math.atan2(-Math.sin(a) * 1.42 * dir, Math.cos(a) * dir);
        all.setMatrixAt(j, m.compose(p.set(spot.x, spot.y, spot.z), q.setFromEuler(e.set(0, at.turn(way) + Math.sin(t * 4 + i + j * 2) * 0.16, 0)), one));
      }
      all.instanceMatrix.needsUpdate = true;
    });
  swim(0);
  return (time, x, z) => {
    const on = near(at, x, z, 220);
    for (const o of fish) o.visible = on;
    if (on) swim(time);
  };
}

const STREAMERS = ['#d8402f', '#2f6fb0', '#26282f', '#3f9d6b', '#f08a3c', '#d98ab0'];
/** Carp of cloth swimming in the wind from tall poles, with children under them. */
export function buildStreamers(stage: JadeStage): Move {
  const at = yard(stage, 'streamers');
  const rand = rng(2201);
  const set = kits(stage);
  const poles = [-29, -17.5, -6, 6, 17.5, 29].map((x, i) => ({ x, z: i % 2 ? 6 : -4, h: 11.5 + (i % 3) * 1.6 }));
  set.in(at, at.ry, () => {
    const { k } = set;
    for (const p of poles) {
      k.add(POLE, '#e6dcc4', { x: p.x, y: -0.5, z: p.z, sx: 0.2, sy: p.h + 0.5, sz: 0.2 });
      k.add(BLOB, GOLD, { x: p.x, y: p.h + 0.15, z: p.z, sx: 0.45, sy: 0.45, sz: 0.45 });
      for (let i = 0; i < 6; i++) k.add(SLAB, i % 2 ? RED : '#f3ecdc', { x: p.x, y: p.h - 0.15, z: p.z, ry: (i / 6) * Math.PI, sx: 1.1, sy: 0.07, sz: 0.1 });
    }
    // something to sit on, and something to eat
    for (const [x, z] of [[-11, 10], [0, 12], [12, 11]]) {
      k.add(BOX, pick(rand, ['#b8382c', '#2f6f7f', '#d9a24a']), { x, y: -0.3, z, sx: 4, sy: 0.36, sz: 3 });
      k.add(BOX, '#26221f', { x, y: 0.06, z, sx: 1, sy: 0.24, sz: 0.8 });
      for (let i = 0; i < 4; i++) k.add(BLOB, pick(rand, ['#f6f1e4', '#d98ab0', '#7fb554']), { x: x - 0.3 + i * 0.2, y: 0.36, z, sx: 0.2, sy: 0.18, sz: 0.2 });
    }
    cherry(k, rand, -34, 0, 10, 6.4);
    cherry(k, rand, 35, 0, -8, 7);
  });
  set.done();
  const people: Person[] = [];
  for (let i = 0; i < 9; i++) {
    const [a, r] = [i * 0.7, 6 + (i % 3) * 2];
    people.push(i < 5 ? { ...at.at(-8 + Math.cos(a) * r, Math.sin(a) * 5), ry: 0, to: at.at(10 + Math.cos(a) * r, 3 - Math.sin(a) * 5), speed: 2 + (i % 3) * 0.4, size: 0.66 } : { ...at.at([-12, -10, 1, 11, 13][i - 5] ?? 0, 10.6, 0.06), ry: at.turn(i), pose: 'sit', wears: i % 2 ? 'kimono' : undefined });
  }
  stage.people(people, 2202);

  // one shape for all: 1 m from mouth to tail, streaming to +z
  const k = new Kit();
  const rings: [number, number][] = [[0, 0.12], [0.12, 0.155], [0.4, 0.15], [0.7, 0.1], [0.86, 0.055]];
  for (let i = 1; i < rings.length; i++) {
    const [[a, ra], [b, rb]] = [rings[i - 1], rings[i]];
    k.add(new THREE.CylinderGeometry(rb, ra, b - a, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, (a + b) / 2), i === 1 ? '#ffffff' : i % 2 ? '#e4e4e4' : '#c9c9c9');
  }
  for (const s of [-1, 1]) {
    k.add(CYL8, '#ffffff', { x: s * 0.135, y: 0.04, z: 0.09, rz: s * -Math.PI / 2, sx: 0.09, sy: 0.02, sz: 0.09 });
    k.add(BLOB, '#101010', { x: s * 0.155, y: 0.04, z: 0.09, sx: 0.03, sy: 0.05, sz: 0.05 });
    k.add(CONE4, '#ffffff', { y: s * 0.07, z: 0.86, rx: Math.PI / 2 - s * 0.5, sx: 0.03, sy: 0.2, sz: 0.16 });
  }
  const list = poles.flatMap((p, i) => [0, 1, 2, 3].map((n) => ({ ...p, up: p.h - 0.9 - n * 1.55, long: 4.6 - n * 0.75, color: STREAMERS[(n * 2 + i) % STREAMERS.length], phase: i * 1.3 + n * 0.8 })));
  const all = moves(new THREE.InstancedMesh(k.build(stage.solid)!.geometry, stage.solid, list.length));
  all.frustumCulled = false;
  all.castShadow = !stage.o.low;
  list.forEach((s, i) => all.setColorAt(i, new THREE.Color(s.color)));
  stage.group.add(all);
  const [m, q, e, at3, size] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Vector3(), new THREE.Vector3()];
  const wave = (t: number) => {
    list.forEach((s, i) => {
      const p = at.at(s.x, s.z, s.up);
      const gust = 0.5 + 0.5 * Math.sin(t * 0.45 + s.x * 0.05);
      e.set(0.42 - gust * 0.34 + Math.sin(t * 2.3 + s.phase) * 0.1, at.turn(1.25) + Math.sin(t * 1.5 + s.phase) * 0.22, Math.sin(t * 1.9 + s.phase) * 0.12);
      all.setMatrixAt(i, m.compose(at3.set(p.x, p.y, p.z), q.setFromEuler(e), size.set(s.long, s.long, s.long)));
    });
    all.instanceMatrix.needsUpdate = true;
  };
  wave(0);
  return (time, x, z) => {
    all.visible = near(at, x, z, 700);
    if (near(at, x, z, 420)) wave(time);
  };
}

/** a monkey up to its chest in warm water */
function monkey(k: Kit, x: number, y: number, z: number, ry: number, s: number) {
  k.push(x, y, z, ry, 0, s);
  k.add(BLOB, '#9c866a', { y: 0.2, sx: 0.72, sy: 0.9, sz: 0.62 });
  k.add(BLOB, '#a8927a', { y: 0.78, sx: 0.6, sy: 0.58, sz: 0.56 });
  k.add(BLOB, '#e08f7c', { y: 0.76, z: 0.19, sx: 0.38, sy: 0.4, sz: 0.26 });
  for (const e of [-1, 1]) {
    k.add(BLOB, '#2b2523', { x: e * 0.08, y: 0.82, z: 0.315, sx: 0.05, sy: 0.05, sz: 0.03 });
    k.add(BLOB, '#e08f7c', { x: e * 0.29, y: 0.8, sx: 0.12, sy: 0.16, sz: 0.08 });
  }
  k.pop();
}

/** A hot spring among rocks, with a bathhouse, bathers, and monkeys who have it nearly to themselves. */
export function buildSpring(stage: JadeStage): Move {
  const { dusk } = stage.o;
  const at = yard(stage, 'spring');
  const rand = rng(2301);
  const set = kits(stage);
  const pools = [{ x: 6, z: 5, w: 22, d: 15 }, { x: 19, z: -9, w: 12, d: 9 }];
  set.in(at.at(-15, -8), at.ry, () => hall(set.k, set.g, { w: 17, d: 9, h: 3.4, base: 0.6, bays: 5, screens: 'all', wood: DARK_WOOD, dusk }));
  set.in(at, at.ry, () => {
    const { k, g } = set;
    for (const p of pools) {
      k.add(cyl(18), dusk ? '#7f9db0' : '#86cfcb', { x: p.x, y: -0.4, z: p.z, sx: p.w, sy: 0.62, sz: p.d });
      const n = Math.round(p.w * 1.35);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const s = 1.1 + rand() * 0.9;
        boulder(k, pick(rand, ['#7f7b74', '#8f8a80', '#6f6b66']), { x: p.x + (Math.cos(a) * p.w) / 2, y: 0.15, z: p.z + (Math.sin(a) * p.d) / 2, ry: i, sx: s * 1.4, sy: s * (Math.sin(a) > 0.5 ? 0.5 : 0.85), sz: s }, 0.25);
      }
    }
    for (const [x, z, ry, s] of [[1, 6.5, 0.2, 1], [2.4, 6, -0.5, 0.65], [6, 8, 0, 1.05], [11, 4, -0.6, 0.95], [12.4, 5.4, -0.9, 0.6], [16.4, -8, 0.6, 1]]) monkey(k, x, 0, z, ry, s);
    monkey(k, 17.6, 1.05, 7.6, -0.7, 0.9);
    // cloths over the way in, lanterns, a screen of bamboo behind
    for (let i = 0; i < 6; i++) k.add(SLAB, '#2f4f7f', { x: -17 + i * 0.8, y: 3.2, z: -2.2, sx: 0.74, sy: 1.2, sz: 0.05 });
    for (const x of [-21.5, -9]) paperLantern(k, g, dusk, x, 3.7, -2.2, 1.1);
    for (let x = -4; x < 28; x += 0.3) k.add(POLE, pick(rand, ['#c9b566', '#b8aa58', '#a9a653']), { x, y: -0.4, z: -17, sx: 0.27, sy: 3 + rand() * 0.2, sz: 0.27 });
    for (const y of [0.8, 2]) k.add(SLAB, '#8f7a45', { x: 12, y, z: -16.8, sx: 32, sy: 0.12, sz: 0.12 });
    stoneLantern(k, g, dusk, { x: -5, z: 12, size: 1.35 });
    stoneLantern(k, g, dusk, { x: 21, z: 8, size: 1.35 });
    gardenPine(k, rand, 25, 0, 1, 6.4);
    cherry(k, rand, -25, 0, 9, 6.8, ['#cf4a32', '#dd6a34']);
    cherry(k, rand, 1, 0, -12, 6.2);
  });
  set.done();
  stage.people([
    { ...at.at(6.5, 1.5, 0.35), ry: at.turn(0.2), pose: 'swim' },
    { ...at.at(8.6, 2, 0.35), ry: at.turn(-0.5), pose: 'swim' },
    { ...at.at(20.5, -10, 0.35), ry: at.turn(0), pose: 'swim' },
    { ...at.at(-13, 1), ry: at.turn(0.4), wears: 'kimono', shirt: '#4f7fae' },
    { ...at.at(-8, 7), ry: 0, to: at.at(-18, 4), speed: 0.7, wears: 'kimono', shirt: '#d98ab0' },
  ], 2302);
  const { x, y, z } = at.at(8, 2, 0.4);
  return smoke(stage, { x, y, z }, { puffs: 22, size: 1.3, rise: 3.4, spread: 10, thick: 0.13 });
}

/** a crane, red-crowned, 1.4 m tall; `down` when it's after something in the water */
function crane(k: Kit, x: number, y: number, z: number, ry: number, down: boolean) {
  k.push(x, y, z, ry);
  for (const s of [-1, 1]) k.add(cyl(4), '#3a3a40', { x: s * 0.07, y: -0.3, z: s * 0.05, sx: 0.035, sy: 1, sz: 0.035 });
  k.add(BLOB, '#fbfaf5', { y: 0.86, rx: -0.12, sx: 0.36, sy: 0.38, sz: 0.76 });
  k.add(CONE8, '#26262c', { y: 0.86, z: -0.28, rx: -Math.PI / 2 - 0.35, sx: 0.28, sy: 0.42, sz: 0.2 });
  const neck = down ? [v(0, 0.92, 0.3), v(0, 0.72, 0.6), v(0, 0.36, 0.72)] : [v(0, 0.92, 0.3), v(0, 1.2, 0.42), v(0, 1.5, 0.36)];
  k.tube(cyl(5), '#fbfaf5', neck[0], neck[1], 0.1);
  k.tube(cyl(5), '#26262c', neck[1], neck[2], 0.075);
  k.add(BLOB, '#fbfaf5', { x: 0, y: neck[2].y, z: neck[2].z + 0.03, sx: 0.12, sy: 0.12, sz: 0.17 });
  k.add(BLOB, '#d8302a', { x: 0, y: neck[2].y + 0.05, z: neck[2].z + 0.03, sx: 0.09, sy: 0.05, sz: 0.11 });
  k.add(CONE4, '#8a8a6a', { x: 0, y: neck[2].y - (down ? 0.05 : 0.01), z: neck[2].z + 0.1, rx: down ? Math.PI * 0.8 : Math.PI / 2, sx: 0.035, sy: 0.24, sz: 0.035 });
  k.pop();
}

/** Cranes wading at the edge of the pond and the river. */
export function buildCranes(stage: JadeStage) {
  const { jade } = stage.o;
  const rand = rng(2401);
  const set = kits(stage);
  let n = 0;
  for (let tries = 0; tries < 900 && n < 22; tries++) {
    // by the pond, where they're seen from the road
    const { x, z } = jade.beside(jade.bridgeD - 80 + rand() * 330, 14 + rand() * 120);
    const edge = jade.water(x, z)?.edge ?? 99;
    if (edge > 1.5 || edge < -3.5 || jade.bridgeDist(x, z) < 22) continue;
    const flock = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < flock; i++) {
      const [cx, cz] = [x + (rand() - 0.5) * 5, z + (rand() - 0.5) * 5];
      crane(set.k, cx, Math.max(jade.level - 0.25, stage.o.ground(cx, cz)), cz, rand() * 6.3, rand() < 0.35);
      n++;
    }
  }
  set.done();
}

/** The road here from the lake: a red gate where it sets out, and stone lanterns that stand closer the nearer you get. */
export function buildLanternRoad(stage: JadeStage) {
  const { dusk } = stage.o;
  const { route } = worldRoads().roads.lakeToJade;
  const place = (d: number, l: number, set: ReturnType<typeof kits>, draw: () => void) => {
    const p = routeAt(route, d);
    set.in({ x: p.x - p.dz * l, y: l ? stage.o.ground(p.x - p.dz * l, p.z + p.dx * l) : p.y, z: p.z + p.dx * l }, Math.atan2(p.dx, p.dz), draw);
  };
  const gate = kits(stage);
  place(150, 0, gate, () => torii(gate.k, 12.4, 9, { feet: 2.2 }));
  gate.done();
  let set = kits(stage);
  let from = 0;
  for (let d = 185, step = 74; d < route.lengthM - 170; d += step, step = Math.max(24, step * 0.94)) {
    for (const s of [-1, 1]) place(d, s * 6.1, set, () => stoneLantern(set.k, set.g, dusk, { size: 1.3 }));
    if (d - from > 260) {
      set.done();
      [set, from] = [kits(stage), d];
    }
  }
  set.done();
}
