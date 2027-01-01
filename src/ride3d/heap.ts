/**
 * The shapes of the still scenery on the graphics card, and where everything stands: all in a few long lists, which the
 * shaders look things up in (pulled.ts). A shape stays where it is, until it's let go of to make room for others.
 */
import * as THREE from 'three/webgpu';
import { Lists, type List } from './lists';
import { In, readCorners, trianglesFrom } from './packed';
import { kindOf, layoutOf, LISTS, ROWS, WORD, type Layout } from './pulled';
import type { Quality } from './quality';
import { unread, unreadFaces } from './unread';

/** the lists of corners and of triangles are this long (bytes), but for a shape that's longer yet. A shader may be shown 128 MB at the most */
const CORNERS = 1 << 24;
const TRIANGLES = 1 << 23;
/** and there are so many of each before the short ones (lists.ts): nearly what the busiest places need, as one that's mostly empty is a waste */
export const LONG_LISTS: Record<Quality, readonly [corners: number, triangles: number]> = { ultra: [4, 3], medium: [4, 3], low: [2, 2] };

/** Where the triangles of a shape are: in which list, and from which of the corners in there on. */
interface Triangles {
  triangles: List;
  first: number;
  /** are there too many corners for numbers of 16 bits? */
  wide: boolean;
}
/** The same for its corners. */
export interface Shape extends Triangles {
  corners: List;
  base: number;
  /** from here on that list is its own, up to the last of its corners (bytes) */
  from: number;
}

/** Which corners the triangles of a shape have: `n` numbers, of 16 bits unless they're `wide`. Packed, as the book has them, or as they are, which is let go of once they're in a list, and with neither each corner is there once. */
interface Faces {
  readonly n: number;
  readonly wide: boolean;
  readonly packed?: Uint8Array;
  numbers?: Uint16Array | Uint32Array;
  at?: Triangles;
  /** how many of the shapes that have them are in the lists */
  shapes: number;
}
/** A shape as it's kept: three.js would have a dozen things for each. */
export interface Form {
  readonly layout: Layout;
  /** how many corners it has */
  readonly n: number;
  readonly faces: Faces;
  /** what there is to say about them: packed, or the shape itself, which is let go of once it's in the lists. Then that's the only place it is */
  readonly packed?: Uint8Array;
  own?: THREE.BufferGeometry;
  /** where it is, if it's there */
  at?: Shape;
  /** for how many things something of it is drawn, in all kinds of pictures (scenery.ts) */
  uses: number;
}

/** Shapes as that: many things may have the same one, and many shapes the same triangles, as the squares of the land do. */
export class Forms {
  private all = new Map<THREE.BufferGeometry, Form>();
  private shared = new Map<THREE.BufferAttribute, Faces>();

  of(g: THREE.BufferGeometry) {
    let form = this.all.get(g);
    if (!form) {
      const n = g.getAttribute('position').count;
      const packed = unread(g);
      this.all.set(g, (form = { layout: packed?.layout ?? layoutOf(g), n, faces: this.facesOf(g.index, n), packed: packed?.packed, own: packed ? undefined : g, at: undefined, uses: 0 }));
    }
    return form;
  }
  private facesOf(index: THREE.BufferAttribute | null, n: number): Faces {
    if (!index) return { n, wide: true, shapes: 0 };
    let faces = this.shared.get(index);
    if (!faces) {
      const packed = unreadFaces(index);
      this.shared.set(index, (faces = { n: index.count, wide: kindOf(index) === Uint32Array, packed, numbers: packed ? undefined : (index.array as Uint16Array | Uint32Array), at: undefined, shapes: 0 }));
    }
    return faces;
  }
}

/** What it needs of a graphics card. `write` has to come before all that's drawn from then on, and may as well come before what already waits to be drawn. */
export interface Card {
  device: Pick<GPUDevice, 'createBuffer' | 'createBindGroup'>;
  write(to: GPUBuffer, at: number, data: ArrayBufferView, from?: number, size?: number): void;
}

/** There's no room for a shape: let go of others (`leave`), so many bytes of them if there are. Were there any? If not, there has to be one more list. */
type Clear = (bytes: number) => boolean;

/** what bind groups three.js has made for the two lists, and which of them comes where in it */
export interface Told {
  layout: GPUBindGroupLayout;
  order: readonly ('corners' | 'places')[];
}

export class Heap {
  private corners: Lists;
  private triangles: Lists;
  private places?: GPUBuffer;
  private groups = new Map<string, GPUBindGroup>();
  /** the layouts three.js has made for them have no names of their own */
  private names = new Map<GPUBindGroupLayout, number>();
  private words = new Uint32Array(1 << 16);
  /** how much memory it takes there, and how much of its shapes has been handed over so far (bytes) */
  bytes = 0;
  given = 0;

  /** How long are its lists (bytes), and how many of them are? */
  constructor(private card: Card, { corners = CORNERS, triangles = TRIANGLES, long = LONG_LISTS.ultra } = {}) {
    const lists = (label: string, each: number, many: number, usage: number) => {
      const make = (size: number) => {
        this.bytes += size;
        return card.device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
      };
      return new Lists(each, make, many);
    };
    this.corners = lists('corners', corners, long[0], GPUBufferUsage.STORAGE);
    this.triangles = lists('triangles', triangles, long[1], GPUBufferUsage.INDEX);
  }

