/**
 * Where the lamps along the town's streets stand. Never two right across from each other: they'd throw a rider's shadow
 * to both sides at once, every one the mirror image of the other. No three.js here.
 */

/** there's one every so far along a street, at the curb, so far from the middle of the road (m) */
export const LAMP_EVERY_M = 26;
export const LAMP_OUT_M = 4.6;

const every = (from: number, to: number) => Array.from({ length: Math.ceil((to - from) / LAMP_EVERY_M) }, (_, i) => from + i * LAMP_EVERY_M);

/** Along the harbor they're by the houses, with nothing between the road and the water; up the promenade they take turns, by the houses and by the water. */
export const STREET_LAMPS: { x: number; z: number }[] = [
  ...every(1580, 2180).map((x) => ({ x, z: -560 - LAMP_OUT_M })),
  ...every(-480, -90).map((z, i) => ({ x: 2200 + (i % 2 ? -LAMP_OUT_M : LAMP_OUT_M), z })),
];
