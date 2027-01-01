/**
 * What roofs are covered with, walls built of, streets paved with, and trees grown over with. Each covering is a small picture that repeats, close to white so
 * that it takes on the color of what it's on. Tiles and stones are larger than life, like the buildings, to read from
 * the road.
 */
import * as THREE from 'three/webgpu';
import { keepers } from './card';
import { carvingLive } from './carved';
import { carvedPicture, carvingOf, CARVED } from './carvedPictures';
import { shines } from './metal';
import { extend } from './shaders';
import { finish, Once, type Steps } from './steps';
import { length, materialReference, mix, positionView, smoothstep, texture, uv, vec3, vec4, type Val } from './tsl';

export type Covering = 'clay' | 'kawara' | 'slate' | 'asphalt' | 'shake' | 'thatch' | 'metal' | 'stone' | 'brick' | 'plaster' | 'planks' | 'setts' | 'flags' | 'snow' | 'needles' | 'leaves' | 'bark' | 'timber' | 'rock' | 'pier' | 'gravel' | 'canvas' | 'tin';
/** those with a picture of their own: metal that shines (metal.ts) has the plain one's */
type Painted = Exclude<Covering, 'tin'>;
/** a covering in a color */
export interface Facing {
  of: Covering;
  color: THREE.ColorRepresentation;
  /** on a level face of a sweep: laid across the line, not along it */
  across?: boolean;
  /** on an upright one: its rows go up and down with the line, and aren't level */
  sloping?: boolean;
}

/** the side of the square that a picture covers (m), and its size in pixels */
export const SPAN_M = 4;
export const PX = 256;
/** drawn twice as sharp, for what has the finest strokes */
const FINE = new Set<Covering>(['needles', 'leaves']);

export type Pen = CanvasRenderingContext2D;
export const grey = (k: number, warm = 0) => `rgb(${[k + warm, k, k - warm].map((c) => Math.round(255 * Math.min(1, Math.max(0, c)))).join()})`;

/** What takes long to draw rests after so many pixels across, chips or straws. */
const REST = { across: 64, chips: 650, straws: 1700 };

/** Rows of tiles, each row half a tile along from the last. What crosses the right edge is drawn on the left too. */
export function tiles(cols: number, rows: number, rand: () => number, draw: (x: number, y: number, w: number, h: number) => void, uneven = 0) {
  const [w, h] = [PX / cols, PX / rows];
  for (let j = 0; j < rows; j++) {
    // no row begins left of the edge: the end of its first tile would be missing on the right
    const shift = (j % 2 ? w / 2 : 0) + (uneven * w) / 2;
    const cuts = Array.from({ length: cols }, (_, i) => i * w + shift + (rand() - 0.5) * uneven * w);
    cuts.forEach((x, i) => {
      const wide = (cuts[i + 1] ?? cuts[0] + PX) - x;
      draw(x, j * h, wide, h);
    });
  }
}

/** How round tiles are laid: so many side by side in a picture, and so many down the slope. */
interface Laid {
  cols: number;
  rows: number;
  /** how much of the width is under the round tiles; the rest is the channel between them */
  round: number;
  /** a tile's own shade of gray, and how warm it is */
  own: (rand: () => number) => [number, number];
}
export const LAID = {
  // as round the Mediterranean: round ones side by side. Most are alike, one in eight is dark
  clay: { cols: 10, rows: 8, round: 0.68, own: (rand) => [rand() < 0.13 ? 0.64 + rand() * 0.1 : 0.85 + rand() * 0.15, (rand() - 0.25) * 0.08] },
  // as in Japan: narrow ribs over wide channels, all of one color
  kawara: { cols: 8, rows: 9, round: 0.46, own: (rand) => [0.92 + rand() * 0.08, 0] },
} satisfies Record<string, Laid>;
type Barrel = keyof typeof LAID;
export const isBarrel = (of: Covering): of is Barrel => of in LAID;

/** the ends of the tiles stand so far up from the roof that from below, where we ride, they look like arches (pixels) */
const ARCH = 7;
/** Where in those pictures, 0 to 1 from the bottom up, the ends of a row are: dark under the round ones and light between them. */
export const TILE_ENDS = [2 / PX, 7 / PX];
/** and the top of a round one, 0 to 1 across */
export const tileTop = (of: Barrel) => [0.2, 0.8].map((at) => (at * LAID[of].round) / LAID[of].cols);
/**
 * Half-round tiles over the channels between them, each over the end of the one below. `high` gets the same in how high it
 * stands. `shade` says how light it is at a place: how far it bulges there (0 to 1, below 0 in the channel), and how far it is
 * across the tile (-1 to 1).
 */
