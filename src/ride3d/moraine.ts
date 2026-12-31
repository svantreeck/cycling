/**
 * The land round Hollowbrook, as a glacier left it: drumlins, long low hills the ice drew out as it went over them, all
 * pointing the same way. The hollows with ponds in them and the boulders it dropped are landmarks (landmarkPlan.ts).
 */
import { perRoute } from '../game/routes';

/** the way the ice went (radians from +x toward +z) */
const ICE_WAY = 0.62;
/** there's room for one drumlin in every so much ground: along the ice's way, and across it (m) */
const CELL_L = 400;
const CELL_W = 190;
/** the other hills are this much lower than elsewhere, to let the drumlins show */
const HILLS_SHARE = 0.4;

interface Drumlin {
  /** its middle, along and across the ice's way */
  u: number;
  v: number;
  /** half its length and half its width, and how high it is (m) */
  l: number;
  w: number;
  h: number;
}

const keyOf = (i: number, j: number) => (i + 5000) * 10007 + j + 5000;
/** 0…1, the same every time for a cell */
const pick = (i: number, j: number, n: number) => {
  const s = Math.sin(i * 127.1 + j * 311.7 + n * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

export class Moraine {
  /** how high its other hills are, 1 as elsewhere */
  readonly hills = HILLS_SHARE;
  /** each of them, by its cell, and the ones that may reach into one */
  private all = new Map<number, Drumlin>();
  private around = new Map<number, Drumlin[]>();
  private c = Math.cos(ICE_WAY);
  private s = Math.sin(ICE_WAY);

  private drumlin(i: number, j: number): Drumlin {
    const had = this.all.get(keyOf(i, j));
    if (had) return had;
    const at = (n: number) => pick(i, j, n);
    // every other row starts half a cell on, so they don't stand in ranks
    const own = {
      u: (i + 0.5 + (j % 2 ? 0.5 : 0) + (at(1) - 0.5) * 0.4) * CELL_L,
      v: (j + 0.5 + (at(2) - 0.5) * 0.4) * CELL_W,
      l: 170 + at(3) * 110,
      w: 65 + at(4) * 40,
      h: 9 + at(5) ** 1.5 * 13,
    };
    this.all.set(keyOf(i, j), own);
    return own;
  }

  private near(ci: number, cj: number) {
    const key = keyOf(ci, cj);
    let all = this.around.get(key);
    if (!all) {
      all = [];
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 2; i <= ci + 1; i++) all.push(this.drumlin(i, j));
      this.around.set(key, all);
    }
    return all;
  }

  /** how far the drumlins raise the ground at a point (m) */
  drumlins(x: number, z: number) {
    const u = x * this.c + z * this.s;
    const v = -x * this.s + z * this.c;
    let sum = 0;
    for (const d of this.near(Math.floor(u / CELL_L), Math.floor(v / CELL_W))) {
      const along = (u - d.u) / d.l;
      // blunt where the ice met it, and drawn out behind
      const a = along < 0 ? along * 1.45 : along;
      const r = a * a + ((v - d.v) / d.w) ** 2;
      if (r < 1) sum += d.h * (1 - r) ** 2;
    }
    return sum;
  }
}

/** The route's glacial land, if it has any. */
export const moraineFor = perRoute((route) => (route.land === 'rolling' && !route.link ? new Moraine() : null));
