/** The harbor: jetties with the boats that lie at them, a mole of rough stone with the lighthouse on its end, and what stands on the quay. */
import * as THREE from 'three/webgpu';
import { routeAt } from '../../game/routes';
import { streetLamp } from '../camp';
import { lit as litColor } from '../coverings';
import { BLOB, BOX, CYL12, cyl, CYL8, DOME, Kit, pick, rng, shade, SLAB, WHEEL } from '../kit';
import { boulder } from '../rocks';
import type { Stage } from '../stage';
import { block, drum, fitted } from '../walls';
import { boat, fishingBoat, HULLS, LINE, MOLE_D, netPile, rowingBoat } from './boats';
import { HARBOR, QUAY_OUT_M } from './land';

const JETTIES = [-270, -215, -160, -105, -50, 5];
/** how far from the road they begin and end, and how high they stand over the water (m) */
const JETTY = { from: QUAY_OUT_M - 1, to: QUAY_OUT_M + 39, up: 0.6, wide: 2.4 };
/** berths along them, this far apart, on both sides (m) */
const BERTH_M = 7;
/** boats lie along the quay as well, from here to here, clear of the jetties by so much, and a little off the wall (m) */
const ALONGSIDE = { from: -335, to: 112, clear: 3.4, off: 0.4 };
const PILE = '#6b513c';
const IRON = '#2b2e36';
const ROCKS = ['#8f8a80', '#9c958a', '#827d76', '#a59c8e'];

/** the direction out onto the lake from the road */
const outward = (stage: Stage, d: number) => {
  const p = routeAt(stage.o.route, d);
  return Math.atan2(-p.dz, p.dx);
};

export function buildHarbor(stage: Stage) {
  // each a mesh of its own, so that those out of view or far off cost little
  const part = (draw: (k: Kit, lit: Kit) => void) => {
    const [k, lit] = [new Kit(), new Kit()];
    draw(k, lit);
    stage.put(k.build(stage.solid));
    stage.putLights(lit.build(stage.glow));
  };
  JETTIES.forEach((d, i) =>
    part((k, lit) => {
      jetty(stage, k, lit, d, rng(401 + i));
      if (!i) alongside(stage, k, ALONGSIDE.from, d, rng(421));
      alongside(stage, k, d, JETTIES[i + 1] ?? ALONGSIDE.to, rng(422 + i));
    }),
  );
  part((k, lit) => mole(stage, k, lit));
  part((k) => quay(stage, k));
}

