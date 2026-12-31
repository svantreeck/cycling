/**
 * What takes long to work out and is the same for everyone: how high the land is, what grows and stands where, and the
 * shapes of all that. The app's build works it out and writes it down (bake.ts), and a device that has it by then
 * (ahead.ts) reads it instead. The code is the same for all of them: it says what it would like to have `ready`, and how
 * to work that out.
 *
 * It's a book with chapters, each of which is read in the order it was written in. So whatever leads up to something
 * being asked for has to come out the same on every device, and each time: no dice of its own, no clock, and nothing that
 * a scene before it left behind (`aside`). Each thing in there says a little about how it came to be, and if that isn't
 * so on this device, the chapter is no use to it, and what it has built so far is thrown away.
 */
import * as THREE from 'three/webgpu';
import { In, Out, readCorners, readList, readTriangles, Sheet, writeCorners, writeList, writeTriangles } from './packed';
import { layoutFor, type Layout } from './pulled';
import type { Steps } from './steps';
import { unreadList, unreadShape } from './unread';

/** A chapter that's open. */
export interface Page {
  /** is it being read, and not written? */
  readonly reads: boolean;
  /** What comes next in it. `said`: a little about how it came to be. While it's being written, that's what `make` makes. */
  next<T>(said: Said, make: () => T): T;
  /** That was all of it. */
  close(): void;
}
type Said = string | number;
export interface Book {
  /** The chapter of that name, or none if it's to be worked out: it may be worth waiting for. */
  open(name: string): Steps<Page | undefined>;
}

/** the part of a scene that's being built right now, and its page, if there is one */
let now: { page?: Page } | undefined;
function during<T>(next: typeof now, run: () => T): T {
  const before = now;
  now = next;
  try {
    return run();
  } finally {
    now = before;
  }
}
/** Other things go on between its steps, which have nothing to do with it. */
function* stepsDuring<T>(next: typeof now, steps: Steps<T>): Steps<T> {
  for (;;) {
    const r = during(next, () => steps.next());
    if (r.done) return r.value;
    yield r.value;
  }
}

/** Build part of a scene, with that chapter of the book if it's there. */
export function* chapter<T>(book: Book | undefined, name: string, steps: Steps<T>): Steps<T> {
  const page = book && (yield* book.open(name));
  const out = yield* stepsDuring({ page }, steps);
  page?.close();
  return out;
}

/** Something that takes long to work out: from the book, if it's in there, and else as `make` does. */
export const ready = <T>(said: Said, make: () => T): T => (now?.page ? now.page.next(said, () => during({}, make)) : make());
/** The same for what's worked out in steps. */
export function* readyInSteps<T>(said: Said, make: () => Steps<T>): Steps<T> {
  const page = now?.page;
  const made = page?.reads ? undefined : yield* page ? stepsDuring({}, make()) : make();
  return page ? page.next(said, () => made as T) : (made as T);
}
/** Is the scene being built, and not something else, like a rider's portrait? */
export const inScene = () => !!now;
/** Will it all be read anyway? Then nothing needs to be put together for it. */
export const isRead = () => !!now?.page?.reads;
/** Does this happen on every device, whether it reads a chapter or writes it? */
const inBook = () => !!now?.page;
/** Counts what goes into something that's then built in one go: none of it needs to if that's in the book. */
export class Tally {
  private n = 0;
  private skipped = false;

  /** One more. Is it to be left out? */
  skip() {
    if (inBook()) this.n++;
    return (this.skipped = isRead());
  }
  /** What it has come to, from the book or as `make` makes it. */
  ready<T>(make: () => T): T {
    const { n } = this;
    if (n && this.skipped !== isRead()) throw new Error('something was begun in one chapter and finished in another');
    this.n = 0;
    return ready(n, make);
  }
}

/** What's kept from one scene to the next is only made for the first, so it can't be in the book. */
export const aside = <T>(make: () => T): T => during(undefined, make);

/** The book isn't about what this device has built so far: it has to do without. */
export class Astray extends Error {}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
/** what stands for a value that isn't just itself, by this key */
const IS = '$';
type Mark = { [IS]: string } & Record<string, Json>;

const LISTS = { Float32Array, Float64Array, Int8Array, Uint8Array, Uint16Array, Uint32Array, Int32Array };
type ListName = keyof typeof LISTS;

/** what a file is made of: this, which says how long it is, and then all the numbers */
interface Contents {
  all: [Said, Json][];
  /** what's said about the corners of its shapes */
  layouts: Json;
}

/** which corners the triangles of a shape have: from where to where in the file */
interface List {
  at: number;
  end: number;
  n: number;
  wide: boolean;
}
/** a shape: which layout it has, how many corners, and where they are, the box round it, and how far it reaches from the middle of that */
interface Shape {
  as: number;
  n: number;
  at: number;
  end: number;
  list: List | null;
  box: number[];
  r: number;
}
/** the last two are in steps of 2 mm */
const STEPS = 512;

