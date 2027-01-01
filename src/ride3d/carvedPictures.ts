/** The pictures for carved.ts: each is painted twice at once, in its color and in how high it stands (black to white). */
import * as THREE from 'three/webgpu';
import { CARVED_PX, type Carving } from './carved';
import { barrels, chips, courses, cracks, dice, grey, outlined, over, pierStones, PX, straws, tiles, wallStones, type Covering, type Pen } from './coverings';
import { partOf, type Steps } from './steps';

/** a stone: `inset` from its joints, rising over `round` to its top, which leans a little its own way */
interface Stone {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** What's so wide, from x on, is drawn here, and again across the edge if it crosses that, so that the picture repeats. */
const places = (x: number, wide: number) => (x + wide > PX ? [x, x - PX] : [x]);

/** Say how high a stone stands: from `low` at its edges to about `high`, over `round` pixels, and with a lean of its own. */
function raise(g: Pen, { x, y, w, h }: Stone, rand: () => number, { low = 0.3, high = 0.85, round = 4, lean = 0.12, corner = 4 }) {
  const turn = rand() * Math.PI * 2;
  const own = high + (rand() - 0.5) * lean;
  const draw = (x0: number) => {
    const N = 5;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const k = low + (own - low) * Math.sin((t * Math.PI) / 2);
      const by = round * t;
      if (i < N - 1) g.fillStyle = grey(k);
      else {
        const [cx, cy, r] = [x0 + w / 2, y + h / 2, Math.max(w, h) / 2];
        const slope = g.createLinearGradient(cx - Math.cos(turn) * r, cy - Math.sin(turn) * r, cx + Math.cos(turn) * r, cy + Math.sin(turn) * r);
        slope.addColorStop(0, grey(k - lean));
        slope.addColorStop(1, grey(k + lean * 0.6));
        g.fillStyle = slope;
      }
      g.beginPath();
      g.roundRect(x0 + by, y + by, Math.max(1, w - 2 * by), Math.max(1, h - 2 * by), corner);
      g.fill();
    }
  };
  places(x, w).forEach(draw);
}

/** blotches over all of it: in the color, or as dents and bumps */
function blotches(g: Pen, rand: () => number, n: number, [small, large]: [number, number], light: string, dark: string) {
  for (let i = 0; i < n; i++) {
    const [x, y, r, turn] = [rand() * PX, rand() * PX, small + rand() * (large - small), rand() * 3];
    g.fillStyle = rand() < 0.5 ? light : dark;
    for (const ox of over(x, r))
      for (const oy of over(y, r)) {
        g.beginPath();
        g.ellipse(x + ox, y + oy, r, r * 0.6, turn, 0, Math.PI * 2);
        g.fill();
      }
  }
}

const fill = (g: Pen, k: number, warm = 0) => {
  g.fillStyle = grey(k, warm);
  g.fillRect(0, 0, PX, PX);
};
/** a stone's own color, in both places if it crosses the edge */
function flat(g: Pen, { x, y, w, h }: Stone, color: string, inset: number, corner: number) {
  g.fillStyle = color;
  for (const x0 of places(x, w)) {
    g.beginPath();
    g.roundRect(x0 + inset, y + inset, w - 2 * inset, h - 2 * inset, corner);
    g.fill();
  }
}

/** `g` is the pen for the color, `up` the one for how high it is */
type Both = (g: Pen, up: Pen, rand: () => number) => void | Steps;