function jetty(stage: Stage, k: Kit, lit: Kit, d: number, rand: () => number) {
  const y = stage.o.lake.level;
  const ry = outward(stage, d);
  const at = stage.side(d, JETTY.from);
  const long = JETTY.to - JETTY.from;
  const glow = stage.o.dusk ? lit : k;
  for (const kit of [k, lit]) kit.push(at.x, y, at.z, ry);
  // boards across it, on beams along it
  const boards = fitted(new THREE.BoxGeometry(JETTY.wide, 0.12, long).translate(0, 0, long / 2));
  k.cover('planks', boards, litColor({ of: 'planks', color: '#a98d6d' }), { y: JETTY.up - 0.06 });
  for (const e of [-1, 1]) k.add(BOX, PILE, { x: e * 0.95, y: JETTY.up - 0.36, z: long / 2, sx: 0.2, sy: 0.24, sz: long });
  for (let z = 1, i = 0; z < long; z += 4.7, i++) {
    for (const e of [-1, 1]) {
      const high = i % 2 ? 0.95 : 0.1;
      k.add(CYL8, PILE, { x: e * 1.27, y: -4, z, sx: 0.32, sy: 4 + JETTY.up + high, sz: 0.32 });
      if (i % 2) k.add(CYL8, '#f1ede2', { x: e * 1.27, y: JETTY.up + high, z, sx: 0.36, sy: 0.1, sz: 0.36 });
      // weed on them, as high as the water has stood
      k.add(CYL8, '#4c5a3a', { x: e * 1.27, y: -0.3, z, sx: 0.35, sy: 0.62, sz: 0.35 });
    }
    for (const [e, at] of [[-1, z], [1, z + 0.1]]) k.tube(BOX, PILE, new THREE.Vector3(e * 1.2, -0.4, at), new THREE.Vector3(-e * 1.2, JETTY.up - 0.3, at), 0.12);
  }
  // it's just a step down from the quay, which has a broad stone there
  block(k, '#aaa190', JETTY.wide + 0.4, 3 + stage.o.lake.townY - y, 1.3, { y: -3, z: 0.7 });
  // a lamp, a life ring and a ladder at the end, and what the boats have left on it
  k.add(CYL8, IRON, { x: 0.9, y: JETTY.up, z: long - 0.5, sx: 0.12, sy: 2.7, sz: 0.12 });
  glow.add(BLOB, stage.o.dusk ? '#ffd98a' : '#f4ecd2', { x: 0.9, y: JETTY.up + 2.9, z: long - 0.5, sx: 0.4, sy: 0.4, sz: 0.4 });
  k.add(BOX, '#f1ede2', { x: -0.9, y: JETTY.up, z: long - 0.4, sx: 0.1, sy: 1.35, sz: 0.1 });
  k.add(WHEEL, '#e0563c', { x: -0.9, y: JETTY.up + 1.05, z: long - 0.5, sx: 0.95, sy: 0.95, sz: 2.4 });
  for (const e of [-0.25, 0.25]) k.add(BOX, IRON, { x: e, y: -0.6, z: long + 0.08, sx: 0.06, sy: 1.4 + JETTY.up, sz: 0.06 });
  for (let i = 0; i < 4; i++) k.add(BOX, IRON, { y: -0.3 + i * 0.3, z: long + 0.08, sx: 0.5, sy: 0.05, sz: 0.05 });
  for (let z = 9; z < long - 3; z += 6 + rand() * 5) {
    const x = (rand() < 0.5 ? -1 : 1) * 0.75;
    const what = rand();
    if (what < 0.35) crate(k, rand, x, JETTY.up, z);
    else if (what < 0.6) coil(k, x, JETTY.up, z);
    else if (what < 0.85) lobsterPot(k, x, JETTY.up, z, rand());
    else netPile(k, rand, x, JETTY.up, z, 0.6);
  }
  k.pop();
  lit.pop();

  for (let l = JETTY.from + 8; l < JETTY.to - 1; l += BERTH_M)
    for (const e of [-1, 1]) {
      if (rand() > 0.84) continue;
      const kind = rand();
      const long = kind < 0.55 ? 6.5 + rand() * 2 : kind < 0.8 ? 6.8 + rand() * 1.4 : 4.2 + rand() * 0.6;
      // her stern lies just off the boards
      const { x, z } = stage.side(d + e * (JETTY.wide / 2 + 0.75 + long / 2), l);
      const spec = { x, y, z, ry: ry + (Math.PI / 2) * e, long, hull: pick(rand, HULLS), near: true };
      if (kind < 0.55) boat(k, spec);
      else if (kind < 0.8) fishingBoat(k, rand, spec);
      else rowingBoat(k, spec);
      for (const s of [-1, 1]) {
        const [from, to] = [stage.side(d + e * (JETTY.wide / 2 + 0.95), l + s * long * 0.09), stage.side(d + e * (JETTY.wide / 2), l + s * 1.5)];
        k.tube(LINE, '#d9cdb0', from.setY(y + long * 0.1), to.setY(y + JETTY.up), 0.045);
      }
    }
}

