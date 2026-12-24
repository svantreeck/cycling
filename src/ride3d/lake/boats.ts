/** Boats: sails out on the lake, the harbour with its jetties and lighthouse, and the steamer. */
import * as THREE from 'three';
import { FALLS, lakeD, SQUARE } from '../../game/lakeLoop';
import { routeAt } from '../../game/routes';
import { BOX, CONE4, CONE8, CYL12, CYL8, Kit, pick, rng } from '../kit';
import type { Stage } from '../stage';

export const HULLS = ['#ffffff', '#2f5f8a', '#b8432f', '#f1e6cc', '#3f7a68', '#7a4a32', '#e8b23a'];
const SAILS = ['#d9483b', '#e8b23a', '#2f7fb0', '#e07a4a', '#2fb0a8'];
/** a hull narrowing towards its keel */
const HULL = new THREE.CylinderGeometry(0.5, 0.3, 1, 6).translate(0, 0.5, 0);
/** the wind: which way the boats under sail are heading, give or take */
const HEADING = 0.6;

function sailShape(...corners: [number, number, number][]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
  return g;
}
/** the mainsail and the jib of a boat 1 m long */
const MAIN = sailShape([0, 1.32, 0.06], [0, 0.2, 0.05], [0.12, 0.2, -0.5]);
const JIB = sailShape([0, 1.135, 0.1], [0, 0.18, 0.12], [0.08, 0.18, 0.6]);

export interface BoatSpec {
  x: number;
  /** the height of the water */
  y: number;
  z: number;
  ry: number;
  /** m */
  long: number;
  hull: string;
  /** none, if its sails are down */
  sail?: string;
}

/** A sailing boat, bow towards +z. */
export function boat(k: Kit, { x, y, z, ry, long, hull, sail }: BoatSpec) {
  k.push(x, y, z, ry);
  k.add(HULL, hull, { y: 0.35, z: -long / 2, rx: Math.PI / 2, sx: long * 0.34, sy: long, sz: long * 0.2 });
  k.add(CONE8, hull, { y: 0.35, z: long / 2 - 0.02, rx: Math.PI / 2, sx: long * 0.34, sy: long * 0.28, sz: long * 0.2 });
  k.add(BOX, '#e8dcc0', { y: long * 0.09 + 0.25, z: -long * 0.1, sx: long * 0.2, sy: long * 0.07, sz: long * 0.35 });
  k.add(CYL8, '#d8cdb8', { y: 0.4, z: long * 0.08, sx: 0.14, sy: long * 1.35, sz: 0.14 });
  if (sail) {
    k.add(MAIN, sail, { sx: long, sy: long, sz: long });
    k.add(JIB, sail === '#ffffff' ? '#f4ead4' : '#ffffff', { sx: long, sy: long, sz: long });
  }
  k.pop();
}

/** One out sailing: most sails are white. */
export function sailingBoat(k: Kit, rand: () => number, at: { x: number; y: number; z: number }) {
  boat(k, { ...at, ry: HEADING + (rand() - 0.5) * 1.1, long: 6.5 + rand() * 5.5, hull: pick(rand, HULLS), sail: rand() < 0.65 ? '#ffffff' : pick(rand, SAILS) });
}

export function buildBoats(stage: Stage) {
  const { lake, route } = stage.o;
  const rand = rng(307);
  const y = lake.level;
  const k = new Kit();
  // all over the lake, more of them towards the shore, but not by the falls or in the harbour
  for (let i = 0, n = 0; i < 900 && n < 70; i++) {
    const [sx, sz] = pick(rand, lake.shoreline);
    const u = 0.1 + rand() ** 1.4 * 0.85;
    const at = { x: sx * (1 - 0.45 * u), y, z: sz + (80 - sz) * u };
    if (lake.edge(at.x, at.z) > -55 || Math.hypot(at.x - FALLS[0], at.z - FALLS[1]) < 170 || lake.town(at.x, at.z) < 110) continue;
    n++;
    sailingBoat(k, rand, at);
  }

  // jetties along the harbour street, with boats moored to them
  const lakeward = (d: number) => {
    const p = routeAt(route, d);
    return Math.atan2(-p.dz, p.dx);
  };
  for (const d of [-270, -215, -160, -105, -50, 5]) {
    const ry = lakeward(d);
    const p = stage.side(d, 45);
    k.push(p.x, y, p.z, ry);
    k.add(BOX, '#8a6a4c', { y: 0.9, sx: 2.2, sy: 0.25, sz: 40 });
    for (let z = -19; z < 20; z += 5) for (const e of [-1, 1]) k.add(BOX, '#5f4632', { x: e, y: -2, z, sx: 0.28, sy: 3.9, sz: 0.28 });
    k.pop();
    for (let l = 33; l < 64; l += 7)
      for (const e of [-1, 1]) {
        if (rand() > 0.8) continue;
        const { x, z } = stage.side(d + e * 5.2, l);
        boat(k, { x, y, z, ry: ry + (Math.PI / 2) * e, long: 6.5 + rand() * 2, hull: pick(rand, HULLS) });
      }
  }

  // a mole off the promenade with a lighthouse on the end, and the steamer coming in
  const mole = lakeD(SQUARE.x0, -150);
  const m = stage.side(mole, 70);
  k.push(m.x, y, m.z, lakeward(mole));
  k.add(BOX, '#a39a8a', { y: -4, sx: 7, sy: 6, sz: 90 });
  for (let i = 0; i < 5; i++) k.add(CYL12, i % 2 ? '#c8402f' : '#ffffff', { y: 2 + i * 3.4, z: 40, sx: 5 - i * 0.45, sy: 3.4, sz: 5 - i * 0.45 });
  k.add(CYL12, '#2e3a40', { y: 19, z: 40, sx: 4.2, sy: 0.4, sz: 4.2 });
  k.add(CYL8, '#ffe9a0', { y: 19.4, z: 40, sx: 2.2, sy: 2, sz: 2.2 });
  k.add(CONE8, '#c8402f', { y: 21.4, z: 40, sx: 3.2, sy: 2, sz: 3.2 });
  k.pop();
  const s = stage.side(mole, 330);
  k.push(s.x, y, s.z, 1.1);
  k.add(BOX, '#ffffff', { y: -0.5, sx: 7, sy: 3, sz: 34 });
  k.add(CONE4, '#ffffff', { y: 1, z: 17, rx: Math.PI / 2, sx: 7, sy: 7, sz: 3 });
  k.add(BOX, '#f1e6cc', { y: 2.5, z: -1, sx: 5.8, sy: 2.4, sz: 24 });
  k.add(BOX, '#3d4a5c', { y: 3.2, z: -1, sx: 5.9, sy: 1, sz: 22 });
  k.add(BOX, '#ffffff', { y: 4.9, z: 2, sx: 5, sy: 2.2, sz: 12 });
  k.add(CYL12, '#c8402f', { y: 6, z: -3, sx: 2.2, sy: 5, sz: 2.2 });
  k.pop();
  stage.put(k.build(stage.solid));
}
