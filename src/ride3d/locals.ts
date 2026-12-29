/** Who is about at each landmark: the priest at the church door, a lumberjack at the sawmill, and those who live or call there. */
import { MUSHERS } from './country/dogs';
import { STAND_FOLK } from './country/farmStand';
import { HARVEST_FOLK } from './country/harvest';
import { BARN_FOLK } from './country/roundBarn';
import { SCHOOL_FOLK } from './country/school';
import { VIEW_FOLK } from './country/viewpoint';
import { TOWER_FOLK } from './country/waterTower';
import type { LandmarkKind } from './landmarkPlan';
import type { Outfit } from './outfits';

/** Someone at a spot in the landmark's own measures, its front toward +z. They face the road unless `ry` says otherwise. */
export interface Local {
  x: number;
  z: number;
  ry?: number;
  /** strolls to here and back */
  to?: [x: number, z: number];
  /** how far above the ground, or above the landmark's own floor (a terrace, or the top of a tower) */
  up?: number;
  floor?: boolean;
  sits?: boolean;
  does?: 'jump' | 'cheer';
  /** 1 for a grown-up */
  size?: number;
  wears?: Outfit;
  shirt?: string;
}

/** the people at a landmark move while the rider is this near, and are drawn from no further than this (m); a little bigger, like the buildings */
export const LOCALS_SEEN = { move: 170, draw: 320 };
export const LOCAL_SIZE = 1.35;

const KID = 0.62;
const CHECK = '#b8342c';
const BACK = Math.PI;

/** where the logs round a campfire are, by the way out from it, and how far out (landmarks.ts, campfire) */
export const LOGS = [0.6, 2.4, 4.3];
export const LOG_OUT_M = 3;
/** someone on one of them, `along` it from its middle, looking into the fire at (x, z) */
const byFire = (x: number, z: number, log: number, along = 0): Local => {
  const a = LOGS[log];
  return { x: x + Math.cos(a) * LOG_OUT_M - Math.sin(a) * along, z: z + Math.sin(a) * LOG_OUT_M + Math.cos(a) * along, ry: Math.atan2(-Math.cos(a), -Math.sin(a)), up: 0.58, sits: true };
};