interface Carved {
  how: Carving;
  /** blurred by so many pixels each way, twice */
  soft: number;
  paint: Both;
}
/** Plaster, wooden shingles and metal sheets were tried as well: it hardly shows there, and each takes 1 MB more on the graphics card. */
const PAINT: Partial<Record<Covering, Carved>> = {
  setts: {
    how: { depth: 0.034, shine: 0.2, gloss: 18 },
    soft: 2,
    paint(g, up, rand) {
      fill(g, 0.52, 0.02);
      fill(up, 0.16);
      tiles(12, 16, rand, (x, y, w, h) => {
        const s = { x, y, w, h };
        flat(g, s, grey(0.7 + rand() * 0.28, (rand() - 0.5) * 0.05), 0.9, 4);
        raise(up, { x: x + 0.4, y: y + 0.4, w: w - 0.8, h: h - 0.8 }, rand, { low: 0.42, high: 0.86, round: 3.6, lean: 0.09, corner: 4 });
      }, 0.3);
      blotches(g, rand, 500, [0.6, 2.2], 'rgba(255,255,255,0.1)', 'rgba(40,30,20,0.09)');
    },
  },
  // smaller than on the other levels, and no two of one color: broad pale slabs look like poured concrete from the road
  flags: {
    how: { depth: 0.045, shine: 0.2, gloss: 20 },
    soft: 2,
    paint(g, up, rand) {
      fill(g, 0.4, 0.02);
      fill(up, 0.08);
      tiles(4, 6, rand, (x, y, w, h) => {
        const s = { x, y, w, h };
        flat(g, s, grey(0.66 + rand() * 0.34, (rand() - 0.45) * 0.09), 1.3, 3);
        raise(up, { x: x + 0.9, y: y + 0.9, w: w - 1.8, h: h - 1.8 }, rand, { low: 0.35, high: 0.84, round: 3, lean: 0.13, corner: 3 });
      }, 0.4);
      blotches(g, rand, 220, [2, 9], 'rgba(255,255,255,0.08)', 'rgba(40,32,20,0.07)');
      // worn hollow by all those feet
      blotches(up, rand, 420, [1.5, 5], 'rgba(255,255,255,0.035)', 'rgba(0,0,0,0.035)');
    },
  },
  stone: {
    how: { depth: 0.06, shine: 0.08, gloss: 10 },
    soft: 2,
    paint(g, up, rand) {
      fill(g, 0.5);
      fill(up, 0.1);
      wallStones(rand, (x, y, w, h) => {
        const s = { x, y, w, h };
        flat(g, s, grey(0.72 + rand() * 0.28, (rand() - 0.4) * 0.07), 1.5, 4);
        raise(up, { x: x + 1, y: y + 1, w: w - 2, h: h - 2 }, rand, { low: 0.3, high: 0.8, round: 4, lean: 0.13, corner: 4 });
      });
      blotches(g, rand, 260, [1, 5], 'rgba(255,255,255,0.08)', 'rgba(30,24,16,0.08)');
      // hewn, not sawn
      blotches(up, rand, 420, [2, 7], 'rgba(255,255,255,0.1)', 'rgba(0,0,0,0.1)');
    },
  },
  pier: {
    how: { depth: 0.045, shine: 0.06, gloss: 10 },
    soft: 1,
    paint(g, up, rand) {
      fill(g, 0.5);
      fill(up, 0.1);
      pierStones(rand, (x, y, w, h) => {
        const s = { x, y, w, h };
        flat(g, s, grey(0.74 + rand() * 0.24, (rand() - 0.4) * 0.07), 1, 2);
        raise(up, { x: x + 0.6, y: y + 0.6, w: w - 1.2, h: h - 1.2 }, rand, { low: 0.3, high: 0.82, round: 3, lean: 0.09, corner: 2 });
      });
      blotches(g, rand, 260, [0.8, 4], 'rgba(255,255,255,0.08)', 'rgba(30,24,16,0.08)');
      blotches(up, rand, 420, [1.5, 5], 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.08)');
    },
  },
  brick: {
    how: { depth: 0.022, shine: 0.05, gloss: 10 },
    soft: 1,
    paint(g, up, rand) {
      fill(g, 0.8);
      fill(up, 0.15);
      tiles(8, 16, rand, (x, y, w, h) => {
        const s = { x, y, w, h };
        flat(g, s, grey(0.6 + rand() * 0.34, (rand() - 0.5) * 0.06), 1, 1);
        raise(up, { x: x + 0.6, y: y + 0.6, w: w - 1.2, h: h - 1.2 }, rand, { low: 0.4, high: 0.85, round: 1.6, lean: 0.1, corner: 1 });
      });
      blotches(g, rand, 500, [0.6, 2], 'rgba(255,255,255,0.08)', 'rgba(20,10,5,0.1)');
    },
  },
  clay: {
    how: { depth: 0.16, shine: 0.1, gloss: 12 },
    soft: 1,
    *paint(g, up, rand) {
      yield* barrels('clay', g, rand, (bulge) => (bulge > 0 ? 0.78 + 0.22 * Math.sqrt(bulge) : 0.58), up);
      blotches(g, rand, 420, [0.8, 4], 'rgba(255,240,220,0.08)', 'rgba(40,20,10,0.1)');
    },
  },
  // smoked or glazed, so they shine more
  kawara: {
    how: { depth: 0.18, shine: 0.3, gloss: 26 },
    soft: 1,
    *paint(g, up, rand) {
      yield* barrels('kawara', g, rand, (bulge) => (bulge > 0 ? 0.84 + 0.16 * Math.sqrt(bulge) : 0.56), up);
      blotches(g, rand, 200, [0.8, 4], 'rgba(255,255,255,0.05)', 'rgba(20,20,30,0.06)');
    },
  },
  // boards: decks, walls and gates. Poles and beams have a picture of their own, and grain enough in it
  planks: {
    how: { depth: 0.024, shine: 0.07, gloss: 14 },
    soft: 1,
    paint(g, up, rand) {
      const h = PX / 14;
      fill(g, 0.36, 0.02);
      fill(up, 0.1);
      for (let j = 0; j < 14; j++) {
        const s = { x: rand() * PX, y: j * h, w: PX, h };
        flat(g, s, grey(0.68 + rand() * 0.3, (rand() - 0.5) * 0.06), 0.6, 0.5);
        raise(up, { x: s.x + 0.5, y: s.y + 0.5, w: s.w - 1, h: h - 1 }, rand, { low: 0.35, high: 0.8, round: 1.5, lean: 0.12, corner: 1 });
        // the grain runs along it
        for (let i = 0; i < 26; i++) {
          const [x, y, long, k] = [rand() * PX, s.y + 1.5 + rand() * (h - 3.5), 24 + rand() * 110, rand()];
          for (const x0 of places(x, long)) {
            g.fillStyle = k < 0.25 ? 'rgba(255,245,230,0.1)' : `rgba(30,14,2,${0.06 + k * 0.14})`;
            g.fillRect(x0, y, long, 0.6);
            up.fillStyle = `rgba(0,0,0,${0.05 + k * 0.13})`;
            up.fillRect(x0, y, long, 0.7);
          }
        }
        // and there are two nails at each end
        for (const end of [-3, 3])
          for (const at of [0.28, 0.72]) {
            const x = (s.x + end + PX) % PX;
            g.fillStyle = 'rgba(25,18,14,0.6)';
            g.fillRect(x - 0.6, s.y + h * at - 0.6, 1.2, 1.2);
          }
      }
    },
  },
  gravel: {
    how: { depth: 0.045, shine: 0.03, gloss: 8 },
    soft: 1,
    *paint(g, up, rand) {
      fill(g, 0.45);
      fill(up, 0.1);
      yield* chips(rand, (corners, x, y) => {
        const [k, high] = [0.58 + rand() * 0.4, 0.45 + rand() * 0.45];
        g.fillStyle = 'rgba(25,20,15,0.3)';
        outlined(g, corners, x, y, 1.2);
        g.fillStyle = grey(k, (rand() - 0.4) * 0.07);
        outlined(g, corners, x, y);
        up.fillStyle = grey(high * 0.6);
        outlined(up, corners, x, y);
        up.fillStyle = grey(high);
        outlined(up, corners, x, y, 0.6);
      });
    },
  },
  // combed straw, each layer thicker toward its lower edge
  thatch: {
    how: { depth: 0.09, shine: 0.04, gloss: 8 },
    soft: 1,
    *paint(g, up, rand) {
      fill(g, 0.66, 0.03);
      fill(up, 0.5);
      courses((x, low, high, wide) => {
        const down = up.createLinearGradient(0, low - high, 0, low);
        for (const [t, k] of [[0, 0.3], [0.85, 0.6], [1, 0.5]] as const) down.addColorStop(t, grey(k));
        up.fillStyle = down;
        up.fillRect(x, low - high, wide, high);
      });
      yield* straws(rand, (x, y, long, lean, k) => {
        for (const [pen, ink, wide] of [[g, grey(0.5 + k * 0.48, 0.04 - k * 0.02), 0.6 + (1 - k) * 0.4], [up, `rgba(${k > 0.5 ? '255,255,255' : '0,0,0'},${Math.abs(k - 0.5) * 0.45})`, 0.9]] as const) {
          pen.strokeStyle = ink;
          pen.lineWidth = wide;
          pen.beginPath();
          pen.moveTo(x, y);
          pen.lineTo(x + lean, y + long);
          pen.stroke();
        }
      });
      courses((x, low, high, wide) => {
        const dark = g.createLinearGradient(0, low - high * 0.15, 0, low);
        dark.addColorStop(0, 'rgba(50,30,5,0)');
        dark.addColorStop(1, 'rgba(50,30,5,0.22)');
        g.fillStyle = dark;
        g.fillRect(x, low - high * 0.15, wide, high * 0.15);
      });
    },
  },
  // split along many small planes, pitted and cracked
  rock: {
    how: { depth: 0.13, shine: 0.05, gloss: 9 },
    soft: 2,
    *paint(g, up, rand) {
      fill(g, 0.8, 0.01);
      fill(up, 0.55);
      blotches(g, rand, 90, [14, 54], 'rgba(255,250,240,0.07)', 'rgba(30,28,34,0.06)');
      for (let i = 0; i < 420; i++) {
        // large ones first, and smaller chips out of those
        const [x, y, r, turn, n, lean] = [rand() * PX, rand() * PX, 7 + (1 - i / 420) * 34 + rand() * 8, rand() * 6.3, 4 + Math.floor(rand() * 3), rand() * 6.3];
        const corners = Array.from({ length: n }, (_, k): [number, number] => {
          const a = turn + ((k + rand() * 0.6) / n) * Math.PI * 2;
          return [Math.cos(a) * r, Math.sin(a) * r * 0.7];
        });
        const [dx, dy] = [Math.cos(lean) * r, Math.sin(lean) * r];
        // high on one side, and level with what's round it on the other
        for (const ox of [-PX, 0, PX])
          for (const oy of [-PX, 0, PX]) {
            const [cx, cy] = [x + ox, y + oy];
            if (cx < -r || cy < -r || cx > PX + r || cy > PX + r) continue;
            const slope = up.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
            slope.addColorStop(0, 'rgba(255,255,255,0.42)');
            slope.addColorStop(0.5, 'rgba(128,128,128,0.35)');
            slope.addColorStop(1, 'rgba(0,0,0,0.42)');
            up.fillStyle = slope;
            outlined(up, corners.map(([a, b]) => [cx + a, cy + b]), cx, cy);
          }
      }
      yield;
      blotches(up, rand, 900, [0.8, 3.5], 'rgba(255,255,255,0.1)', 'rgba(0,0,0,0.13)');
      for (let i = 0; i < 3800; i++) {
        g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.15)' : 'rgba(20,18,24,0.15)';
        const s = 0.6 + rand() * 1.5;
        g.fillRect(rand() * PX, rand() * PX, s, s);
      }
      // lichen
      blotches(g, rand, 130, [1.5, 7], 'rgba(232,232,210,0.16)', 'rgba(214,190,110,0.15)');
      cracks(rand, (line) => {
        for (const [pen, ink, wide] of [[g, 'rgba(18,15,20,0.3)', 0.8], [up, 'rgba(0,0,0,0.28)', 1]] as const) {
          pen.strokeStyle = ink;
          pen.lineWidth = wide;
          pen.beginPath();
          line.forEach(([a, b]) => pen.lineTo(a, b));
          pen.stroke();
        }
      });
    },
  },
  slate: {
    how: { depth: 0.035, shine: 0.14, gloss: 24 },
    soft: 1,
    paint(g, up, rand) {
      fill(up, 0.1);
      tiles(7, 8, rand, (x, y, w, h) => {
        const k = 0.7 + rand() * 0.3;
        const lean = (rand() - 0.5) * 0.14;
        const warm = -0.02 + rand() * 0.02;
        for (const off of [0, -PX]) {
          g.fillStyle = grey(k, warm);
          g.fillRect(x + off, y, w, h);
          g.fillStyle = 'rgba(10,12,20,0.5)';
          g.fillRect(x + off, y + h - 1.6, w, 1.6);
          g.fillRect(x + off, y, 1.3, h);
          const down = up.createLinearGradient(x + off, y, x + off + w * 0.3, y + h);
          down.addColorStop(0, grey(0.3 - lean));
          down.addColorStop(1, grey(0.84 + lean));
          up.fillStyle = down;
          up.fillRect(x + off + 1, y, w - 1.4, h - 1.2);
        }
      });
      blotches(up, rand, 200, [2, 8], 'rgba(255,255,255,0.06)', 'rgba(0,0,0,0.06)');
    },
  },
};