export function* barrels(of: Barrel, g: Pen, rand: () => number, shade: (bulge: number, across: number) => number, high?: Pen): Steps {
  const { cols, rows, round, own }: Laid = LAID[of];
  const [w, h] = [PX / cols, PX / rows];
  const owns = Array.from({ length: cols * rows }, () => own(rand));
  const step = high ? 0.5 : 1;
  for (let x = 0; x < PX; x += step) {
    const i = Math.floor((x + step / 2) / w);
    const at = ((x + step / 2) / w - i) / round;
    const across = at < 1 ? at * 2 - 1 : ((at - 1) * round * 2) / (1 - round) - 1;
    const bulge = (at < 1 ? 1 : -0.35) * Math.sqrt(1 - across ** 2);
    const light = shade(bulge, across);
    // from the lowest up: each lies over the one below it
    for (let j = rows; j >= 0; j--) {
      const [from, to] = [j * h - ARCH, (j + 1) * h - bulge * ARCH];
      const [k, warm] = owns[(j % rows) * cols + i];
      // the shade under its end, on the one below
      g.fillStyle = 'rgba(25,10,4,0.3)';
      g.fillRect(x, to, step, 4.5);
      g.fillStyle = 'rgba(25,10,4,0.5)';
      g.fillRect(x, to, step, 2);
      g.fillStyle = grey(k * light, warm);
      g.fillRect(x, from, step, to - from);
      // and the light on its rim
      g.fillStyle = 'rgba(255,235,215,0.22)';
      g.fillRect(x, to - 1.4, step, 1.4);
      if (!high) continue;
      const rise = high.createLinearGradient(0, from, 0, to);
      for (const e of [0, 1]) rise.addColorStop(e, grey(0.24 + bulge * 0.52 + e * 0.22));
      high.fillStyle = rise;
      high.fillRect(x, from, step, to - from);
    }
    if (x % REST.across === REST.across - step) yield;
  }
}
/** how round they look without any relief: light from the left */
const rounded = (bulge: number, across: number) => (bulge > 0 ? 0.66 + 0.34 * Math.sqrt(1 - ((across + 0.15) / 1.15) ** 2) : 0.56);

/** Where to draw what reaches `r` from a spot, along or down, so that the picture repeats: there, and a picture further on if it crosses an edge. */
export const over = (at: number, r: number) => [0, ...(at < r ? [PX] : []), ...(at > PX - r ? [-PX] : [])];

/** Crushed stone, lying any way: the corners of each one, and its middle. What crosses an edge is drawn at the other side too. */
export function* chips(rand: () => number, draw: (corners: [number, number][], x: number, y: number) => void): Steps {
  for (let i = 0; i < 2600; i++) {
    const [x, y, r, turn, n] = [rand() * PX, rand() * PX, 2.6 + rand() * 2.6, rand() * 6, 5 + Math.floor(rand() * 2)];
    const out = Array.from({ length: n }, (_, k): [number, number] => {
      const [a, far] = [turn + ((k + rand() * 0.5) / n) * Math.PI * 2, r * (0.75 + rand() * 0.4)];
      return [Math.cos(a) * far, Math.sin(a) * far];
    });
    for (const ox of over(x, 6)) for (const oy of over(y, 6)) draw(out.map(([a, b]) => [x + ox + a, y + oy + b]), x + ox, y + oy);
    if (i % REST.chips === REST.chips - 1) yield;
  }
}
/** fill the shape with these corners, drawn smaller or larger round its middle */
export function outlined(g: Pen, corners: [number, number][], x: number, y: number, size = 1) {
  g.beginPath();
  corners.forEach(([a, b], i) => (i ? g.lineTo(x + (a - x) * size, y + (b - y) * size) : g.moveTo(x + (a - x) * size, y + (b - y) * size)));
  g.closePath();
  g.fill();
}

/** The straws of a thatched roof, which run down it: where each begins, how long it is, how far it strays, and how light it is (0…1). */
export function* straws(rand: () => number, draw: (x: number, y: number, long: number, lean: number, light: number) => void): Steps {
  for (let i = 0; i < 6500; i++) {
    const [x, y, long, lean, light] = [rand() * PX, rand() * PX, 9 + rand() * 22, (rand() - 0.5) * 3, rand()];
    for (const up of y + long > PX ? [0, -PX] : [0]) draw(x, y + up, long, lean, light);
    if (i % REST.straws === REST.straws - 1) yield;
  }
}
/** The layers it's laid in, a strip of each at a time: how far down its lower edge is there, which wanders, and how high it is. */
export function courses(draw: (x: number, low: number, high: number, wide: number) => void) {
  const [n, wide] = [5, 2];
  const high = PX / n;
  for (let j = 0; j <= n; j++)
    for (let x = 0; x < PX; x += wide) {
      const a = (x / PX) * Math.PI * 2;
      draw(x, j * high + (Math.sin(a * 2 + j * 2.1 * +(j % n > 0)) + Math.sin(a * 5 + (j % n) * 1.3)) * 3, high, wide);
    }
}

/** Cracks in rock, each a line of corners. What crosses an edge is drawn at the other side too. */
export function cracks(rand: () => number, draw: (line: [number, number][]) => void) {
  for (let i = 0; i < 17; i++) {
    const way = rand() * Math.PI * 2;
    let [x, y] = [rand() * PX, rand() * PX];
    const line: [number, number][] = [[x, y]];
    for (let j = 0, n = 4 + Math.floor(rand() * 6); j < n; j++) line.push([(x += Math.cos(way + (rand() - 0.5) * 1.5) * 13), (y += Math.sin(way + (rand() - 0.5) * 1.5) * 13)]);
    around((ox, oy) => draw(line.map(([a, b]) => [a + ox, b + oy])));
  }
}

