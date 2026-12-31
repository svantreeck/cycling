/**
 * Numbers and shapes in few bytes: the app's build writes them, and riders' devices read them (book.ts). What comes
 * next is mostly near what came before it, so only how far it is from that is kept, in a byte or two. Zipped, a shape
 * takes a tenth of what it does on the graphics card. Each way of writing something stands next to that of reading it.
 */
import * as THREE from 'three/webgpu';
import { layoutOf, type Layout } from './pulled';
import { alikeBy } from './slim';

/** Bytes, written one after another. */
export class Out {
  private all = new Uint8Array(1 << 16);
  at = 0;

  put(bytes: ArrayLike<number>) {
    const to = this.at;
    this.at += bytes.length;
    if (this.at > this.all.length) {
      const had = this.all;
      this.all = new Uint8Array(Math.max(had.length * 2, this.at));
      this.all.set(had);
    }
    this.all.set(bytes, to);
  }
  byte(x: number) {
    this.put([x]);
  }
  word(x: number) {
    this.put([x & 255, (x >>> 8) & 255, (x >>> 16) & 255, x >>> 24]);
  }
  /** all of them */
  get bytes() {
    return this.all.subarray(0, this.at);
  }
}

/** The same, read from `at` on. */
export class In {
  constructor(
    readonly bytes: Uint8Array,
    public at = 0,
  ) {}
  byte() {
    return this.bytes[this.at++];
  }
  word() {
    const { bytes, at } = this;
    this.at += 4;
    return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
  }
  take(n: number) {
    this.at += n;
    return this.bytes.subarray(this.at - n, this.at);
  }
}

/** Numbers either side of zero as ones that aren't below it: those near it stay small. */
const folded = (x: number) => ((x << 1) ^ (x >> 31)) >>> 0;
const unfolded = (x: number) => (x >>> 1) ^ -(x & 1);

/** how a list of whole numbers is kept: all of them 0, in a byte each, or in two, first the low ones of all and then the high ones; those that don't fit in there either come after that */
const enum Wide {
  None,
  One,
  Two,
  Odd,
}
const ODD = 0xffff;

/** Keep whole numbers, none below 0. */
function writeWhole(out: Out, all: ArrayLike<number>) {
  let most = 0;
  for (let i = 0; i < all.length; i++) most = Math.max(most, all[i]);
  const wide = !most ? Wide.None : most < 256 ? Wide.One : most < ODD ? Wide.Two : Wide.Odd;
  out.byte(wide);
  if (wide === Wide.None) return;
  const odd: number[] = [];
  const [low, high] = [new Uint8Array(all.length), new Uint8Array(all.length)];
  for (let i = 0; i < all.length; i++) {
    const x = Math.min(all[i], ODD);
    if (x === ODD) odd.push(all[i]);
    low[i] = x & 255;
    high[i] = x >>> 8;
  }
  out.put(low);
  if (wide >= Wide.Two) out.put(high);
  for (const x of odd) out.word(x);
}

let room = new Uint32Array(1 << 16);
/** `n` of them, which are there until the next are read. */
function readWhole(from: In, n: number): Uint32Array {
  if (room.length < n) room = new Uint32Array(2 ** Math.ceil(Math.log2(n)));
  const all = room;
  const wide = from.byte();
  if (wide === Wide.None) return all.fill(0, 0, n);
  const { bytes, at } = from;
  if (wide === Wide.One) for (let i = 0; i < n; i++) all[i] = bytes[at + i];
  else for (let i = 0, high = at + n; i < n; i++) all[i] = bytes[at + i] | (bytes[high + i] << 8);
  from.at += wide === Wide.One ? n : n * 2;
  if (wide === Wide.Odd) for (let i = 0; i < n; i++) if (all[i] === ODD) all[i] = from.word();
  return all;
}

/** Numbers in rows, `wide` of them in each, that are near to those beside and above them: how high the land is. */
export class Sheet {
  constructor(
    readonly wide: number,
    readonly all: Float32Array,
  ) {}
}

/** what a list's numbers are taken from: nothing, the one before each, or, in a sheet, those beside and above it. The other two are kept as they are, in 4 or 8 bytes */
const enum From {
  Nothing,
  Before,
  Beside,
  Four,
  Eight,
}
/** numbers in no coarser steps than one in 2 to the power of so many are kept as they are */
const FINEST = 20;

/** in how many steps to one they all are, if there's such a number: a power of two */
function stepsIn(all: ArrayLike<number>) {
  let k = 0;
  for (let i = 0; i < all.length; i++) {
    while (k <= FINEST && !Number.isInteger(all[i] * 2 ** k)) k++;
    if (k > FINEST || !(Math.abs(all[i]) * 2 ** k < 2 ** 28)) return;
  }
  return k;
}
/** what to take the ith from: with `wide` 0 it's a list, and else a sheet that wide */
const guess = (all: ArrayLike<number>, i: number, wide: number) => {
  if (!wide) return i ? all[i - 1] : 0;
  const [left, up] = [i % wide > 0, i >= wide];
  if (left && up) return all[i - 1] + all[i - wide] - all[i - wide - 1];
  return left ? all[i - 1] : up ? all[i - wide] : 0;
};