export const carvingOf = (of: Covering) => PAINT[of]?.how;
/** all there are */
export const CARVED = Object.keys(PAINT) as Covering[];

/** Blur how high it is twice, each time so many pixels both ways, going on at the other side where it ends. */
function soften(k: Float32Array, by: number) {
  const S = CARVED_PX;
  const n = 2 * by + 1;
  // a row of it as it was, with what comes before it and after it
  const was = new Float32Array(S + n);
  const alongRows = () => {
    for (let row = 0; row < S * S; row += S) {
      was.set(k.subarray(row, row + S), by);
      was.copyWithin(0, S, S + by);
      was.copyWithin(S + by, by, n);
      let sum = 0;
      for (let i = 0; i < n; i++) sum += was[i];
      for (let i = 0; i < S; i++) {
        k[row + i] = sum / n;
        sum += was[i + n] - was[i];
      }
    }
  };
  // columns are done as rows, with all of it turned over: going down them takes twice as long
  for (let way = 0; way < 2; way++) {
    alongRows();
    alongRows();
    for (let y = 0; y < S; y++)
      for (let x = 0; x < y; x++) {
        const [a, b] = [y * S + x, x * S + y];
        const other = k[a];
        k[a] = k[b];
        k[b] = other;
      }
  }
}

/** What has been painted with a pen, which is done with then: Safari would let go of its canvas late. */
function read(pen: Pen) {
  const { data } = pen.getImageData(0, 0, CARVED_PX, CARVED_PX);
  pen.canvas.width = 0;
  return data;
}

