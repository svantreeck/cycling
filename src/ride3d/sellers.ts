/** Who keeps the stands and carts beside the road (roadside.ts), and who has stopped to buy something, some of them riders like you. */
import type { Local } from './locals';
import type { FindKind } from './roadsidePlan';

const KID = 0.62;
/** facing what's for sale, their back to the road */
const BUYING = Math.PI;

/** One way it can be, in the stand's own measures: its front is toward +z, and it's no wider than FIND_R. */
export interface Trade {
  people: Local[];
  /** bikes left standing: where, which way and what color */
  bikes?: [x: number, z: number, ry: number, color: string][];
}

/** they take turns along the road */
export const TRADES: Partial<Record<FindKind, Trade[]>> = {
  // behind the counter, under the awning
  stall: [
    {
      people: [
        { x: 0.5, z: -1.12, does: 'cheer', wears: 'picker', shirt: '#4f9a63' },
        { x: -0.85, z: 1.25, ry: BUYING - 0.6, wears: 'cyclist', shirt: '#2f7fd0' },
      ],
      bikes: [[-2.05, 0.75, 1.2, '#2f7fd0']],
    },
    {
      people: [
        { x: -0.55, z: -1.1, does: 'cheer', wears: 'farmer', shirt: '#c8553d' },
        { x: 0.75, z: 1.3, ry: BUYING + 0.55, wears: 'shopper', shirt: '#8a4fb0' },
        { x: 1.6, z: 1.35, ry: BUYING + 0.8, size: KID },
      ],
    },
    {
      people: [
        { x: 0.6, z: -1.12, does: 'cheer', wears: 'baker', shirt: '#e4dccb' },
        { x: -0.6, z: 1.3, ry: BUYING - 0.5, wears: 'cyclist', shirt: '#e8483f' },
        { x: -1.6, z: 1.15, ry: BUYING - 0.9, wears: 'cyclist', shirt: '#f2b632' },
      ],
      bikes: [[1.95, 0.55, 1.9, '#e8483f'], [2.25, -0.35, 1.75, '#f2b632']],
    },
  ],
  flowerCart: [
    {
      people: [
        { x: -2.05, z: 0.35, ry: 0.15, does: 'cheer', wears: 'picker', shirt: '#8a6fc0' },
        { x: 0.1, z: 1.65, ry: BUYING - 0.2, wears: 'shopper', shirt: '#3f7f8a' },
      ],
    },
    {
      people: [
        { x: -2.05, z: 0.2, does: 'cheer', wears: 'picker', shirt: '#e87aa4' },
        { x: -0.5, z: 1.65, ry: BUYING + 0.3, wears: 'cyclist', shirt: '#3f9d5b' },
        { x: 0.35, z: 1.75, ry: 0.2, does: 'jump', size: KID },
      ],
      bikes: [[2, 1.45, 0.35, '#3f9d5b']],
    },
  ],
  hayCart: [
    { people: [{ x: -2.05, z: 0.3, does: 'cheer', wears: 'farmer', shirt: '#c8553d' }] },
    {
      people: [
        { x: -2.05, z: 0.2, ry: 0.3, does: 'cheer', wears: 'farmer', shirt: '#7fb0c8' },
        { x: 0.6, z: 1.6, does: 'jump', size: KID },
      ],
    },
  ],
  // whoever pours the tea, in the shade of the umbrella behind the bench
  teaTable: [
    { people: [{ x: -0.62, z: -1.05, does: 'cheer', wears: 'kimono', shirt: '#3f6b8a' }] },
    { people: [{ x: -0.7, z: -1.05, ry: 0.15, does: 'cheer', wears: 'kimono', shirt: '#c2566a' }] },
    { people: [{ x: -0.62, z: -1.05, ry: 0.1, does: 'cheer', wears: 'kimono', shirt: '#4f7a5a' }] },
  ],
  churns: [{ people: [{ x: -1.65, z: 0.35, ry: 0.1, does: 'cheer', wears: 'farmer', shirt: '#7fb0c8' }] }],
  pumpkins: [
    {
      people: [
        { x: 0.9, z: -1.85, does: 'cheer', wears: 'farmer', shirt: '#c98a2f' },
        { x: -1, z: 1.8, ry: BUYING - 0.4, wears: 'shopper', shirt: '#6b5a8a' },
        { x: -0.2, z: 1.95, ry: BUYING - 0.3, size: KID },
      ],
    },
    {
      people: [
        { x: -0.5, z: -1.75, does: 'cheer', wears: 'picker', shirt: '#b5392f' },
        { x: 0.9, z: 1.75, ry: BUYING + 0.5, wears: 'cyclist', shirt: '#2f7fd0' },
      ],
      bikes: [[2.2, 0.9, 1.3, '#2f7fd0']],
    },
  ],
  harvestCart: [
    {
      people: [
        { x: -2.2, z: 0, ry: 0.1, does: 'cheer', wears: 'farmer', shirt: '#3f6b8a' },
        { x: 0.95, z: 1.65, ry: BUYING - 0.2, wears: 'shopper', shirt: '#c2566a' },
      ],
    },
    {
      people: [
        { x: -2.2, z: 0.1, does: 'cheer', wears: 'farmer', shirt: '#b8342c' },
        { x: -0.45, z: 1.95, ry: BUYING + 0.3, size: KID },
        { x: 1, z: 1.65, ry: BUYING, wears: 'hiker', shirt: '#3f9d5b' },
      ],
    },
  ],
  // a glass of the vintage, for those who aren't riding on
  barrels: [
    {
      people: [
        { x: 0.95, z: -0.8, does: 'cheer', wears: 'waiter', shirt: '#6a3b78' },
        { x: -0.3, z: 1.05, ry: BUYING - 0.7, wears: 'hiker', shirt: '#e8c23a' },
      ],
    },
    {
      people: [
        { x: 0.95, z: -0.8, does: 'cheer', wears: 'waiter', shirt: '#f7f4ec' },
        { x: -0.35, z: 1.05, ry: BUYING - 0.7, wears: 'cyclist', shirt: '#e87aa4' },
        { x: 1.75, z: 1.25, ry: BUYING + 0.6, wears: 'cyclist', shirt: '#2fb0a8' },
      ],
      bikes: [[-1.6, 1.25, 0.3, '#2fb0a8'], [-1.35, 1.7, 0.2, '#e87aa4']],
    },
  ],
};