/**
 * The stones of a wall, no two alike, in rows. Every other joint in every other row is always at the same place, and in the rows
 * between there's the middle of a stone: that's where a wall can turn a corner (walls.ts) with no slivers of stone beside it.
 */
export function wallStones(rand: () => number, draw: (x: number, y: number, w: number, h: number) => void) {
  const [cols, rows] = [6, 8];
  const [w, h] = [PX / cols, PX / rows];
  for (let j = 0; j < rows; j++) {
    const cuts = Array.from({ length: cols }, (_, i) => {
      const off = (rand() - 0.5) * 0.55;
      return w * (j % 2 ? i + 0.5 + off : i % 2 ? i + off : i);
    });
    cuts.forEach((x, i) => draw(x, j * h, (cuts[i + 1] ?? cuts[0] + PX) - x, h));
  }
}
/** Where a wall of this can turn a corner: so far apart (m), and the other way round in every other row, which are so high. */
export const TURNS: Partial<Record<Covering, { every: number; row: number }>> = { brick: { every: SPAN_M / 8, row: SPAN_M / 16 }, stone: { every: SPAN_M / 3, row: SPAN_M / 8 } };

/** how many courses of a pillar are in its picture, whose width goes once round it */
export const PIER_COURSES = 8;
/**
 * The stones of a square pillar, as they're laid: two to a course, side by side, and the next two across them. So each side
 * shows a whole one and two halves by turns, and every stone goes on round the corners.
 */
export function pierStones(rand: () => number, draw: (x: number, y: number, w: number, h: number) => void) {
  const [side, h] = [PX / 4, PX / PIER_COURSES];
  for (let j = 0; j < PIER_COURSES; j++) {
    const joint = () => (rand() - 0.5) * 0.24 * side;
    const [a, b] = [((j % 2) + 0.5) * side + joint(), ((j % 2) + 2.5) * side + joint()];
    draw(a, j * h, b - a, h);
    draw(b, j * h, a + PX - b, h);
  }
}

/** Draw something again across whichever edges it crosses, so that the picture repeats. */
const around = (draw: (ox: number, oy: number) => void) => [0, -PX].forEach((ox) => [0, -PX].forEach((oy) => draw(ox, oy)));