/** Those that lie along the quay, in full view of the road, from one jetty to the next. */
function alongside(stage: Stage, k: Kit, from: number, to: number, rand: () => number) {
  const { level: y, townY } = stage.o.lake;
  const p = routeAt(stage.o.route, (from + to) / 2);
  const along = Math.atan2(p.dx, p.dz);
  for (let d = from + ALONGSIDE.clear; ; ) {
    const [fishes, long] = [rand() < 0.45, 6.8 + rand() * 2.2];
    if (d + long > to - ALONGSIDE.clear) return;
    const { x, z } = stage.side(d + long / 2, QUAY_OUT_M + ALONGSIDE.off + long * (fishes ? 0.2 : 0.18));
    const spec = { x, y, z, ry: along + (rand() < 0.5 ? Math.PI : 0), long, hull: pick(rand, HULLS), near: true };
    if (fishes) fishingBoat(k, rand, spec);
    else boat(k, spec);
    for (const e of [-1, 1]) {
      const [own, wall] = [stage.side(d + long * (0.5 + e * 0.46), QUAY_OUT_M + ALONGSIDE.off + long * 0.16), stage.side(d + long * 0.5 + e * (long * 0.5 + 0.9), QUAY_OUT_M)];
      k.tube(LINE, '#d9cdb0', own.setY(y + long * 0.11), wall.setY(townY + 0.1), 0.045);
    }
    d += long + 2 + rand() * 6;
  }
}

function crate(k: Kit, rand: () => number, x: number, y: number, z: number) {
  const ry = rand() * 0.6;
  for (let i = 0, n = 1 + Math.floor(rand() * 2.6); i < n; i++) {
    k.push(x, y + i * 0.4, z, ry + i * 0.3);
    k.add(BOX, pick(rand, ['#b98f5c', '#a87f50', '#3f78a0']), { sx: 0.75, sy: 0.38, sz: 0.55 });
    k.add(BOX, '#5a4330', { y: 0.34, sx: 0.65, sy: 0.05, sz: 0.45 });
    for (const e of [-1, 1]) k.add(BOX, '#8a6a46', { x: e * 0.3, y: 0.02, sx: 0.08, sy: 0.34, sz: 0.59 });
    k.pop();
  }
}

function coil(k: Kit, x: number, y: number, z: number) {
  for (const [up, s] of [[0.05, 1], [0.12, 0.92], [0.19, 0.8]]) k.add(WHEEL, '#d6c79c', { x, y: y + up, z, rx: Math.PI / 2, sx: s * 0.95, sy: s * 0.95, sz: 1.3 });
}

const HOOP = new THREE.TorusGeometry(0.3, 0.025, 4, 8, Math.PI);
function lobsterPot(k: Kit, x: number, y: number, z: number, ry: number) {
  k.push(x, y, z, ry);
  k.add(BOX, '#8a6a46', { sx: 0.62, sy: 0.06, sz: 0.9 });
  for (const at of [-0.42, 0, 0.42]) k.add(HOOP, '#8a6a46', { y: 0.05, z: at });
  for (const a of [0.35, 1.1, Math.PI / 2, 2.04, 2.8]) k.add(SLAB, '#a5845a', { x: Math.cos(a) * 0.3, y: 0.05 + Math.sin(a) * 0.3, sx: 0.04, sy: 0.04, sz: 0.9 });
  k.pop();
}

