/** How much detail the 3D scene draws, and how Auto graphics steps it down on a device that can't keep up. */

/** ultra adds the lighting effects (effects.ts) where the look has them; low drops shadows (but the rider's) and grass, and halves the trees */
export type Quality = 'ultra' | 'high' | 'low';

export interface Detail {
  quality: Quality;
  /** at most this many pixels drawn for each CSS pixel, each way */
  maxRatio: number;
}

export const detailFor = (quality: Quality): Detail => ({ quality, maxRatio: quality === 'low' ? 1 : 2 });

/**
 * How long most frames took: the middle one, so a few long ones, while something else keeps the device busy, don't count
 * against it.
 */
export const typicalFrame = (secs: number[]) => [...secs].sort((a, b) => a - b)[secs.length >> 1];

/** Frames that typically take longer than this (s) are too slow. The effects are only worth having near 60 a second. */
export const slowFrameSec = (q: Quality) => (q === 'ultra' ? 1 / 50 : 1 / 28);

/** The next step down, or null at the bottom. Effects go first, then sharpness; shadows and grass last. */
export function cheaper({ quality, maxRatio }: Detail, deviceRatio: number): Detail | null {
  if (quality === 'ultra') return { quality: 'high', maxRatio };
  if (quality === 'low') return null;
  // on a screen that's hardly sharper than 1, drawing fewer pixels would gain too little
  return Math.min(deviceRatio, maxRatio) >= 1.25 ? { quality: 'high', maxRatio: 1 } : detailFor('low');
}