const isPlain = (x: unknown): x is Record<string, unknown> => !!x && Object.getPrototypeOf(x) === Object.prototype;
/** shorter lists of whatever it is aren't worth taking apart */
const FEW = 4;

/** A chapter that's being written. */
export class Writing implements Page {
  readonly reads = false;
  /** how long it took to work out (ms) */
  ms = 0;
  private from = performance.now();
  private out = new Out();
  private all: [Said, Json][] = [];
  private layouts: Layout[] = [];
  /** lists of triangles that shapes have in common */
  private lists = new Map<THREE.BufferAttribute, List>();

  next<T>(said: Said, make: () => T): T {
    const made = make();
    this.all.push([said, this.keep(made)]);
    return made;
  }
  close() {
    this.ms = performance.now() - this.from;
  }

  /** the file */
  get bytes() {
    const contents: Contents = { all: this.all, layouts: this.layouts.map(({ said }) => said.map(({ name, how, size }) => ({ name, how, size }))) };
    const text = new TextEncoder().encode(JSON.stringify(contents));
    const out = new Out();
    out.word(text.length);
    out.put(text);
    out.put(this.out.bytes);
    return out.bytes.slice();
  }

  private list(all: ArrayLike<number>, wide?: number) {
    const { at } = this.out;
    writeList(this.out, all, wide);
    return at;
  }

  private keep(x: unknown): Json {
    if (x === null || typeof x === 'boolean' || typeof x === 'string') return x;
    if (typeof x === 'number') return Number.isFinite(x) ? x : { [IS]: 'number', is: String(x) };
    if (x === undefined) return { [IS]: 'nothing' };
    if (Array.isArray(x)) return this.keepAll(x);
    if (ArrayBuffer.isView(x) && x.constructor.name in LISTS) return { [IS]: 'list', as: x.constructor.name, n: (x as Float32Array).length, at: this.list(x as Float32Array) };
    if (x instanceof Sheet) return { [IS]: 'sheet', wide: x.wide, n: x.all.length, at: this.list(x.all, x.wide) };
    if (x instanceof THREE.Color) return { [IS]: 'color', of: [x.r, x.g, x.b] };
    if (x instanceof THREE.Vector3 && x.constructor === THREE.Vector3) return { [IS]: 'point', of: x.toArray() };
    if (x instanceof THREE.BufferGeometry) return this.shape(x);
    if (isPlain(x) && !(IS in x)) return Object.fromEntries(Object.entries(x).flatMap(([k, v]) => (v === undefined ? [] : [[k, this.keep(v)]])));
    throw new Error(`the book can't keep ${typeof x === 'object' ? `a ${x.constructor.name}` : typeof x}`);
  }

  /** Many things of a kind are taken apart, so that what's alike in them comes together. */
  private keepAll(all: unknown[]): Json {
    const n = all.length;
    if (n < FEW) return all.map((x) => this.keep(x));
    if (all.every((x) => typeof x === 'number')) return { [IS]: 'list', as: 'Array', n, at: this.list(all) };
    if (all.every((x) => typeof x === 'string')) {
      const names = [...new Set(all)];
      return { [IS]: 'names', names, which: this.keep(all.map((x) => names.indexOf(x))) };
    }
    const some = all.filter((x) => x !== undefined);
    if (some.length && some.length < n) return { [IS]: 'some', there: this.keep(all.map((x) => +(x !== undefined))), of: this.keep(some) };
    if (all.every(Array.isArray)) return { [IS]: 'lists', long: this.keep(all.map((x) => x.length)), of: this.keep(all.flat()) };
    if (all.every((x) => x instanceof THREE.Color)) return { [IS]: 'colors', of: this.keep(all.flatMap((c) => [c.r, c.g, c.b])) };
    if (all.every(isPlain)) {
      const keys = [...new Set(all.flatMap((x) => Object.keys(x)))];
      return { [IS]: 'rows', n, of: Object.fromEntries(keys.map((k) => [k, this.keep(all.map((x) => x[k]))])) };
    }
    return all.map((x) => this.keep(x));
  }