/** Rough stone heaped along a paved walk, with a parapet toward the open lake, and the lighthouse. */
function mole(stage: Stage, k: Kit, lit: Kit) {
  const { lake, dusk } = stage.o;
  const rand = rng(433);
  const y = lake.level;
  const top = lake.townY - 0.05 - y;
  const at = stage.side(MOLE_D, QUAY_OUT_M - 1);
  const [long, wide, end] = [92, 6.4, 85];
  for (const kit of [k, lit]) kit.push(at.x, y, at.z, outward(stage, MOLE_D));
  block(k, '#a89f8f', wide, top + 4, long, { y: -4, z: long / 2 });
  k.cover('flags', fitted(new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2).translate(0, 0, long / 2)), litColor({ of: 'flags', color: '#b9b0a0' }), { y: top + 0.02 });
  for (const e of [-1, 1]) k.add(BOX, '#c9c0af', { x: e * (wide / 2 - 0.2), y: top - 0.25, z: long / 2, sx: 0.5, sy: 0.4, sz: long + 0.1 });
  block(k, '#b0a797', 0.6, 1.1, long - 17, { x: -wide / 2 + 0.35, y: top, z: long / 2 - 5.5 });
  k.add(BOX, '#d2c9b8', { x: -wide / 2 + 0.35, y: top + 1.1, z: long / 2 - 5.5, sx: 0.8, sy: 0.14, sz: long - 16.8 });
  // it slopes down into the water in two rows, round the end as well
  const heap = (x: number, z: number, h: number) => {
    const size = 1.9 + rand() * 1.1;
    boulder(k, pick(rand, ROCKS), { x, y: h + rand() * 0.4, z, rx: rand(), ry: rand() * 6, sx: size * (1 + rand() * 0.4), sy: size * 0.85, sz: size });
  };
  for (const [out, h] of [[0.4, top - 0.9], [1.9, -0.75]]) {
    for (let z = 3; z < long; z += 2.1) for (const e of [-1, 1]) heap(e * (wide / 2 + out + rand() * 0.6), z + rand(), h);
    for (let i = 0, n = 7 + Math.round(out * 2); i <= n; i++) heap(Math.cos((i / n) * Math.PI) * (wide / 2 + out), long + Math.sin((i / n) * Math.PI) * (out + 0.8), h);
  }
  // bollards and lamps along it
  for (let z = 8; z < end - 6; z += 14) {
    bollard(k, wide / 2 - 0.75, top, z);
    streetLamp(k, dusk ? lit : k, -wide / 2 + 1.1, top, z + 7, dusk);
  }

  lighthouse(k, dusk ? lit : k, top, end, dusk);
  k.pop();
  lit.pop();
}