/** `large`: so many times as large as usual */
const DRAW: Record<Painted, (g: Pen, rand: () => number, large?: number) => void> = {
  // rounded tiles in columns, each with a lit back and a dark gap beside it
  clay: (g, rand) => finish(barrels('clay', g, rand, rounded)),
  kawara: (g, rand) => finish(barrels('kawara', g, rand, rounded)),
  slate(g, rand) {
    tiles(7, 8, rand, (x, y, w, h) => {
      const k = 0.68 + rand() * 0.32;
      for (const off of [0, -PX]) {
        g.fillStyle = grey(k, -0.02 + rand() * 0.02);
        g.fillRect(x + off, y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.18)';
        g.fillRect(x + off, y + h - 6, w, 2.5);
        g.fillStyle = 'rgba(10,12,20,0.55)';
        g.fillRect(x + off, y + h - 3.5, w, 3.5);
        g.fillRect(x + off, y, 1.8, h);
      }
    });
  },
  // short tabs with a grain of colored grit
  asphalt(g, rand) {
    tiles(6, 9, rand, (x, y, w, h) => {
      const k = 0.78 + rand() * 0.2;
      for (const off of [0, -PX]) {
        g.fillStyle = grey(k);
        g.fillRect(x + off, y, w, h);
        g.fillStyle = 'rgba(10,10,14,0.42)';
        g.fillRect(x + off, y + h - 3.5, w, 3.5);
        g.fillRect(x + off, y + h * 0.35, 2.2, h * 0.65);
      }
    });
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)';
      g.fillRect(rand() * PX, rand() * PX, 1.6, 1.6);
    }
  },
  // split wood: every width, ragged at the bottom, weathered differently
  shake(g, rand) {
    g.fillStyle = grey(0.4);
    g.fillRect(0, 0, PX, PX);
    tiles(
      9,
      6,
      rand,
      (x, y, w, h) => {
        const k = 0.62 + rand() * 0.38;
        const warm = (rand() - 0.5) * 0.06;
        const long = h - 3 - rand() * 7;
        const grain = Array.from({ length: 3 }, () => [rand() * w, rand()]);
        for (const off of [0, -PX]) {
          g.fillStyle = grey(k, warm);
          g.fillRect(x + off + 1, y, w - 2.2, long);
          for (const [gx, dark] of grain) {
            g.fillStyle = `rgba(20,10,0,${0.1 + dark * 0.16})`;
            g.fillRect(x + off + gx, y, 1.2, long);
          }
          g.fillStyle = 'rgba(255,255,255,0.16)';
          g.fillRect(x + off + 1, y + long - 3, w - 2.2, 2);
        }
      },
      0.6,
    );
  },
  // straw combed down the slope, in thick coats
  thatch(g, rand) {
    g.fillStyle = grey(0.66, 0.03);
    g.fillRect(0, 0, PX, PX);
    finish(
      straws(rand, (x, y, long, lean, k) => {
        g.strokeStyle = grey(0.52 + k * 0.46, 0.04 - k * 0.02);
        g.lineWidth = 0.7 + (1 - k) * 0.5;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + lean, y + long);
        g.stroke();
      }),
    );
    courses((x, low, high, wide) => {
      const dark = g.createLinearGradient(0, low - high * 0.2, 0, low);
      dark.addColorStop(0, 'rgba(50,30,5,0)');
      dark.addColorStop(1, 'rgba(50,30,5,0.3)');
      g.fillStyle = dark;
      g.fillRect(x, low - high * 0.2, wide, high * 0.2);
    });
  },
  // long sheets with a raised seam between them
  metal(g, rand) {
    const w = PX / 6;
    for (let i = 0; i < 6; i++) {
      const k = 0.86 + rand() * 0.08;
      g.fillStyle = grey(k, -0.01);
      g.fillRect(i * w, 0, w + 1, PX);
      g.fillStyle = 'rgba(0,0,0,0.38)';
      g.fillRect(i * w + 4, 0, 4, PX);
      g.fillStyle = '#ffffff';
      g.fillRect(i * w, 0, 4, PX);
    }
    for (let i = 0; i < 70; i++) {
      g.fillStyle = rand() < 0.6 ? 'rgba(60,40,30,0.05)' : 'rgba(255,255,255,0.08)';
      g.fillRect(rand() * PX, 0, 2 + rand() * 5, PX);
    }
  },
  // squared blocks in courses, no two alike, with pale mortar worn back between them
  stone(g, rand) {
    g.fillStyle = grey(0.56);
    g.fillRect(0, 0, PX, PX);
    wallStones(rand, (x, y, w, h) => {
      const k = 0.7 + rand() * 0.3;
      const warm = (rand() - 0.4) * 0.07;
      const marks = Array.from({ length: 5 }, () => [rand() * (w - 8), rand() * (h - 8), 2 + rand() * 5]);
      for (const off of [0, -PX]) {
        g.fillStyle = grey(k, warm);
        g.beginPath();
        g.roundRect(x + off + 1.5, y + 1.5, w - 3, h - 3, 4);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.2)';
        g.fillRect(x + off + 4, y + 2, w - 8, 2);
        g.fillStyle = 'rgba(25,18,10,0.28)';
        g.fillRect(x + off + 4, y + h - 5, w - 8, 3);
        g.fillStyle = 'rgba(30,24,16,0.12)';
        for (const [a, b, r] of marks) g.fillRect(x + off + 4 + a, y + 4 + b, r, r * 0.7);
      }
    });
  },
  brick(g, rand) {
    g.fillStyle = grey(0.82);
    g.fillRect(0, 0, PX, PX);
    tiles(8, 16, rand, (x, y, w, h) => {
      const k = 0.62 + rand() * 0.34;
      const warm = (rand() - 0.5) * 0.06;
      for (const off of [0, -PX]) {
        g.fillStyle = grey(k, warm);
        g.fillRect(x + off + 1, y + 1, w - 2, h - 2);
        g.fillStyle = 'rgba(20,10,5,0.22)';
        g.fillRect(x + off + 1, y + h - 3.5, w - 2, 2.5);
      }
    });
  },
  // limewash put on by hand: broad strokes a shade apart, a little grit, and a few hairline cracks
  plaster(g, rand) {
    g.fillStyle = grey(0.95);
    g.fillRect(0, 0, PX, PX);
    // what crosses an edge is drawn at the other one too
    const all = (draw: (x: number, y: number) => void) => [0, -PX].forEach((x) => [0, -PX].forEach((y) => draw(x, y)));
    for (let i = 0; i < 190; i++) {
      const [x, y, rx, ry, turn] = [rand() * PX, rand() * PX, 14 + rand() * 34, 5 + rand() * 12, (rand() - 0.5) * 1.2];
      g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(80,60,40,0.022)';
      all((ox, oy) => {
        g.beginPath();
        g.ellipse(x + ox, y + oy, rx, ry, turn, 0, Math.PI * 2);
        g.fill();
      });
    }
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(60,45,30,0.08)';
      g.fillRect(rand() * PX, rand() * PX, 1.5, 1.5);
    }
    g.strokeStyle = 'rgba(70,50,35,0.16)';
    g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      let [x, y] = [30 + rand() * 190, 30 + rand() * 120];
      g.beginPath();
      g.moveTo(x, y);
      for (let j = 0; j < 7; j++) g.lineTo((x += (rand() - 0.5) * 16), (y += 4 + rand() * 9));
      g.stroke();
    }
  },
  // boards laid level, each a tone of its own, with the grain running along them
  planks(g, rand) {
    const h = PX / 14;
    for (let j = 0; j < 14; j++) {
      g.fillStyle = grey(0.7 + rand() * 0.24, (rand() - 0.5) * 0.05);
      g.fillRect(0, j * h, PX, h);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = `rgba(25,12,0,${0.05 + rand() * 0.1})`;
        g.fillRect(0, j * h + 2 + rand() * (h - 6), PX, 1.2);
      }
      const end = rand() * PX;
      g.fillStyle = 'rgba(20,10,0,0.45)';
      g.fillRect(end, j * h, 1.6, h);
      g.fillRect(0, (j + 1) * h - 2.4, PX, 2.4);
      g.fillStyle = 'rgba(255,255,255,0.16)';
      g.fillRect(0, j * h, PX, 1.6);
    }
  },
  // cloth that hangs in soft folds, from top to bottom, with a seam between its lengths
  canvas(g, rand) {
    g.fillStyle = grey(0.9, 0.01);
    g.fillRect(0, 0, PX, PX);
    for (let i = 0; i < 34; i++) {
      const [x, wide, bend, phase, k] = [rand() * PX, 7 + rand() * 17, 2 + rand() * 6, rand() * 6.3, 0.05 + rand() * 0.09];
      // dark on one side of a fold, and light on the other
      const across = g.createLinearGradient(-wide, 0, wide, 0);
      for (const [t, ink] of [[0, 'rgba(20,14,30,0)'], [0.35, `rgba(20,14,30,${k})`], [0.55, `rgba(255,255,255,${k})`], [1, 'rgba(255,255,255,0)']] as const) across.addColorStop(t, ink);
      g.fillStyle = across;
      for (let y = 0; y < PX; y += 2) {
        const at = x + Math.sin((y / PX) * Math.PI * 2 + phase) * bend;
        for (const off of over(at, wide)) {
          g.save();
          g.translate(at + off, 0);
          g.fillRect(-wide, y, wide * 2, 2);
          g.restore();
        }
      }
    }
    for (let i = 0; i < 256; i += 2) {
      g.fillStyle = `rgba(20,14,10,${rand() * 0.03})`;
      g.fillRect(0, i, PX, 1);
      g.fillRect(i, 0, 1, PX);
    }
  },
  // crushed stone, as under a railway
  gravel(g, rand) {
    g.fillStyle = grey(0.5);
    g.fillRect(0, 0, PX, PX);
    finish(
      chips(rand, (corners, x, y) => {
        const k = 0.55 + rand() * 0.42;
        g.fillStyle = 'rgba(25,20,15,0.4)';
        // a little larger and lower down: its shade
        outlined(g, corners, x - 3, y - 5, 1.15);
        g.fillStyle = grey(k, (rand() - 0.4) * 0.07);
        outlined(g, corners, x, y);
      }),
    );
  },
  // small worn blocks, rounded at the edges, in sand
  setts(g, rand) {
    g.fillStyle = grey(0.52, 0.02);
    g.fillRect(0, 0, PX, PX);
    tiles(
      12,
      16,
      rand,
      (x, y, w, h) => {
        const k = 0.68 + rand() * 0.3;
        const warm = (rand() - 0.5) * 0.05;
        for (const off of [0, -PX]) {
          g.fillStyle = grey(k, warm);
          g.beginPath();
          g.roundRect(x + off + 1, y + 1, w - 2, h - 2, 4);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.16)';
          g.beginPath();
          g.ellipse(x + off + w * 0.46, y + h * 0.42, w * 0.3, h * 0.26, 0, 0, Math.PI * 2);
          g.fill();
        }
      },
      0.3,
    );
  },
  // broad sawn slabs of every length, close together
  flags(g, rand) {
    g.fillStyle = grey(0.6);
    g.fillRect(0, 0, PX, PX);
    tiles(
      3,
      4,
      rand,
      (x, y, w, h) => {
        const k = 0.84 + rand() * 0.16;
        const warm = (rand() - 0.5) * 0.03;
        const marks = Array.from({ length: 9 }, () => [rand() * (w - 16), rand() * (h - 10), 3 + rand() * 11, rand()]);
        for (const off of [0, -PX]) {
          g.fillStyle = grey(k, warm);
          g.fillRect(x + off + 1, y + 1, w - 2, h - 2);
          for (const [a, b, r, light] of marks) {
            g.fillStyle = light < 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(40,32,20,0.05)';
            g.fillRect(x + off + 3 + a, y + 3 + b, r, r * 0.5);
          }
        }
      },
      0.35,
    );
  },
  // packed by the wind: long soft ripples with a blue shade behind each, and a little grit
  snow(g, rand) {
    g.fillStyle = grey(0.95, -0.015);
    g.fillRect(0, 0, PX, PX);
    for (let i = 0; i < 150; i++) {
      const [x, y, rx, ry, turn] = [rand() * PX, rand() * PX, 22 + rand() * 40, 3 + rand() * 7, (rand() - 0.5) * 0.5];
      for (const ox of [0, -PX])
        for (const oy of [0, -PX])
          for (const [down, fill] of [[ry * 0.9, 'rgba(96,130,190,0.07)'], [0, 'rgba(255,255,255,0.2)']] as const) {
            g.fillStyle = fill;
            g.beginPath();
            g.ellipse(x + ox, y + oy + down, rx, ry, turn, 0, Math.PI * 2);
            g.fill();
          }
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rand() < 0.6 ? 'rgba(255,255,255,0.5)' : 'rgba(110,135,180,0.12)';
      g.fillRect(rand() * PX, rand() * PX, 1.4, 1.4);
    }
  },
  // sprays of long needles hanging one over another, darkest between them
  needles(g, rand, large = 1) {
    g.fillStyle = grey(0.7);
    g.fillRect(0, 0, PX, PX);
    g.lineCap = 'round';
    for (let i = 0; i < 520 / large ** 2; i++) {
      const [x, y, lean, k] = [rand() * PX, rand() * PX, (rand() - 0.5) * 0.3, 0.7 + rand() * 0.24];
      const spray = Array.from({ length: 6 }, (_, j) => ({ out: lean + (j / 5 - 0.5) * 0.75, long: (20 + rand() * 16) * large, k: k + (rand() - 0.5) * 0.14 }));
      around((ox, oy) => {
        for (const n of spray) {
          g.strokeStyle = grey(n.k, 0.015);
          g.lineWidth = 1.5 * large;
          g.beginPath();
          g.moveTo(x + ox, y + oy);
          g.quadraticCurveTo(x + ox + n.out * n.long * 0.75, y + oy + n.long * 0.45, x + ox + n.out * n.long, y + oy + n.long);
          g.stroke();
        }
      });
    }
  },
  // clumps of leaves, each with its shadow under it
  leaves(g, rand, large = 1) {
    g.fillStyle = grey(0.8);
    g.fillRect(0, 0, PX, PX);
    for (let i = 0; i < 1100 / large ** 2; i++) {
      const [x, y, r, turn, k] = [rand() * PX, rand() * PX, (4.5 + rand() * 4) * large, rand() * Math.PI, 0.83 + rand() * 0.12];
      around((ox, oy) => {
        for (const [down, fill] of [[1.5, 'rgba(20,28,16,0.12)'], [0, grey(k, 0.012)]] as const) {
          g.fillStyle = fill;
          g.beginPath();
          g.ellipse(x + ox, y + oy + down * large, r, r * 0.55, turn, 0, Math.PI * 2);
          g.fill();
        }
      });
    }
  },
  // long ridges with dark cracks between
  bark(g, rand) {
    g.fillStyle = grey(0.86);
    g.fillRect(0, 0, PX, PX);
    for (let i = 0; i < 420; i++) {
      const [x, y, long, bend, wide] = [rand() * PX, rand() * PX, 18 + rand() * 46, (rand() - 0.5) * 7, 1 + rand() * 2.2];
      const dark = rand() < 0.6;
      around((ox, oy) => {
        g.strokeStyle = dark ? 'rgba(18,10,6,0.32)' : 'rgba(255,248,236,0.22)';
        g.lineWidth = wide;
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + bend, y + oy + long / 2, x + ox, y + oy + long);
        g.stroke();
      });
    }
  },
  // weathered stone: broad stains, the grain of its crystals, lichen, and cracks with a lit edge
  rock(g, rand) {
    g.fillStyle = grey(0.8, 0.01);
    g.fillRect(0, 0, PX, PX);
    for (let i = 0; i < 90; i++) {
      const [x, y, rx, ry, turn] = [rand() * PX, rand() * PX, 14 + rand() * 40, 8 + rand() * 18, rand() * 3];
      g.fillStyle = rand() < 0.5 ? 'rgba(255,250,240,0.07)' : 'rgba(30,28,34,0.06)';
      around((ox, oy) => {
        g.beginPath();
        g.ellipse(x + ox, y + oy, rx, ry, turn, 0, Math.PI * 2);
        g.fill();
      });
    }
    for (let i = 0; i < 3800; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.17)' : 'rgba(20,18,24,0.16)';
      const s = 1 + rand() * 1.8;
      g.fillRect(rand() * PX, rand() * PX, s, s);
    }
    for (let i = 0; i < 46; i++) {
      const [x, y, r, warm] = [rand() * PX, rand() * PX, 2 + rand() * 6, rand()];
      g.fillStyle = warm < 0.6 ? 'rgba(236,236,214,0.3)' : 'rgba(214,190,110,0.26)';
      around((ox, oy) => {
        for (let j = 0; j < 4; j++) {
          g.beginPath();
          g.arc(x + ox + Math.cos(j * 1.7) * r * 0.6, y + oy + Math.sin(j * 1.7) * r * 0.6, r * (0.5 + (j % 2) * 0.25), 0, Math.PI * 2);
          g.fill();
        }
      });
    }
    cracks(rand, (line) => {
      for (const [down, ink, wide] of [[1.4, 'rgba(255,255,255,0.2)', 1.4], [0, 'rgba(18,15,20,0.42)', 1.6]] as const) {
        g.strokeStyle = ink;
        g.lineWidth = wide;
        g.beginPath();
        line.forEach(([a, b]) => g.lineTo(a + down * 0.5, b + down));
        g.stroke();
      }
    });
  },
  // dressed blocks with thin joints, for what pierStones says
  pier(g, rand) {
    g.fillStyle = grey(0.52);
    g.fillRect(0, 0, PX, PX);
    pierStones(rand, (x, y, w, h) => {
      const [k, warm] = [0.74 + rand() * 0.24, (rand() - 0.4) * 0.06];
      for (const off of [0, -PX]) {
        g.fillStyle = grey(k, warm);
        g.fillRect(x + off + 0.8, y + 0.8, w - 1.6, h - 1.6);
        g.fillStyle = 'rgba(255,255,255,0.2)';
        g.fillRect(x + off + 1.5, y + 1, w - 3, 1.2);
        g.fillStyle = 'rgba(25,18,10,0.28)';
        g.fillRect(x + off + 1.5, y + h - 2.8, w - 3, 1.8);
      }
    });
  },
  // a sawn beam: grain up and down it, a few knots, and cracks where it has dried
  timber(g, rand) {
    g.fillStyle = grey(0.84, 0.01);
    g.fillRect(0, 0, PX, PX);
    // every line bends round to where it began, so that one length runs on into the next
    const line = (x: number, bend: number, turn: number) => {
      for (const off of [-PX, 0, PX]) {
        g.beginPath();
        for (let y = 0; y <= PX; y += 16) g.lineTo(x + off + Math.sin((y / PX) * Math.PI * 2 + turn) * bend, y);
        g.stroke();
      }
    };
    for (let i = 0; i < 24; i++) {
      g.strokeStyle = rand() < 0.5 ? 'rgba(255,240,220,0.09)' : 'rgba(40,20,5,0.07)';
      g.lineWidth = 8 + rand() * 20;
      line(rand() * PX, 5, rand() * 6);
    }
    for (let i = 0; i < 110; i++) {
      g.strokeStyle = rand() < 0.7 ? `rgba(40,20,5,${0.08 + rand() * 0.16})` : 'rgba(255,240,220,0.16)';
      g.lineWidth = 0.8 + rand() * 1.4;
      line(rand() * PX, 2 + rand() * 4, rand() * 6);
    }
    for (let i = 0; i < 9; i++) {
      const [x, y, long] = [rand() * PX, rand() * PX, 34 + rand() * 70];
      around((ox, oy) => {
        g.fillStyle = 'rgba(25,12,4,0.5)';
        g.beginPath();
        g.ellipse(x + ox, y + oy + long / 2, 1.4, long / 2, 0, 0, Math.PI * 2);
        g.fill();
      });
    }
    for (let i = 0; i < 4; i++) {
      const [x, y, r] = [rand() * PX, rand() * PX, 4 + rand() * 4];
      around((ox, oy) => {
        for (const [by, k] of [[1.7, 0.12], [1.25, 0.16], [0.8, 0.34]]) {
          g.fillStyle = `rgba(35,16,5,${k})`;
          g.beginPath();
          g.ellipse(x + ox, y + oy, r * by, r * by * 1.7, 0, 0, Math.PI * 2);
          g.fill();
        }
      });
    }
  },
};
/** How much lighter to make a color, as the pictures darken it. Trees need it exact: those far off are drawn without a picture. */
export const LIFT: Partial<Record<Covering, number>> = { thatch: 1.52, plaster: 1.04, brick: 1.22, planks: 1.25, flags: 1.12, snow: 1.05, needles: 1.64, rock: 1.58, leaves: 1.43, bark: 1.67, timber: 1.94, gravel: 1.75, canvas: 1.2 };
export const lit = ({ of, color }: Facing) => new THREE.Color(color).multiplyScalar(LIFT[of] ?? 1.28);