  private shape(g: THREE.BufferGeometry): Json {
    const { at } = this.out;
    const { layout, n, of } = writeCorners(this.out, g);
    const end = this.out.at;
    if (!this.layouts.includes(layout)) this.layouts.push(layout);
    let list = !of && g.index && this.lists.get(g.index);
    if (g.index && !list) {
      writeTriangles(this.out, of ?? g.index.array);
      list = { at: end, end: this.out.at, n: g.index.count, wide: n > 65_535 };
      if (!of) this.lists.set(g.index, list);
    }
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const position = g.getAttribute('position');
    const [middle, p] = [g.boundingBox!.getCenter(new THREE.Vector3()), new THREE.Vector3()];
    let most = 0;
    for (let i = 0; i < position.count; i++) most = Math.max(most, middle.distanceToSquared(p.fromBufferAttribute(position, i)));
    // as large as it may be once its corners have been rounded
    const out = (x: number) => Math.ceil(x * STEPS + 1);
    const shape: Shape = { as: this.layouts.indexOf(layout), n, at, end, list: list || null, box: [...min.toArray().map((x) => -out(-x)), ...max.toArray().map(out)], r: out(Math.sqrt(most)) };
    return { [IS]: 'shape', ...(shape as unknown as Record<string, Json>) };
  }
}

/** A chapter that's being read. */
export class Reading implements Page {
  readonly reads = true;
  private contents: Contents;
  private layouts: Layout[];
  private at = 0;
  private lists = new Map<number, THREE.BufferAttribute>();

  constructor(
    private name: string,
    private bytes: Uint8Array,
  ) {
    const from = new In(bytes);
    this.contents = JSON.parse(new TextDecoder().decode(from.take(from.word()))) as Contents;
    this.bytes = bytes.subarray(from.at);
    this.layouts = (this.contents.layouts as unknown as { name: string; how: 'numbers' | 'small' | 'signed'; size: number }[][]).map((said) => layoutFor(said));
  }

  next<T>(said: Said): T {
    const { all } = this.contents;
    const [was, kept] = all[this.at] ?? ['the end'];
    if (was !== said) throw new Astray(`${this.name}, ${this.at}: it says ${was}, and not ${said}`);
    // it's of no use to anyone after this
    all[this.at++] = ['', null];
    return this.take(kept!) as T;
  }
  close() {
    const { length } = this.contents.all;
    if (this.at < length) throw new Astray(`${this.name}: ${this.at} of ${length} were asked for`);
  }

  private take(x: Json): unknown {
    if (x === null || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.map((y) => this.take(y));
    if (IS in x) return this.unmark(x as Mark);
    for (const k in x) x[k] = this.take(x[k]) as Json;
    return x;
  }

  private unmark(x: Mark): unknown {
    const { n, at } = x as unknown as { n: number; at: number };
    switch (x[IS]) {
      case 'number':
        return Number(x.is);
      case 'nothing':
        return undefined;
      case 'list':
        return readList(new In(this.bytes, at), x.as === 'Array' ? new Array<number>(n).fill(0) : new LISTS[x.as as ListName](n));
      case 'sheet':
        return new Sheet(x.wide as number, readList(new In(this.bytes, at), new Float32Array(n)));
      case 'color':
        return new THREE.Color().fromArray(x.of as number[]);
      case 'point':
        return new THREE.Vector3().fromArray(x.of as number[]);
      case 'shape':
        return this.shape(x as unknown as Shape);
    }
    const all = this.take(x.of ?? x.which) as unknown[];
    switch (x[IS]) {
      case 'names':
        return all.map((i) => (x.names as string[])[i as number]);
      case 'some': {
        let i = 0;
        return (this.take(x.there) as number[]).map((is) => (is ? all[i++] : undefined));
      }
      case 'lists': {
        let i = 0;
        return (this.take(x.long) as number[]).map((long) => all.slice(i, (i += long)));
      }
      case 'colors':
        return Array.from({ length: all.length / 3 }, (_, i) => new THREE.Color().fromArray(all as number[], i * 3));
      case 'rows': {
        const columns = Object.entries(all as unknown as Record<string, unknown[]>);
        return Array.from({ length: n }, (_, i) => {
          const row: Record<string, unknown> = {};
          for (const [k, column] of columns) if (column[i] !== undefined) row[k] = column[i];
          return row;
        });
      }
    }
    throw new Error(`the book has a ${x[IS]} in it`);
  }

  private shape({ as, n, at, end, list, box, r }: Shape) {
    // of its own, or none of the chapter could be let go of as long as any of its shapes is there
    const packed = this.bytes.slice(at, end);
    const [min, max] = [0, 3].map((i) => new THREE.Vector3().fromArray(box, i).divideScalar(STEPS));
    const layout = this.layouts[as];
    return unreadShape(layout, n, list && this.list(list), new THREE.Box3(min, max), r / STEPS, (out) => readCorners(new In(packed), layout, n, out));
  }
  private list({ at, end, n, wide }: List) {
    let had = this.lists.get(at);
    if (!had) {
      const packed = this.bytes.slice(at, end);
      this.lists.set(at, (had = unreadList(wide, n, () => readTriangles(new In(packed), wide ? new Uint32Array(n) : new Uint16Array(n)))));
    }
    return had;
  }
}