/** Keep numbers of any kind, exactly. */
export function writeList(out: Out, all: ArrayLike<number>, wide = 0) {
  const k = stepsIn(all);
  if (k === undefined) {
    const own = Float32Array.from(all);
    const four = own.every((x, i) => Object.is(x, all[i]));
    const { buffer } = four ? own : Float64Array.from(all);
    const [bytes, each] = [new Uint8Array(buffer), four ? 4 : 8];
    out.byte(four ? From.Four : From.Eight);
    // the first byte of all of them, then the second: those are more alike
    for (let b = 0; b < each; b++) out.put(Uint8Array.from({ length: all.length }, (_, i) => bytes[i * each + b]));
    return;
  }
  const whole = Int32Array.from(all, (x) => x * 2 ** k);
  const ways = [
    { from: From.Nothing, own: Uint32Array.from(whole, folded) },
    { from: From.Before, own: Uint32Array.from(whole, (x, i) => folded(x - guess(whole, i, 0))) },
    ...(wide ? [{ from: From.Beside, own: Uint32Array.from(whole, (x, i) => folded(x - guess(whole, i, wide))) }] : []),
  ].map((w) => ({ ...w, bits: w.own.reduce((sum, x) => sum + Math.log2(x + 1), 0) }));
  const { from, own } = ways.reduce((a, b) => (b.bits < a.bits ? b : a));
  out.byte(from);
  out.byte(k);
  if (from === From.Beside) out.word(wide);
  writeWhole(out, own);
}

/** Fill `to` with them again. */
export function readList<T extends number[] | THREE.TypedArray>(at: In, to: T): T {
  const from: From = at.byte();
  const n = to.length;
  if (from === From.Four || from === From.Eight) {
    const each = from === From.Four ? 4 : 8;
    const bytes = new Uint8Array(n * each);
    for (let b = 0; b < each; b++) {
      const own = at.take(n);
      for (let i = 0; i < n; i++) bytes[i * each + b] = own[i];
    }
    const all = from === From.Four ? new Float32Array(bytes.buffer) : new Float64Array(bytes.buffer);
    for (let i = 0; i < n; i++) to[i] = all[i];
    return to;
  }
  const by = 2 ** -at.byte();
  const wide = from === From.Beside ? at.word() : 0;
  const all = readWhole(at, n);
  if (from === From.Nothing) for (let i = 0; i < n; i++) to[i] = unfolded(all[i]) * by;
  else for (let i = 0; i < n; i++) to[i] = guess(to, i, wide) + unfolded(all[i]) * by;
  return to;
}

/** a position is kept to 2 mm, and all else there is to say about a corner to a thousandth */
const stepsOf = (name: string) => (name === 'position' ? 512 : 1024);
/** a corner in the same spot as one of so many before it only says which */
const NEAR = 255;
/** so many colors have a table of their own, or a shape with this many corners to each */
const FEW = 256;
const EACH = 4;

/** Which triangles there are, each of three of a shape's corners: they mostly go on with the next corner that none has had yet. */
export function writeTriangles(out: Out, of: ArrayLike<number>) {
  let next = 0;
  const all = new Uint32Array(of.length);
  for (let i = 0; i < of.length; i++) {
    all[i] = folded(next - of[i]);
    if (of[i] >= next) next = of[i] + 1;
  }
  writeWhole(out, all);
}
export function readTriangles<T extends Uint16Array | Uint32Array>(from: In, to: T): T {
  const all = readWhole(from, to.length);
  let next = 0;
  for (let i = 0; i < to.length; i++) {
    const at = next - unfolded(all[i]);
    to[i] = at;
    if (at >= next) next = at + 1;
  }
  return to;
}

/** Those of a shape, from bytes of their own: `n` numbers, `wide` if 16 bits won't do for them. */
export const trianglesFrom = (packed: Uint8Array, n: number, wide: boolean) => readTriangles(new In(packed), wide ? new Uint32Array(n) : new Uint16Array(n));

/** What's said of each corner, in whole steps: `each` numbers for one, side by side. */
interface Whole {
  layout: Layout;
  n: number;
  each: number;
  all: Int32Array;
}
function wholeOf(g: THREE.BufferGeometry): Whole {
  const layout = layoutOf(g);
  const n = g.getAttribute('position').count;
  const each = layout.words;
  const all = new Int32Array(n * each);
  for (const { name, how, size, at } of layout.said) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    if (how !== 'numbers') {
      const words = new Int32Array(a.array.slice(0, n * 4).buffer);
      for (let i = 0; i < n; i++) all[i * each + at] = words[i];
    } else
      for (let i = 0; i < n; i++)
        for (let k = 0; k < size; k++) {
          const x = Math.round(a.getComponent(i, k) * stepsOf(name));
          // the difference between two has to fit as well
          if (!(Math.abs(x) < 2 ** 29)) throw new Error(`the ${name} of a corner can't be ${a.getComponent(i, k)}`);
          all[i * each + at + k] = x;
        }
  }
  return { layout, n, each, all };
}

