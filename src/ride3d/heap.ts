/**
 * The shapes of the still scenery on the graphics card, and where everything stands: all in a few long lists, which the
 * shaders look things up in (pulled.ts). What's in there stays there.
 */
import * as THREE from 'three/webgpu';
import { layoutOf, LISTS, ROWS, WORD, type Layout } from './pulled';
import { unread } from './unread';

/** the lists of corners and of triangles are this long (bytes), but for a shape that's longer yet. A shader may be shown 128 MB at the most */
const CORNERS = 1 << 24;
const TRIANGLES = 1 << 23;

interface List {
  readonly buffer: GPUBuffer;
  readonly size: number;
  used: number;
  /** its place among those of its kind */
  readonly n: number;
}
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
}

/** What it needs of a graphics card. `write` has to come before all that's drawn from then on, and may as well come before what already waits to be drawn. */
export interface Card {
  device: Pick<GPUDevice, 'createBuffer' | 'createBindGroup'>;
  write(to: GPUBuffer, at: number, data: ArrayBufferView, from?: number, size?: number): void;
}

/** what bind groups three.js has made for the two lists, and which of them comes where in it */
export interface Told {
  layout: GPUBindGroupLayout;
  order: readonly ('corners' | 'places')[];
}

const even = (n: number, of: number) => Math.ceil(n / of) * of;

export class Heap {
  private corners: List[] = [];
  private triangles: List[] = [];
  private places?: GPUBuffer;
  private shapes = new WeakMap<THREE.BufferGeometry, Shape>();
  /** shapes may have their triangles in common, as the squares of the land do */
  private shared = new WeakMap<THREE.BufferAttribute, Triangles>();
  private groups = new Map<string, GPUBindGroup>();
  /** the layouts three.js has made for them have no names of their own */
  private names = new Map<GPUBindGroupLayout, number>();
  private words = new Uint32Array(1 << 16);
  /** how much memory it takes there, and how much of its shapes has been handed over so far (bytes) */
  bytes = 0;
  given = 0;

  constructor(private card: Card) {}

  private list(of: List[], label: string, room: number, need: number, usage: number) {
    let l = of.at(-1);
    if (!l || l.used + need > l.size) {
      const size = Math.max(room, even(need, 256));
      l = { buffer: this.card.device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST }), size, used: 0, n: of.length };
      this.bytes += size;
      of.push(l);
    }
    return l;
  }

  /** Is it there already? */
  has(g: THREE.BufferGeometry) {
    return this.shapes.has(g);
  }

  /** Where a shape is, once it's been put there: `g` may forget its numbers after that. */
  shape(g: THREE.BufferGeometry): Shape {
    const had = this.shapes.get(g);
    if (had) return had;
    const kept = unread(g);
    const layout = kept?.layout ?? layoutOf(g);
    const { words } = layout;
    const n = g.getAttribute('position').count;
    const each = words * WORD;
    // corners are counted from the start of the list, as if all in it were of this kind
    const corners = this.list(this.corners, 'corners', CORNERS, (n + 1) * each, GPUBufferUsage.STORAGE);
    const base = Math.ceil(corners.used / each);
    if (this.words.length < n * words) this.words = new Uint32Array(2 ** Math.ceil(Math.log2(n * words)));
    if (kept) kept.unpack(this.words);
    else weave(g, layout, this.words, n);
    if (n) this.card.write(corners.buffer, base * each, this.words, 0, n * words);
    corners.used = (base + n) * each;
    this.given += n * each;

    const { index } = g;
    const known = index && this.shared.get(index);
    const triangles = known ?? this.trianglesOf(index ? (index.array as Uint16Array | Uint32Array) : Uint32Array.from({ length: n }, (_, i) => i));
    if (index && !known) this.shared.set(index, triangles);
    const shape = { corners, base, ...triangles };
    this.shapes.set(g, shape);
    for (const a of [...Object.values(g.attributes), g.index] as (THREE.BufferAttribute | null)[]) (a as unknown as { onUploadCallback?(): void } | null)?.onUploadCallback?.();
    return shape;
  }

  private trianglesOf(of: Uint16Array | Uint32Array): Triangles {
    const triangles = this.list(this.triangles, 'triangles', TRIANGLES, even(of.byteLength, 4), GPUBufferUsage.INDEX);
    const at = triangles.used;
    // whole words only
    const odd = of.byteLength % 4;
    const all = odd ? new Uint16Array(of.length + 1) : of;
    if (odd) all.set(of);
    if (all.length) this.card.write(triangles.buffer, at, all, 0, all.length);
    triangles.used = at + all.byteLength;
    this.given += all.byteLength;
    return { triangles, first: at / of.BYTES_PER_ELEMENT, wide: of.BYTES_PER_ELEMENT === 4 };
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
    for (const { buffer } of [...this.corners, ...this.triangles]) buffer.destroy();
    this.places?.destroy();
    this.corners = [];
    this.triangles = [];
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
