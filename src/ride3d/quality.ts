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

/** Frames that typically take longer than this (s) are too slow: under 30 a second, but not where a screen or battery saver holds it to just that. */
export const SLOW_FRAME_S = 1 / 29;
/** they're judged this many at a time, and have to be too slow so many times in a row */
const JUDGED = 120;
const IN_A_ROW = 3;

/** Watches the frames for Auto graphics. */
export class Pace {
  private frames: number[] = [];
  private slow = 0;

  /** Count one that took `sec`. Has it been too slow for a while now? If so it starts over. */
  add(sec: number) {
    this.frames.push(sec);
    if (this.frames.length < JUDGED) return false;
    this.slow = typicalFrame(this.frames) > SLOW_FRAME_S ? this.slow + 1 : 0;
    this.frames = [];
    if (this.slow < IN_A_ROW) return false;
    this.slow = 0;
    return true;
  }
}

/** The next step down, or null at the bottom. Effects go first, then sharpness; shadows and grass last. */
export function cheaper({ quality, maxRatio }: Detail, deviceRatio: number): Detail | null {
  if (quality === 'ultra') return { quality: 'high', maxRatio };
  if (quality === 'low') return null;
  // on a screen that's hardly sharper than 1, drawing fewer pixels would gain too little
  return Math.min(deviceRatio, maxRatio) >= 1.25 ? { quality: 'high', maxRatio: 1 } : detailFor('low');
}