const SIDES = 16;
function lighthouse(k: Kit, glow: Kit, y: number, z: number, dusk: boolean) {
  drum(k, '#a89f8f', 6.2, 1.5, { y, z }, 6.4, SIDES);
  k.add(cyl(SIDES), '#cfc6b5', { y: y + 1.5, z, sx: 6.4, sy: 0.22, sz: 6.4 });
  // it narrows to the gallery, in bands of red and white
  const [foot, head, high, bands] = [4.9, 3.3, 16, 5];
  const across = (u: number) => foot + (head - foot) * u;
  for (let i = 0; i < bands; i++) drum(k, i % 2 ? '#c8402f' : '#f7f3ea', across((i + 1) / bands), high / bands, { y: y + 1.7 + (i * high) / bands, z }, across(i / bands), SIDES, 'plaster');
  // the door is toward the quay, with steps up to it, and a window over it on every other floor
  k.add(BOX, '#d9d0be', { y: y + 1.6, z: z - foot / 2 + 0.05, sx: 1.7, sy: 2.9, sz: 0.5 });
  k.add(BOX, '#24425f', { y: y + 1.7, z: z - foot / 2 - 0.02, sx: 1.15, sy: 2.4, sz: 0.5 });
  for (let i = 0; i < 5; i++) k.add(BOX, '#b9b0a0', { y: y + i * 0.3, z: z - 4.6 + i * 0.34, sx: 1.9, sy: 0.3, sz: 0.5 });
  for (const [a, u] of [[Math.PI, 0.42], [Math.PI, 0.72], [Math.PI / 2, 0.3], [Math.PI / 2, 0.6], [-Math.PI / 2, 0.42], [-Math.PI / 2, 0.8], [0, 0.55]]) {
    const r = across(u) / 2;
    k.add(SLAB, '#e6decd', { x: Math.sin(a) * r, y: y + 1.7 + u * high, z: z + Math.cos(a) * r, ry: a, sx: 0.85, sy: 1.25, sz: 0.24 });
    glow.add(SLAB, dusk ? '#ffd98a' : '#46606f', { x: Math.sin(a) * (r + 0.03), y: y + 1.7 + u * high, z: z + Math.cos(a) * (r + 0.03), ry: a, sx: 0.55, sy: 0.95, sz: 0.24 });
  }
  // the gallery on its brackets, with a railing
  const up = y + 1.7 + high;
  k.add(cyl(SIDES, 0.5), '#e6decd', { y: up - 0.5, z, sx: 3.9, sy: 0.5, sz: 3.9 });
  k.add(cyl(SIDES), IRON, { y: up, z, sx: 5, sy: 0.2, sz: 5 });
  const ring = new THREE.TorusGeometry(0.5, 0.009, 4, SIDES).rotateX(Math.PI / 2);
  for (const h of [0.65, 1.15]) k.add(ring, IRON, { y: up + h, z, sx: 4.8, sy: 4.8, sz: 4.8 });
  for (let i = 0; i < SIDES; i++) k.add(BOX, IRON, { x: Math.sin((i / SIDES) * 2 * Math.PI) * 2.4, y: up + 0.2, z: z + Math.cos((i / SIDES) * 2 * Math.PI) * 2.4, sx: 0.07, sy: 0.98, sz: 0.07 });
  // the lantern room: glass between iron bars, the lens inside it
  k.add(CYL12, '#f7f3ea', { y: up + 0.2, z, sx: 2.7, sy: 0.7, sz: 2.7 });
  glow.add(cyl(8), dusk ? '#fff0b8' : '#a9cbd6', { y: up + 0.9, z, sx: 2.2, sy: 1.9, sz: 2.2 });
  for (let i = 0; i < 8; i++) k.add(BOX, IRON, { x: Math.sin(((i + 0.5) / 8) * 2 * Math.PI) * 1.16, y: up + 0.9, z: z + Math.cos(((i + 0.5) / 8) * 2 * Math.PI) * 1.16, ry: ((i + 0.5) / 8) * 2 * Math.PI, sx: 0.1, sy: 1.9, sz: 0.1 });
  k.add(cyl(8), IRON, { y: up + 1.8, z, sx: 2.4, sy: 0.07, sz: 2.4 });
  k.add(CYL12, '#c8402f', { y: up + 2.8, z, sx: 3.1, sy: 0.18, sz: 3.1 });
  k.add(DOME, '#c8402f', { y: up + 2.95, z, sx: 2.9, sy: 2.4, sz: 2.9 });
  k.add(BLOB, '#d9b04a', { y: up + 4.3, z, sx: 0.45, sy: 0.45, sz: 0.45 });
  k.add(BOX, IRON, { y: up + 4.4, z, sx: 0.06, sy: 1.5, sz: 0.06 });
}

/** an iron bollard to tie up to */
function bollard(k: Kit, x: number, y: number, z: number) {
  k.add(cyl(8, 0.36), IRON, { x, y, z, sx: 0.5, sy: 0.62, sz: 0.5 });
  k.add(CYL8, shade(IRON, 1.3), { x, y: y + 0.6, z, sx: 0.58, sy: 0.16, sz: 0.58 });
}

/** along the edge of the harbor street */
function quay(stage: Stage, k: Kit) {
  const rand = rng(457);
  const y = stage.o.lake.townY - 0.06;
  const z = HARBOR.z1 - 1.6;
  for (let x = 1712; x < 2165; x += 13) bollard(k, x, y, z);
  // where the fishermen land their catch
  for (let x = 1722; x < 2160; x += 9 + rand() * 16) {
    const at = z - 0.6 - rand() * 1.2;
    const what = rand();
    if (what < 0.4) for (const dx of [0, 0.95]) crate(k, rand, x + dx, y, at);
    else if (what < 0.65) for (const [dx, up] of [[0, 0], [1, 0], [0.5, 0.36]]) lobsterPot(k, x + dx * 0.75, y + up, at, 0);
    else if (what < 0.85) netPile(k, rand, x, y, at, 0.9);
    else coil(k, x, y, at);
  }
}
