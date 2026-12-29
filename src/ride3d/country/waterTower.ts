/** Hollowbrook's water tower: a tank on six legs, with the town's name on it to be read from far off, the pump house at its foot, and an old hand pump to fill a bottle at. */
import * as THREE from 'three/webgpu';
import { pickup } from '../elevator';
import { BLOB, BOX, cyl, CYL12, CYL8, shade, SLAB } from '../kit';
import { door, lantern, onWall, pane } from '../openings';
import { parkedBike } from '../parkedBike';
import type { Local } from '../locals';
import { gable } from '../roofs';
import { turned } from '../rounded';
import { block } from '../walls';
import { hollow, hollowBoard } from './sheets';
import { IRON, rungs, V, WHITE, within, type Yard } from './yard';

const [PALE, BLUE, STEEL, BRICK] = ['#eef2f0', '#2a6a9c', '#b3bfc3', '#a5553f'];
/** where it stands, how far out the tank is, and how high its lowest part, its straight wall and its roof begin (m) */
const TANK = { x: 2, z: -2.6, r: 4.4, low: 15, wall: 18.1, roof: 22.4 };
const LEGS = { n: 6, foot: 6.5, top: 4.25 };
/** the walk round the tank: how far out its edge is, and how high */
const WALK = { r: 5.5, y: 17.85 };
/** the hand pump, by the way in */
const PUMP = { x: -8.4, z: 5 };
/** Says how high the walk is. */
export function waterTower({ k, g, art, round, ground, base, glow, dusk }: Yard) {
  const steel = round('plaster');
  const { x, z, r } = TANK;
  const y = base(x, z, 13);
  within([k, g, art, steel], x, y, z, 0, () => {
    // the tank: round below, straight in the middle, and a roof like a hat
    steel.add(turned([[0.66, TANK.low], [1.9, TANK.low + 0.12], [3.2, TANK.low + 0.92], [4.02, TANK.low + 1.95], [r, TANK.wall]], 36, true), PALE);
    steel.add(turned([[r, TANK.wall], [r, TANK.roof]], 36), PALE);
    steel.add(turned([[r, TANK.roof - 0.02], [r + 0.24, TANK.roof]], 36), shade(BLUE, 0.7));
    steel.add(turned([[r + 0.24, TANK.roof], [r, TANK.roof + 0.32], [3.3, TANK.roof + 1.25], [1.7, TANK.roof + 1.95], [0, TANK.roof + 2.25]], 36, true), BLUE);
    // the name, to be read from down the road and as you pass: half of it is turned to where you come from
    art.add(hollow('tank', new THREE.CylinderGeometry(r + 0.03, r + 0.03, 3.5, 44, 1, true)), '#ffffff', { y: (TANK.wall + TANK.roof) / 2 + 0.12, ry: -0.16 - Math.PI / 2 });
    // the pipe that fills it
    steel.add(turned([[1.1, -0.4], [1.1, 0.9], [0.6, 1.6], [0.6, TANK.low + 0.1]], 18), PALE);

    const out = (up: number) => LEGS.foot + ((LEGS.top - LEGS.foot) * up) / WALK.y;
    const on = (i: number, up: number) => {
      const a = ((i + 0.5) / LEGS.n) * Math.PI * 2;
      return V(Math.sin(a) * out(up), up, Math.cos(a) * out(up));
    };
    const floors = [0.4, 6.2, 12, WALK.y];
    for (let i = 0; i < LEGS.n; i++) {
      const foot = on(i, 0);
      k.add(BOX, '#b9b2a3', { x: foot.x, y: ground(x + foot.x, z + foot.z) - y - 0.7, z: foot.z, ry: ((i + 0.5) / LEGS.n) * Math.PI * 2, sx: 1.3, sy: 1.15, sz: 1.3 });
      steel.tube(cyl(10), PALE, on(i, 0.1), on(i, WALK.y + 0.2), 0.44);
      floors.slice(1).forEach((up, j) => {
        if (j < 2) steel.tube(CYL8, PALE, on(i, up), on(i + 1, up), 0.2);
        // rods across each opening, both ways
        for (const [a, b] of [[floors[j], up], [up, floors[j]]]) k.tube(BOX, STEEL, on(i, a), on(i + 1, b), 0.06);
      });
    }
    // the walk round it, with a rail, and the way up
    steel.add(turned([[r - 0.1, WALK.y - 0.14], [WALK.r, WALK.y - 0.14], [WALK.r, WALK.y], [r - 0.1, WALK.y]], 36), STEEL);
    const rail = new THREE.TorusGeometry(WALK.r - 0.06, 0.035, 4, 36).rotateX(Math.PI / 2);
    for (const up of [0.5, 1]) k.add(rail, PALE, { y: WALK.y + up });
    for (let i = 0; i < 18; i++) k.add(BOX, PALE, { x: Math.sin((i / 18) * Math.PI * 2) * (WALK.r - 0.06), y: WALK.y, z: Math.cos((i / 18) * Math.PI * 2) * (WALK.r - 0.06), sx: 0.06, sy: 1, sz: 0.06 });
    const way = on(5, 0).setY(0).normalize();
    rungs(k, on(5, 0.4).addScaledVector(way, 0.5), on(5, WALK.y).addScaledVector(way, 0.62), V(way.z, 0, -way.x).multiplyScalar(0.5));
    // a light for the planes
    k.add(CYL8, IRON, { y: TANK.roof + 2.1, sx: 0.1, sy: 1.3, sz: 0.1 });
    g.add(BLOB, dusk ? '#ff3b30' : '#b8463c', { y: TANK.roof + 3.5, sx: 0.4, sy: 0.48, sz: 0.4 });
  });

  // ---- the pump house
  const [hx, hz] = [8.2, 6];
  within([k, g, art], hx, base(hx, hz, 5) + 0.28, hz, -0.22, () => {
    block(k, '#b9b2a3', 4.7, 2.4, 3.9, { y: -2.4 });
    block(k, BRICK, 4.3, 3, 3.5, {}, 'brick');
    gable(k, { of: 'slate', color: '#5b6274' }, { w: 4.3, d: 3.5, h: 1.45, y: 3, trim: WHITE, wall: { of: 'brick', color: BRICK } });
    within([k], -1.05, 0, 1.75, 0, () => door(k, 1.05, 2.1, '#2f6b4a', '#b9b2a3', WHITE, { g, window: glow }));
    onWall(k, g, 0.95, 1.6, 1.75, 0, () => pane(k, g, 1, 1.15, { window: glow, head: 'arch' }));
    for (const [s, at] of [[-1, 0], [1, 0]]) onWall(k, g, s * 2.15, 1.6, at, (s * Math.PI) / 2, () => pane(k, g, 0.95, 1.15, { window: glow, head: 'arch' }));
    k.add(SLAB, WHITE, { x: -2.2, y: 2.62, z: 0, sx: 0.06, sy: 0.72, sz: 2.24 });
    art.add(hollowBoard('works', 2.12, 0.62), '#ffffff', { x: -2.24, y: 2.62, ry: -Math.PI / 2 });
    onWall(k, dusk ? g : k, -2, 2.45, 1.76, 0, () => lantern(k, dusk ? g : k, dusk ? '#ffd98a' : '#efe8d2'));
  });
  // whoever looks after it came in this
  within([k], 1.8, ground(1.8, 9.2), 9.2, 2.72, () => {
    pickup(k, '#f3f1ea');
    k.add(SLAB, BLUE, { y: 0.78, sx: 4.4, sy: 0.12, sz: 1.88 });
    // a ladder on its roof
    for (const e of [-0.24, 0.24]) k.add(SLAB, '#d9a33a', { x: -0.7, y: 1.86, z: e, sx: 4, sy: 0.07, sz: 0.06 });
    for (let i = 0; i < 9; i++) k.add(SLAB, '#d9a33a', { x: -2.5 + i * 0.45, y: 1.86, sx: 0.05, sy: 0.05, sz: 0.48 });
    for (const [px, h] of [[-2.1, 0.55], [0.25, 0.06]]) k.add(BOX, IRON, { x: px, y: 1.83 - h, sx: 0.07, sy: h, sz: 1.5 });
  });

  // ---- the hand pump, over a trough
  within([k], PUMP.x, ground(PUMP.x, PUMP.z), PUMP.z, 0.5, () => {
    k.add(cyl(14), '#b9b2a3', { y: -0.5, sx: 2.5, sy: 0.62, sz: 2.5 });
    k.add(cyl(10, 0.42), GREEN, { x: -0.3, y: 0.1, sx: 0.34, sy: 1.15, sz: 0.34 });
    k.add(CYL12, shade(GREEN, 1.2), { x: -0.3, y: 1.2, sx: 0.44, sy: 0.14, sz: 0.44 });
    k.add(BLOB, GREEN, { x: -0.3, y: 1.4, sx: 0.24, sy: 0.24, sz: 0.24 });
    k.tube(CYL8, GREEN, V(-0.2, 0.98, 0), V(0.22, 0.9, 0), 0.13);
    k.tube(CYL8, GREEN, V(0.2, 0.93, 0), V(0.24, 0.74, 0), 0.1);
    k.tube(CYL8, IRON, V(-0.12, 1.42, 0), V(-1.05, 1.02, 0), 0.07);
    // the trough, full to the brim
    k.add(BOX, '#8d8577', { x: 0.55, y: 0.08, sx: 0.8, sy: 0.5, sz: 1.5 });
    k.add(BOX, '#7fb4c4', { x: 0.55, y: 0.54, sx: 0.6, sy: 0.06, sz: 1.3 });
  });
  parkedBike(k, PUMP.x - 1.9, ground(PUMP.x - 1.9, PUMP.z + 1.7), PUMP.z + 1.7, 0.7, '#e0532f');
  return y + WALK.y;
}
const GREEN = '#2f6b4a';

/** where it's worn bare: to the pump house, round the truck, and to the pump */
export const TOWER_WORN = {
  rounds: [[7.2, 9, 2.6], [1.6, 9.4, 2.8], [PUMP.x + 0.4, PUMP.z + 0.4, 2]],
  ways: [[7.2, 9, 1.6, 9.4, 1.5], [1.6, 9.4, -5, 9.8, 1.5], [-5, 9.8, PUMP.x + 0.4, PUMP.z + 0.4, 0.8]],
} as const;

/** one who's up there to paint it, one who holds the ladder, and somebody filling a bottle */
export const TOWER_FOLK: Local[] = [
  { x: TANK.x - 2.1, z: TANK.z + 4.5, ry: -0.2, floor: true, does: 'cheer', wears: 'mechanic', shirt: '#2f6f9f' },
  { x: 4.4, z: 8.2, ry: Math.PI + 0.3, wears: 'mechanic', shirt: '#c8553d' },
  { x: PUMP.x + 1.5, z: PUMP.z + 1.1, ry: -2.2, wears: 'cyclist', shirt: '#e0532f' },
];