const pictures = new Map<Covering, THREE.Texture>();
/** the same for those with some depth to them (carved.ts) */
const carved = new Map<Covering, Once<THREE.Texture>>();
function carvedOf(of: Covering) {
  let one = carved.get(of);
  if (!one) {
    one = new Once(function* () {
      const { t, mean } = yield* carvedPicture(of);
      means.set(t, mean);
      return t;
    });
    carved.set(of, one);
  }
  return one;
}
/** Paint all of those ahead of time, for a world that has them. */
export function* carvedInSteps(): Steps {
  for (const of of CARVED) yield* carvedOf(of).inSteps();
}
/** drawn when first needed, and kept: every route has the same ones */
function picture(of: Covering) {
  let t = pictures.get(of);
  if (!t) {
    const sharp = FINE.has(of) ? 2 : 1;
    const { c, g } = page(PX * sharp);
    g.scale(sharp, sharp);
    DRAW[of as Painted](g, dice());
    pictures.set(of, (t = repeating(c)));
  }
  return t;
}
function repeating(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // seen at a slant from the road
  t.anisotropy = 4;
  return t;
}

/** the same dice each time */
export function dice() {
  let s = 4711;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
function page(side: number) {
  const c = document.createElement('canvas');
  c.width = c.height = side;
  return { c, g: c.getContext('2d')! };
}

/** how many times as large the leaves are in each of its sizes, from the largest down: beyond these it's a blur */
const LARGE = [1, 1, 1.4, 2.8, 5.6];
/**
 * Leaves, needles and bark as one picture, in its red, green and blue: a tree has more than one of them on it (greens.ts), and
 * they're gray but for a hint. The graphics card needs the picture at half the size too, and half that, and so on, for what's
 * further off. Leaves would soon be a blur there. So in the smaller ones they're drawn larger and larger: from afar you see
 * clumps of leaves, always about as large on your screen.
 */
export const foliage = new Once(function* () {
  const sizes: HTMLCanvasElement[] = [];
  for (let side = PX * 2; side >= 1; side /= 2) {
    const { c, g } = page(side);
    const large = LARGE[sizes.length];
    if (!large) g.drawImage(sizes[sizes.length - 1], 0, 0, side, side);
    else {
      g.globalCompositeOperation = 'lighter';
      for (const [of, only] of [['leaves', '#f00'], ['needles', '#0f0'], ['bark', '#00f']] as const) {
        const one = page(side);
        one.g.scale(side / PX, side / PX);
        DRAW[of as Painted](one.g, dice(), large);
        one.g.globalCompositeOperation = 'multiply';
        one.g.fillStyle = only;
        one.g.fillRect(0, 0, PX, PX);
        g.drawImage(one.c, 0, 0);
        yield;
      }
    }
    sizes.push(c);
  }
  return Object.assign(repeating(sizes[0]), { mipmaps: sizes });
});

/** how far off leaves begin to blend into the plain color of the tree, and where they're gone (m): small and thick as they are, they'd turn to speckles */
const LEAVES_FADE_M = [10, 100];
/** a material with a covering's picture on it */
function pictured(of: Covering, how: THREE.MeshLambertMaterialParameters) {
  if (of === 'tin') return shines(new THREE.MeshLambertMaterial({ map: picture('metal'), ...how }));
  const carving = carvingLive.on && carvingOf(of);
  if (carving) {
    const mat = new THREE.MeshLambertMaterial({ map: carvedOf(of).now, flatShading: true, ...how });
    Object.assign(mat.userData, { carving, glints: true });
    return extend(mat, 'carved', { carved: true }, carvingLive);
  }
  const mat = new THREE.MeshLambertMaterial({ map: picture(of), flatShading: true, ...how });
  if (of !== 'leaves') return mat;
  return Object.assign(extend(mat, 'leaves fade', {}), { colorNode: (leafy ??= fading(of)) });
}
/** the same for all of them, or each would have a shader worked out for it alone */
let leafy: Val;
const fading = (of: Covering): Val => {
  const plain = vec3(1 / LIFT.leaves!);
  const leaf = mix(texture(picture(of), uv()).rgb, plain, smoothstep(LEAVES_FADE_M[0], LEAVES_FADE_M[1], length(positionView)));
  return vec4(materialReference('color', 'color').rgb.mul(leaf), 1);
};

/** a material of its own with a covering's picture on it, over the colors a thing already has */
export const clad = (of: Covering, vertexColors = true) => pictured(of, { color: lit({ of, color: '#ffffff' }), vertexColors });
/** the same for what's round, so that no edges show on it */
export function cladRound(of: Covering) {
  const mat = clad(of);
  mat.flatShading = false;
  return mat;
}

// they'd be black on the walls and roofs of the next world
keepers.add(() => {
  pictures.clear();
  carved.clear();
  foliage.forget();
  leafy = undefined;
});

const means = new WeakMap<THREE.Texture, THREE.Color | null>();
/** The color of a picture as a whole, as light; null if there's no telling. */
function meanOf(map: THREE.Texture) {
  let mean = means.get(map);
  if (mean !== undefined) return mean;
  mean = null;
  const from = map.image as HTMLCanvasElement | undefined;
  if (from && [...pictures.values()].includes(map)) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(from, 0, 0, 64, 64);
    const { data } = g.getImageData(0, 0, 64, 64);
    const one = new THREE.Color();
    mean = new THREE.Color(0, 0, 0);
    for (let i = 0; i < data.length; i += 4) mean.add(one.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace));
    mean.multiplyScalar(4 / data.length);
  }
  means.set(map, mean);
  return mean;
}

/** What a material multiplies the colors of its thing by, seen from so far off that its picture is a blur; null if it does more than that. */
export function plainOf(mat: THREE.MeshLambertMaterial): THREE.Color | null {
  const { colorNode } = mat as unknown as { colorNode?: unknown };
  if (colorNode) return colorNode === leafy ? mat.color.clone().multiplyScalar(1 / LIFT.leaves!) : null;
  if (!mat.map) return mat.color;
  const mean = meanOf(mat.map);
  return mean && mat.color.clone().multiply(mean);
}

/** the materials for coverings that go with each plain one, so a world shares its own */
const covered = new WeakMap<THREE.Material, Map<string, THREE.Material>>();
export function coveringFor(plain: THREE.Material, of: Covering, side: THREE.Side = THREE.FrontSide) {
  const own = covered.get(plain) ?? new Map<string, THREE.Material>();
  covered.set(plain, own);
  const mat = own.get(`${of} ${side}`) ?? pictured(of, { vertexColors: true, side });
  own.set(`${of} ${side}`, mat);
  return mat;
}
