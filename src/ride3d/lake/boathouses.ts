/** Boathouses along the shore between the town and the beach: painted timber on piles, each with a dock and its boats. */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../../game/routes';
import { streetLamp } from '../camp';
import { drape } from '../cloth';
import type { Person } from '../folk';
import { BOX, CYL8, cyl, Kit, pick, rng, SLAB, type Col } from '../kit';
import type { Placed } from '../landmarkPlan';
import { BLOOMS, door, onWall, pane } from '../openings';
import { gable } from '../roofs';
import type { Stage } from '../stage';
import type { Terrain } from '../terrain';
import { block, face, fitted } from '../walls';
import { HULLS, rowingBoat } from './boats';

/** the shore has to be this near the road for one to be worth seeing, and there's at least so much between them (m) */
const SHORE_L = [24, 60];
const APART_M = 640;
/** from a road higher above the lake than this, only a roof could be seen (m) */
const HIGH_M = 9;
const MOST = 12;
/** the ground each takes up, round its middle (m) */
export const BOATHOUSE_R = 11;

export interface Boathouse {
  /** the middle of its back wall, at the water's edge, and the height of the water */
  x: number;
  y: number;
  z: number;
  /** it looks out over the water */
  ry: number;
  /** how far along the road it is */
  d: number;
}

export function planBoathouses(route: Route, terrain: Terrain, plan: Placed[]): Boathouse[] {
  const lake = terrain.lake;
  if (!lake) return [];
  const houses: Boathouse[] = [];
  let last = -Infinity;
  for (let d = 0; d < route.lengthM && houses.length < MOST; d += 15) {
    if (d - last < APART_M) continue;
    const p = routeAt(route, d);
    for (const side of [1, -1]) {
      const at = (l: number) => ({ x: p.x - p.dz * l * side, z: p.z + p.dx * l * side });
      let l = SHORE_L[0];
      if (lake.edge(at(l).x, at(l).z) < 0) continue;
      while (l < SHORE_L[1] && lake.edge(at(l).x, at(l).z) > 0) l += 0.5;
      const { x, z } = at(l);
      if (l >= SHORE_L[1] || terrain.nearest(x, z).dist < SHORE_L[0]) continue;
      if (lake.town(x, z) < 45 || lake.isResort(x, z, 45) || lake.isCliff(x, z) || lake.isSand(x, z) || lake.isZigzag(x, z)) continue;
      if (plan.some((o) => Math.hypot(o.x - x, o.z - z) < BOATHOUSE_R + 16)) continue;
      const water = lake.water(x, z);
      if (!water || p.y - water.level > HIGH_M) continue;
      // straight out from the shore
      const [ex, ez] = [lake.edge(x + 2, z) - lake.edge(x - 2, z), lake.edge(x, z + 2) - lake.edge(x, z - 2)];
      const ry = Math.atan2(-ex, -ez);
      const [ox, oz] = [Math.sin(ry), Math.cos(ry)];
      // low land behind it, and open water before it
      const land = terrain.heightAt(x - ox * 5, z - oz * 5) - water.level;
      if (land < 0.1 || land > 2.6 || lake.edge(x + ox * 14, z + oz * 14) > -8) continue;
      houses.push({ x, y: water.level, z, ry, d });
      last = d;
      break;
    }
  }
  return houses;
}

const PAINTS: [Col, Col][] = [['#b5473a', '#f3ead2'], ['#4d8f97', '#f6f1e4'], ['#e9dcb8', '#3f6f8a'], ['#6f8f5a', '#f3ead2'], ['#3f638c', '#f6f1e4']];
const PILE = '#6b513c';

