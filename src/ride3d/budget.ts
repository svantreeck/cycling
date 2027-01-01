/**
 * What a ride may cost, for each level of graphics. `npm run build` rides every road on a pretend iPad (bake.ts), prints what
 * it has counted, and fails if any of it is more than it may be: what makes the game slower is rarely seen on the machine
 * it's written on.
 *
 * When something is over:
 * 1. Make it cheaper. The build says where there's most of it, and what that's made of. What usually works:
 *    - Triangles: fewer in the shapes for up close, as there are most of those, or going over to simpler ones sooner.
 *    - Draws: one `InstancedMesh` for many things, or one mesh for what stands together, and the same material for more of them.
 *    - Shaders: have materials differ by numbers they're told (`uniform`, `shared`, `tinted`) and not by their text, and look
 *      at a texture less often.
 *    - Memory: smaller pictures, and letting go of what's far away.
 *    - Download: fewer corners, and one shape for things that are alike.
 * 2. Only if it's worth it all the same, raise the number in `LIMITS`, in a commit that says why.
 */
// the build runs this file as it is, so it can only import types
import type { Quality } from './quality';

/** How much there is of something where there's most of it, where that is, and what it's made of. */
export interface Cost {
  n: number;
  at: string;
  of: Record<string, number>;
}
export interface Costs {
  /**
   * On the graphics card (MB). An iPad's has no memory of its own: it's the page's as well, and what Safari and the card's
   * driver need for themselves comes on top, which is as much again or more. Past some limit that it won't tell, an iPad
   * takes the card away in the middle of a ride: the limits are set by that, and not by what it takes today.
   */
  memory: Cost;
  /**
   * In one frame (millions), in all its pictures: each is worked out for the view, and again for the water and the shadows.
   * It's for a frame that draws them all with nothing taken to be hidden, which is the most there can be.
   */
  triangles: Cost;
  /** How often the card is told to draw something in such a frame. Safari takes a moment for each, however small it is. */
  draws: Cost;
  /** Different ones for pixels, in all that a ride may ask for. An iPad takes up to half a second for each when the app is new to it. */
  shaders: Cost;
  /** How often those look at a texture, all their texts together. That and their loops are most of what a card has to work through. */
  looks: Cost;
  loops: Cost;
  /** The ready-made world (MB, zipped), which is fetched before the first ride: 25 is what was agreed on. */
  download: Cost;
}
type What = keyof Costs;

/** About 5% more than it was when they were set. The memory and the download have limits of their own: see above. */
export const LIMITS: Record<Quality, Record<What, number>> = {
  ultra: { memory: 445, triangles: 4.05, draws: 1940, shaders: 101, looks: 2170, loops: 17, download: 25 },
  medium: { memory: 365, triangles: 2.65, draws: 1190, shaders: 86, looks: 1690, loops: 15, download: 25 },
  low: { memory: 225, triangles: 1.15, draws: 755, shaders: 78, looks: 960, loops: 2, download: 25 },
};

/** `part`: does the table say what most of it is? That's which of a frame's pictures. */
const NAMES: Record<What, { name: string; digits?: number; part?: boolean }> = {
  memory: { name: 'MB on the card' },
  triangles: { name: 'million triangles', digits: 2, part: true },
  draws: { name: 'draws', part: true },
  shaders: { name: 'pixel shaders' },
  looks: { name: 'looks at textures' },
  loops: { name: 'loops' },
  download: { name: 'MB to download', digits: 1 },
};
const WHATS = Object.keys(NAMES) as What[];
const LEVELS = Object.keys(LIMITS) as Quality[];
const said = (what: What, n: number) => n.toFixed(NAMES[what].digits ?? 0);

/** Of what was counted for different skies and devices, the most of each. */
export function worst(all: Partial<Costs>[]): Costs {
  const most = (what: What) => all.flatMap((c) => c[what] ?? []).reduce((a, b) => (b.n > a.n ? b : a));
  return Object.fromEntries(WHATS.map((what) => [what, most(what)])) as unknown as Costs;
}

/** most first */
const partsOf = ({ of }: Cost) => Object.entries(of).sort(([, a], [, b]) => b - a);
/** so many are named */
const PARTS = 5;
function madeOf(what: What, cost: Cost) {
  const all = partsOf(cost);
  const rest = all.slice(PARTS).reduce((sum, [, n]) => sum + n, 0);
  return [...all.slice(0, PARTS), ...(rest ? [['the rest', rest] as const] : [])].map(([part, n]) => `${part} ${said(what, n)}`).join(', ');
}

/** Everything there's too much of, a line for each. */
export const tooMuch = (all: Record<Quality, Costs>) =>
  LEVELS.flatMap((level) =>
    WHATS.flatMap((what) => {
      const cost = all[level][what];
      const limit = LIMITS[level][what];
      if (cost.n <= limit) return [];
      // it may only be over by less than is said
      const n = said(what, cost.n) === said(what, limit) ? String(cost.n) : said(what, cost.n);
      return `${level}: ${n} ${NAMES[what].name}, and it may be ${limit}. That's for ${cost.at}: ${madeOf(what, cost)}`;
    }),
  );

/** A line for each level, with all it costs, out of what it may, and where that is. `more` is put at the end, under `title`. */
export function table(all: Record<Quality, Costs>, title: string, more: Record<Quality, string>) {
  const cell = (level: Quality, what: What) => {
    const cost = all[level][what];
    const [[part] = ['']] = NAMES[what].part ? partsOf(cost) : [];
    return `${said(what, cost.n)}/${LIMITS[level][what]} ${cost.at} ${part}`.trimEnd();
  };
  const rows = [
    ['', ...WHATS.map((what) => NAMES[what].name), title],
    ...LEVELS.map((level) => [level, ...WHATS.map((what) => cell(level, what)), more[level]]),
  ];
  const wide = rows[0].map((_, i) => Math.max(...rows.map((row) => row[i].length)));
  return rows.map((row) => row.map((text, i) => text.padEnd(wide[i])).join('  ').trimEnd()).join('\n');
}