/** Keep what there is to say about the corners of a shape. Those that are the same in every way become one: `of` is which corners its triangles have then, if any did. */
export function writeCorners(out: Out, g: THREE.BufferGeometry): { layout: Layout; n: number; of?: Uint32Array } {
  const { layout, n: had, each, all } = wholeOf(g);
  const same = g.index ? alikeBy(all, each, had) : undefined;
  const kept = same && same.from.length < had ? same.from : Uint32Array.from({ length: had }, (_, i) => i);
  for (const { how, size, at } of layout.said) {
    const own = (k: number) => Int32Array.from(kept, (i) => all[i * each + at + k]);
    if (how === 'numbers') writeNumbers(out, Array.from({ length: size }, (_, k) => own(k)));
    else writeSmall(out, own(0));
  }
  return { layout, n: kept.length, of: kept.length < had ? Uint32Array.from(g.index!.array, (i) => same!.of[i]) : undefined };
}

/** Numbers of a few kinds for each corner, that belong together. */
function writeNumbers(out: Out, columns: Int32Array[]) {
  const n = columns[0].length;
  const back = new Uint8Array(n);
  const last = new Map<string, number>();
  let near = 0;
  for (let i = 0; i < n; i++) {
    const key = columns.map((c) => c[i]).join();
    const was = last.get(key);
    last.set(key, i);
    if (was === undefined || i - was > NEAR) continue;
    back[i] = i - was;
    near++;
  }
  // it takes a byte for each of them
  const some = near > n / 16;
  out.byte(+some);
  if (some) out.put(back);
  for (const c of columns) {
    const all: number[] = [];
    let before = 0;
    for (let i = 0; i < n; i++) {
      if (some && back[i]) continue;
      all.push(folded(c[i] - before));
      before = c[i];
    }
    writeWhole(out, all);
  }
}

/** Four small numbers in one, for each corner: mostly there are only a few different ones. */
function writeSmall(out: Out, all: Int32Array) {
  const which = new Map<number, number>();
  for (const x of all) if (!which.has(x)) which.set(x, which.size);
  const few = which.size <= FEW || which.size * EACH < all.length;
  out.byte(+few);
  if (few) {
    out.word(which.size);
    for (const x of which.keys()) out.word(x >>> 0);
    writeWhole(out, Array.from(all, (x) => which.get(x)!));
    return;
  }
  for (let k = 0; k < 32; k += 8) out.put(Uint8Array.from(all, (x, i) => ((x >>> k) & 255) - (i ? (all[i - 1] >>> k) & 255 : 0)));
}

/** Put it all together again, as heap.ts wants it: corner by corner, in words of 4 bytes. */
export function readCorners(from: In, { said, words }: Layout, n: number, out: Uint32Array) {
  const numbers = new Float32Array(out.buffer, out.byteOffset, out.length);
  for (const { name, how, size, at } of said) {
    if (how !== 'numbers') {
      readSmall(from, n, out, at, words);
      continue;
    }
    const by = 1 / stepsOf(name);
    const back = from.byte() ? from.take(n) : undefined;
    let fresh = n;
    if (back) for (let i = 0; i < n; i++) if (back[i]) fresh--;
    for (let k = 0; k < size; k++) {
      const all = readWhole(from, fresh);
      let x = 0;
      if (!back) {
        for (let i = 0, to = at + k; i < n; i++, to += words) {
          x += unfolded(all[i]);
          numbers[to] = x * by;
        }
        continue;
      }
      for (let i = 0, j = 0, to = at + k; i < n; i++, to += words) {
        const b = back[i];
        if (b) out[to] = out[to - b * words];
        else {
          x += unfolded(all[j++]);
          numbers[to] = x * by;
        }
      }
    }
  }
}

function readSmall(from: In, n: number, out: Uint32Array, at: number, words: number) {
  if (from.byte()) {
    const table = Uint32Array.from({ length: from.word() }, () => from.word());
    const all = readWhole(from, n);
    for (let i = 0, to = at; i < n; i++, to += words) out[to] = table[all[i]];
    return;
  }
  const { bytes, at: a } = from;
  let [r, g, b, by] = [0, 0, 0, 0];
  for (let i = 0, to = at; i < n; i++, to += words) {
    r = (r + bytes[a + i]) & 255;
    g = (g + bytes[a + n + i]) & 255;
    b = (b + bytes[a + n * 2 + i]) & 255;
    by = (by + bytes[a + n * 3 + i]) & 255;
    out[to] = r | (g << 8) | (b << 16) | (by << 24);
  }
  from.at += n * 4;
}