/** The picture, and its color as a whole, as light. */
export function* carvedPicture(of: Covering): Steps<{ t: THREE.DataTexture; mean: THREE.Color }> {
  const S = CARVED_PX;
  const { paint, soft } = PAINT[of]!;
  const [g, up] = [0, 1].map(() => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    // told that it'll be read, the browser would paint all of it with the processor, which takes half as long again
    const pen = c.getContext('2d')!;
    pen.scale(S / PX, S / PX);
    return pen;
  });
  yield* partOf(paint(g, up, dice()));
  yield;
  const color = read(g);
  yield;
  const high = read(up);
  yield;
  // worked out in the memory they came in: a megabyte each, and twelve pictures are painted in a row
  const heights = new Float32Array(high.buffer);
  for (let i = 0; i < S * S; i++) heights[i] = high[i * 4];
  soften(heights, soft);
  yield;
  const data = new Uint8Array(color.buffer);
  const wide = S * 4;
  // from the bottom up, as other pictures lie on the card
  for (let y = 0; y < S / 2; y++) {
    const [a, b] = [y * wide, (S - 1 - y) * wide];
    const row = data.slice(a, a + wide);
    data.copyWithin(a, b, b + wide);
    data.set(row, b);
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) data[y * wide + x * 4 + 3] = heights[(S - 1 - y) * S + x];
  const [one, mean] = [new THREE.Color(), new THREE.Color(0, 0, 0)];
  for (let y = 0; y < S; y += 8)
    for (let x = 0; x < S; x += 8) {
      const at = y * wide + x * 4;
      mean.add(one.setRGB(data[at] / 255, data[at + 1] / 255, data[at + 2] / 255, THREE.SRGBColorSpace));
    }
  mean.multiplyScalar(64 / (S * S));
  const t = new THREE.DataTexture(data, S, S);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return { t, mean };
}
