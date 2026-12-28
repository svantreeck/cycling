/** How much detail the 3D scene draws, and how Auto graphics steps it down on a device that can't keep up. */
import type { Picture } from '../settings';

/** ultra adds the lighting effects (effects.ts) where the look has them; low drops shadows (but the rider's) and grass, and halves the trees */
export type Quality = 'ultra' | 'high' | 'low';

export interface Detail {
  quality: Quality;
  /** at most this many pixels drawn for each CSS pixel, each way */
  maxRatio: number;
  /** on ultra, the scene is drawn at this share of the width and height, and made bigger again without blurring it (upscale.ts) */
  share: number;
  /** on ultra, smooth the edges in the finished picture, where they aren't smoothed as they're drawn (effects.ts) */
  smooth?: boolean;
}

export const detailFor = (quality: Quality): Detail => ({ quality, maxRatio: quality === 'low' ? 1 : 2, share: 1 });

/** What's drawn on ultra: as small as Auto has found it has to be, and as the rider picked, where that can be picked. */
export function picturedAs(detail: Detail, auto: number, picture: Picture | null): Detail {
  if (detail.quality !== 'ultra') return detail;
  return picture ? { ...detail, share: Math.min(auto, picture.endsWith('77') ? 0.77 : 1), smooth: picture.startsWith('smooth') } : { ...detail, share: auto };
}

/**
 * How long most frames took: the middle one, so a few long ones, while something else keeps the device busy, don't count
 * against it.
 */
export const typicalFrame = (secs: number[]) => [...secs].sort((a, b) => a - b)[secs.length >> 1];

/** Frames that typically take longer than this (s) are too slow: under 30 a second, but not where a screen or battery saver holds it to just that. */
export const SLOW_FRAME_S = 1 / 29;
/** And over this (s) they're not smooth: under 50 a second. That's worth drawing the scene smaller for, as it's hard to tell, but not doing without anything. */
export const ROUGH_FRAME_S = 1 / 50;
/** how small it gets, step by step: the first takes about a quarter off the time for a frame, the second a third */
const SHARES = [1, 0.77, 0.67];
/** they're judged this many at a time, and have to be too slow so many times in a row */
const JUDGED = 120;
const IN_A_ROW = 3;

/** Watches the frames for Auto graphics. */
export class Pace {
  private frames: number[] = [];
  private slow = 0;
  private rough = 0;
  /** how long frames took at full size, while it's not known yet whether drawing it smaller helps */
  private before?: number;
  private helps = true;

  /** Count one that took `sec`, drawn with `detail`. Returns what to draw with from now on, if that should change. */
  add(sec: number, detail: Detail, deviceRatio: number): Detail | null {
    this.frames.push(sec);
    if (this.frames.length < JUDGED) return null;
    const took = typicalFrame(this.frames);
    this.frames = [];
    this.slow = took > SLOW_FRAME_S ? this.slow + 1 : 0;
    this.rough = took > ROUGH_FRAME_S ? this.rough + 1 : 0;
    const smaller = SHARES[SHARES.indexOf(detail.share) + 1];
    if (this.before && !smaller) {
      // as slow as ever, to the hair: it isn't the drawing that holds it back, but the screen, or a battery saver
      this.helps = Math.abs(took / this.before - 1) > 0.03;
      this.before = undefined;
      if (!this.helps) return this.next({ ...detail, share: 1 });
    }
    if (this.helps && detail.quality === 'ultra' && smaller && this.rough >= IN_A_ROW) {
      this.before ??= took;
      return this.next({ ...detail, share: smaller });
    }
    return this.slow >= IN_A_ROW ? this.next(cheaper(detail, deviceRatio)) : null;
  }

  /** Forget the frames so far, as after a break. */
  reset() {
    this.next(null);
  }

  private next(detail: Detail | null) {
    this.slow = this.rough = 0;
    this.frames = [];
    return detail;
  }
}

/** The next step down, or null at the bottom. Effects go first, then sharpness; shadows and grass last. */
export function cheaper({ quality, maxRatio }: Detail, deviceRatio: number): Detail | null {
  if (quality === 'ultra') return { quality: 'high', maxRatio, share: 1 };
  if (quality === 'low') return null;
  // on a screen that's hardly sharper than 1, drawing fewer pixels would gain too little
  return Math.min(deviceRatio, maxRatio) >= 1.25 ? { quality: 'high', maxRatio: 1, share: 1 } : detailFor('low');
}