export const LOCALS: Partial<Record<LandmarkKind, Local[]>> = {
  farm: [
    { x: 1.4, z: 8.4, does: 'cheer', wears: 'farmer', shirt: '#c8553d' },
    { x: -13.2, z: 8, ry: -1.2, wears: 'picker', shirt: '#7fb0c8' },
    { x: 3.5, z: 12.6, to: [-6, 14.6], size: KID },
  ],
  elevator: [
    { x: -3.6, z: 11.6, ry: -0.5, does: 'cheer', wears: 'farmer', shirt: '#c8553d' },
    { x: 9.4, z: 12.2, ry: -1.9, wears: 'farmer', shirt: '#7fb0c8' },
    { x: 8.4, z: 12.8, ry: 1.3 },
    { x: 14.6, z: 13.6, to: [4.6, 15.4], wears: 'picker', shirt: '#8f9d57' },
    { x: -7.9, z: 16.6, ry: 0.3, does: 'jump', size: KID },
  ],
  watertower: TOWER_FOLK,
  roundbarn: BARN_FOLK,
  farmstand: STAND_FOLK,
  harvester: HARVEST_FOLK,
  schoolhouse: SCHOOL_FOLK,
  viewpoint: VIEW_FOLK,
  sleddogs: MUSHERS,
  windmill: [{ x: 2.3, z: 4.6, ry: 0.2, does: 'cheer', wears: 'baker', shirt: '#e4dccb' }],
  village: [
    { x: 1.8, z: 2.6, ry: 0.1, does: 'cheer', wears: 'priest', shirt: '#24232b' },
    { x: -9, z: 4.8, to: [9, 4.8], wears: 'shopper', shirt: '#3f7f8a' },
    { x: 5.9, z: 10.6, does: 'cheer', wears: 'baker', shirt: '#f4f0e6' },
    { x: -5.5, z: 12.4, to: [4.4, 13] },
    { x: 1.9, z: 8, ry: -1.9, wears: 'shopper', shirt: '#8a4fb0' },
    { x: -3.4, z: 9, ry: 1.2 },
    { x: -2.5, z: 9.4, ry: -1.9 },
    { x: 3.8, z: 9.8, does: 'jump', size: KID },
    { x: -5.2, z: 10.7, does: 'cheer' },
    { x: 4.7, z: 9.3, does: 'jump', size: KID },
  ],
  cafe: [
    { x: -1.9, z: 1.7, floor: true, wears: 'waiter', shirt: '#f7f4ec' },
    { x: 6.4, z: 5.4, does: 'cheer', wears: 'cyclist', shirt: '#2f7fd0' },
    { x: 8.4, z: 5.2, ry: -0.5, wears: 'cyclist', shirt: '#e8483f' },
  ],
  cabins: [
    { x: 9.6, z: 3.8, ry: 0.9, does: 'cheer', wears: 'lumberjack', shirt: CHECK },
    byFire(0, 5, 0),
    byFire(0, 5, 1, 0.4),
    { ...byFire(0, 5, 1, -0.6), size: KID },
  ],
  campsite: [
    byFire(0, 0, 0),
    byFire(0, 0, 1),
    { ...byFire(0, 0, 2, 0.4), size: KID },
    { x: 4.5, z: 10.4, to: [-4, 12], wears: 'hiker', shirt: '#3f9d5b' },
    { x: 5.85, z: 6.24, ry: 0.2, up: 0.5, sits: true },
    { x: 3, z: 5.4, does: 'jump', size: KID },
  ],
  sawmill: [
    { x: -5, z: 7.6, does: 'cheer', wears: 'lumberjack', shirt: CHECK },
    { x: 0.4, z: -0.5, floor: true, ry: 2.2, wears: 'lumberjack', shirt: '#c98a2f' },
    { x: 5, z: 8.4, to: [13, 8.4], wears: 'lumberjack', shirt: '#3f6b8a' },
  ],
  chapel: [
    // out by the gate, where the wall doesn't hide them
    { x: -2.7, z: 5.9, ry: 0.1, does: 'cheer', wears: 'priest', shirt: '#24232b' },
    { x: 3.4, z: 5.9, ry: -0.6, wears: 'shopper', shirt: '#6b5a8a' },
    { x: 4.2, z: 6.5, ry: -1.6 },
    { x: -4, z: 6.2, ry: 0.9, does: 'cheer', size: KID },
  ],
  abbey: [
    { x: -9.5, z: -1.4, to: [3.5, -1.4], wears: 'monk', shirt: '#6b4a33' },
    { x: -6.5, z: 10.4, wears: 'monk', shirt: '#6b4a33' },
    { x: 1.5, z: 11, ry: BACK - 0.4, wears: 'hiker', shirt: '#2f7fd0' },
  ],
  observatory: [
    { x: 2.4, z: 5.1, ry: 0.1, does: 'cheer', wears: 'astronomer', shirt: '#3f6f9f' },
    { x: 3.4, z: 5.4, ry: -0.6, size: KID },
  ],
  lookout: [
    { x: 0.5, z: 2.62, floor: true, does: 'cheer', wears: 'ranger', shirt: '#5a7a48' },
    { x: -0.9, z: 4.6, does: 'cheer', wears: 'hiker', shirt: '#e8c23a' },
  ],
  // at work in the garage, at the door, about to set off, and at the rope to watch the others
  snowmobiles: [
    { x: -3.7, z: -6.4, ry: -0.4, floor: true, wears: 'mechanic', shirt: '#33537a' },
    { x: -9.3, z: -2.9, ry: 0.2, floor: true, does: 'cheer' },
    { x: -11.95, z: 2, ry: 0.4, up: 0.72, sits: true, wears: 'skier', shirt: '#e8483f' },
    { x: -13, z: 3.9, ry: 2.5 },
    { x: -2.4, z: 6.2, ry: 0.5 },
    { x: -1.4, z: 6.1, ry: 0.1, size: KID },
    { x: 2.6, z: 3.4, ry: 1.5, does: 'cheer' },
    { x: 2.7, z: 1.9, ry: 1.7, does: 'jump', size: KID },
  ],
  sheep: [{ x: 3, z: 25.4, does: 'cheer', wears: 'shepherd', shirt: '#d9cba8' }],
  cows: [{ x: 4, z: 20.6, does: 'cheer', wears: 'farmer', shirt: '#e8c23a' }],
  horses: [
    { x: 0.5, z: 16.6, does: 'cheer', wears: 'rider', shirt: '#7a2f3f' },
    { x: 2, z: 16.4, ry: BACK, wears: 'rider', shirt: '#3f6f9f', size: 0.7 },
  ],
  orchard: [
    { x: 3, z: 18.2, does: 'cheer', wears: 'picker', shirt: '#3f7f8a' },
    { x: -5, z: 17.6, ry: BACK, wears: 'picker', shirt: '#c8553d' },
  ],
  flowers: [
    { x: -4, z: 16.8, does: 'cheer', wears: 'picker', shirt: '#8a6fc0' },
    { x: 5.5, z: 17.2, ry: BACK + 0.3 },
  ],
  vineyard: [
    { x: 1.9, z: 15.6, to: [1.9, -10], wears: 'picker', shirt: '#7a3f6a' },
    { x: -5.6, z: 16, does: 'cheer', wears: 'picker', shirt: '#4f7d8a' },
  ],
};