export const buildBoathouses = (stage: Stage, houses: Boathouse[]) =>
  houses.forEach((at, i) => {
    const { dusk, ground } = stage.o;
    const rand = rng(1200 + i * 17);
    const k = new Kit();
    const g = dusk ? new Kit() : k;
    for (const kit of new Set([k, g])) kit.push(at.x, at.y, at.z, at.ry);
    const [paint, trim] = PAINTS[i % PAINTS.length];
    const window = dusk ? '#ffcf7a' : '#5c7f93';
    const [w, long, up, high] = [5.6, 8.6, 1, 2.7];
    const mid = long / 2 - 0.6;
    const planks = { of: 'planks', color: paint } as const;
    // piles, the walls on them, and the side to the lake left open for the boat
    for (const x of [-w / 2, w / 2]) for (let z = 0; z < 4; z++) k.add(CYL8, PILE, { x, y: -3.4, z: 0.4 + z * 2.4, sx: 0.32, sy: 4.4, sz: 0.32 });
    for (const e of [-1, 1]) block(k, paint, 0.2, high, long, { x: (e * w) / 2, y: up - 0.4, z: mid }, 'planks');
    block(k, paint, w, high, 0.2, { y: up - 0.4, z: mid - long / 2 }, 'planks');
    block(k, '#b7ab92', w + 0.3, 2.4, 0.9, { y: up - 2.7, z: mid - long / 2 });
    k.add(BOX, '#2f3a44', { y: 0.12, z: mid - long / 2 + 0.2, sx: w - 0.3, sy: up + high - 0.6, sz: 0.1 });
    const top = up - 0.4 + high;
    k.push(0, 0, mid, Math.PI / 2);
    gable(k, i % 2 ? { of: 'shake', color: '#8a7258' } : { of: 'clay', color: '#b4593c' }, { w: long, d: w, h: 2.5, y: top, trim, wall: planks, over: 0.6, eaves: 0.6 });
    k.pop();
    for (const x of [-w / 2, w / 2]) for (const z of [mid - long / 2, mid + long / 2]) k.add(BOX, trim, { x, y: up - 0.4, z, sx: 0.28, sy: high, sz: 0.28 });
    k.add(BOX, trim, { y: top - 0.2, z: mid + long / 2, sx: w + 0.1, sy: 0.24, sz: 0.24 });
    // toward the road: a door, two windows, one up in the gable
    onWall(k, g, 0, up - 0.3, mid - long / 2 - 0.1, Math.PI, () => door(k, 1, 2, trim, '#b7ab92', trim));
    for (const x of [-1.75, 1.75]) onWall(k, g, x, up + 1, mid - long / 2 - 0.1, Math.PI, () => pane(k, g, 0.8, 1, { window, trim, box: pick(rand, BLOOMS) }));
    onWall(k, g, 0, top + 0.95, mid - long / 2 - 0.1, Math.PI, () => pane(k, g, 0.7, 0.8, { window, trim }));
    for (const e of [-1, 1]) for (const z of [1.4, 4.8]) onWall(k, g, e * (w / 2 + 0.1), up + 1, z, (e * Math.PI) / 2, () => pane(k, g, 0.9, 1, { window, trim, shutters: trim }));
    // a boat inside, its bow out in the light: one without a mast
    rowingBoat(k, { x: 0, y: -0.05, z: mid + 1.8, ry: 0, long: 6, hull: HULLS[1 + (i % 6)] });

    // the dock down one side, with somewhere to sit at its end
    const e = i % 2 ? -1 : 1;
    const dock = e * (w / 2 + 1.35);
    const boards = { of: 'planks', color: '#a08462' } as const;
    face(k, boards, fitted(new THREE.BoxGeometry(2.1, 0.14, 15.5)), { x: dock, y: up - 0.3, z: 5.9 });
    face(k, boards, fitted(new THREE.BoxGeometry(4.6, 0.14, 2.6)), { x: dock + e * 1.2, y: up - 0.29, z: 14.4 });
    for (let z = 1; z < 14; z += 3.1) for (const s of [-1, 1]) k.add(CYL8, PILE, { x: dock + s * 1.05, y: -3.6, z, sx: 0.24, sy: 4.6 + (s === e ? 0.5 : 0), sz: 0.24 });
    for (const x of [dock - 0.9, dock + e * 1.2 + 2.1 * e]) k.add(CYL8, PILE, { x, y: -3.6, z: 15.4, sx: 0.24, sy: 4.4, sz: 0.24 });
    const deck = up - 0.22;
    streetLamp(k, g, dock + e * 0.7, deck, 13.6, dusk);
    for (const s of [0, 1]) {
      // two slatted chairs that look at the water
      k.push(dock + e * (1.6 + s * 1.05), deck, 14.3, (s ? -0.2 : 0.15) * e);
      const c = pick(rand, ['#f6f1e4', '#d9483b', '#3d7fb5', '#e8b23a']);
      k.add(SLAB, c, { y: 0.36, z: 0.05, rx: 0.14, sx: 0.62, sy: 0.05, sz: 0.62 });
      k.add(SLAB, c, { y: 0.74, z: -0.36, rx: -0.35, sx: 0.62, sy: 0.85, sz: 0.05 });
      for (const x of [-0.36, 0.36]) {
        k.add(SLAB, c, { x, y: 0.56, z: 0.02, sx: 0.13, sy: 0.04, sz: 0.75 });
        for (const z of [-0.24, 0.32]) k.add(BOX, c, { x, z, sx: 0.06, sy: 0.55, sz: 0.08 });
      }
      k.pop();
    }
    rowingBoat(k, { x: dock + e * 2.1, y: -0.05, z: 7, ry: 0.06, long: 4.4, hull: HULLS[(i * 3 + 2) % HULLS.length] });
    // canoes on a rack on the shore, and a flag
    const local = (x: number, z: number) => {
      const p = k.point(x, 0, z);
      return ground(p.x, p.z) - at.y;
    };
    const rack = -e * (w / 2 + 2.6);
    const y = local(rack, -2.6);
    for (const x of [-1.3, 1.3]) for (const z of [-0.45, 0.45]) k.add(BOX, PILE, { x: rack + x, y: y - 0.4, z: -2.6 + z, sx: 0.11, sy: 1.95, sz: 0.11 });
    ['#c8452f', '#3f7a68'].forEach((c, j) => {
      for (const x of [-1.3, 1.3]) k.add(BOX, PILE, { x: rack + x, y: y + 0.35 + j * 0.65, z: -2.6, sx: 0.09, sy: 0.09, sz: 1 });
      k.add(CANOE, c, { x: rack, y: y + 0.66 + j * 0.65, z: -2.6 });
    });
    const pole = -e * (w / 2 + 0.7);
    const foot = local(pole, -1.4);
    k.add(cyl(6, 0.3), '#f4f1e8', { x: pole, y: foot - 0.3, z: -1.4, sx: 0.14, sy: 7.2, sz: 0.14 });
    for (let j = 0; j < 3; j++) drape(k, ['#3d7fb5', '#f6f1e4', '#e8b23a'][j], 1.35, 0.28, 0.03, { x: pole + 0.72, y: foot + 6.5 - j * 0.28, z: -1.4 });

    stage.put(k.build(stage.solid));
    if (g !== k) stage.putLights(g.build(stage.glow));
    if (rand() < 0.75) {
      const sat = new Kit();
      sat.push(at.x, at.y, at.z, at.ry);
      const p = sat.point(dock + e * 1.6, deck + 0.42, 14.3);
      const q = sat.point(dock, deck, 9 + rand() * 2);
      const people: Person[] = [{ x: p.x, y: p.y, z: p.z, ry: at.ry, pose: 'sit' }, { x: q.x, y: q.y, z: q.z, ry: at.ry + Math.PI, does: 'cheer', size: rand() < 0.5 ? 0.65 : 1 }];
      stage.people(people, 1300 + i);
    }
  });

/** a canoe upside down along x, 3.8 m long, round its middle */
const CANOE = (() => {
  const g = new THREE.SphereGeometry(0.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  return g.scale(3.8, 0.62, 0.72);
})();