  /** Where a shape is: it's put there if it isn't yet. */
  shape(form: Form, clear: Clear = () => false): Shape {
    return (form.at ??= this.put(form, clear));
  }

  private room(of: Lists, bytes: number, each: number, clear: Clear) {
    for (;;) {
      const room = of.take(bytes, each);
      if (room) return room;
      // not all there is, as some of it may be wanted again soon, but enough for a while
      if (!clear(of.size / 8)) of.add(bytes);
    }
  }

  private put(form: Form, clear: Clear): Shape {
    const { layout, n, faces, packed, own } = form;
    const { words } = layout;
    const each = words * WORD;
    // corners are counted from the start of the list, as if all in it were of this kind
    const { list: corners, from, at } = this.room(this.corners, n * each, each, clear);
    if (this.words.length < n * words) this.words = new Uint32Array(2 ** Math.ceil(Math.log2(n * words)));
    if (packed) readCorners(new In(packed), layout, n, this.words);
    else weave(own!, layout, this.words, n);
    if (n) this.card.write(corners.buffer, at, this.words, 0, n * words);
    this.given += n * each;
    faces.at ??= this.trianglesOf(faces, clear);
    faces.shapes++;
    form.own = faces.numbers = undefined;
    // who else may need its numbers says so (slim.ts)
    if (own) for (const a of [...Object.values(own.attributes), own.index] as (THREE.BufferAttribute | null)[]) (a as unknown as { onUploadCallback?(): void } | null)?.onUploadCallback?.();
    return { corners, base: at / each, from, ...faces.at };
  }

  private trianglesOf({ n, wide, packed, numbers }: Faces, clear: Clear): Triangles {
    const of = packed ? trianglesFrom(packed, n, wide) : (numbers ?? Uint32Array.from({ length: n }, (_, i) => i));
    // whole words only
    const odd = of.byteLength % WORD;
    const all = odd ? new Uint16Array(of.length + 1) : of;
    if (odd) all.set(of);
    const { list: triangles, at } = this.room(this.triangles, all.byteLength, WORD, clear);
    if (all.length) this.card.write(triangles.buffer, at, all, 0, all.length);
    this.given += all.byteLength;
    return { triangles, first: at / of.BYTES_PER_ELEMENT, wide };
  }

  /** Let go of a shape nothing is drawn of, to have room for others, unless it couldn't be put there again. How many bytes is that? */
  leave(form: Form) {
    const { at, layout, n, packed, faces } = form;
    if (!at || !packed) return 0;
    const { corners, base, from } = at;
    const to = (base + n) * layout.words * WORD;
    this.corners.leave(corners, from, to);
    form.at = undefined;
    if (--faces.shapes || !faces.packed) return to - from;
    const { triangles, first, wide } = faces.at!;
    const each = wide ? 4 : 2;
    const long = Math.ceil((faces.n * each) / WORD) * WORD;
    this.triangles.leave(triangles, first * each, first * each + long);
    faces.at = undefined;
    return to - from + long;
  }

  /** Say where everything stands: four times four numbers each (pulled.ts). */
  stand(rows: Float32Array) {
    this.places?.destroy();
    this.bytes += rows.byteLength - (this.places?.size ?? 0);
    this.places = this.card.device.createBuffer({ label: 'places', size: Math.max(rows.byteLength, ROWS * 16), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    if (rows.length) this.card.write(this.places, 0, rows, 0, rows.length);
    this.groups.clear();
  }

  /** What has a shader look in that list of corners, in place of what three.js made. */
  group({ layout, order }: Told, corners: List) {
    let name = this.names.get(layout);
    if (name === undefined) this.names.set(layout, (name = this.names.size));
    const key = `${name} ${order.join()} ${corners.n}`;
    let g = this.groups.get(key);
    if (!g) this.groups.set(key, (g = this.card.device.createBindGroup({ label: LISTS, layout, entries: order.map((what, binding) => ({ binding, resource: { buffer: what === 'corners' ? corners.buffer : this.places! } })) })));
    return g;
  }

  dispose() {
    this.corners.dispose();
    this.triangles.dispose();
    this.places?.destroy();
    this.groups.clear();
    this.bytes = 0;
  }
}

/** Put together all there is to say about each corner of a shape. */
export function weave(g: THREE.BufferGeometry, { words, said }: Layout, out: Uint32Array, n = g.getAttribute('position').count) {
  const numbers = new Float32Array(out.buffer, out.byteOffset, out.length);
  for (const { name, how, size, at } of said) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    const { array } = a;
    if (array.length < n * size) throw new Error(`the ${name} of a shape is gone`);
    if (how !== 'numbers') {
      const all = array.byteOffset % 4 ? array.slice() : array;
      const from = new Uint32Array(all.buffer, all.byteOffset, n);
      for (let i = 0, to = at; i < n; i++, to += words) out[to] = from[i];
    } else if (array instanceof Float32Array && !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) {
      if (size === 3) {
        for (let i = 0, k = 0, to = at; i < n; i++, k += 3, to += words) {
          numbers[to] = array[k];
          numbers[to + 1] = array[k + 1];
          numbers[to + 2] = array[k + 2];
        }
      } else for (let i = 0, k = 0, to = at; i < n; i++, to += words) for (let j = 0; j < size; j++) numbers[to + j] = array[k++];
    } else for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) numbers[i * words + at + j] = a.getComponent(i, j);
  }
}
