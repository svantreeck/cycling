/**
 * Shapes that have come from a file (book.ts): what there is to say about their corners stays packed, as it came, until
 * the graphics card is to have it (heap.ts). Many never get there, as you only ride by some of the world. If anything
 * here asks for the numbers all the same, they're unpacked for that.
 */
import * as THREE from 'three/webgpu';
import type { Layout } from './pulled';

type Kind = new (n: number) => THREE.TypedArray;

/** Something said about each corner, or which corners the triangles have: only read when it's asked for. */
class Unread extends THREE.BufferAttribute {
  private numbers?: THREE.TypedArray;

  constructor(
    readonly kind: Kind,
    size: number,
    n: number,
    private read: (() => THREE.TypedArray) | undefined,
    private gone?: () => void,
  ) {
    super(new kind(0), size, size === 4 && kind !== Float32Array);
    this.numbers = undefined;
    (this as { count: number }).count = n;
  }

  /** or has it been let go of? */
  get there() {
    return !!(this.read || this.numbers?.length);
  }
  get own() {
    return (this.numbers ??= this.read?.() ?? new this.kind(0));
  }
  set own(numbers: THREE.TypedArray) {
    this.numbers = numbers;
  }

  /** a copy is like any other */
  override clone() {
    return new THREE.BufferAttribute(this.array.slice(), this.itemSize, this.normalized) as this;
  }

  // the graphics card has it: nobody needs it any more
  override onUpload() {
    return this;
  }
  override onUploadCallback = () => {
    this.numbers = this.read = undefined;
    this.gone?.();
  };
}
// in the class itself TypeScript won't have it, as three.js has a plain property there
Object.defineProperty(Unread.prototype, 'array', {
  get(this: Unread) {
    return this.own;
  },
  set(this: Unread, numbers: THREE.TypedArray) {
    this.own = numbers;
  },
});

/** What kind of numbers something is said in: to ask that of them would have them read. */
export const kindOf = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute) => (a instanceof Unread ? a.kind : ((a as THREE.BufferAttribute).array.constructor as Kind));

/** Are its numbers still here, or has the graphics card had them (slim.ts)? */
export const isThere = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => (a instanceof Unread ? a.there : a.array.length > 0);

/** Which corners the triangles of a shape have: `n` numbers. */
export const unreadList = (wide: boolean, n: number, read: () => THREE.TypedArray): THREE.BufferAttribute => new Unread(wide ? Uint32Array : Uint16Array, 1, n, read);

/** What there is to say about the `n` corners of a shape, for the graphics card: `unpack` puts it in words of 4 bytes, corner by corner. */
interface Corners {
  readonly layout: Layout;
  readonly n: number;
  unpack(out: Uint32Array): void;
  /** has anything here asked for some of it? */
  asked: boolean;
}
const known = new WeakMap<THREE.BufferGeometry, Corners>();

/** A shape of which nothing has been read yet but how big it is. */
export function unreadShape(layout: Layout, n: number, index: THREE.BufferAttribute | null, box: THREE.Box3, radius: number, unpack: (out: Uint32Array) => void) {
  const g = new THREE.BufferGeometry();
  const corners: Corners = { layout, n, unpack, asked: false };
  let all: Uint32Array | undefined;
  const ask = () => {
    corners.asked = true;
    if (!all) unpack((all = new Uint32Array(n * layout.words)));
    return all;
  };
  for (const { name, how, size, at } of layout.said) {
    const kind = how === 'numbers' ? Float32Array : how === 'small' ? Uint8Array : Int8Array;
    const words = how === 'numbers' ? size : 1;
    g.setAttribute(
      name,
      new Unread(
        kind,
        size,
        n,
        () => {
          const from = ask();
          const own = new Uint32Array(n * words);
          for (let i = 0; i < n; i++) for (let k = 0; k < words; k++) own[i * words + k] = from[i * layout.words + at + k];
          return new kind(own.buffer);
        },
        () => known.delete(g),
      ),
    );
  }
  g.setIndex(index);
  g.boundingBox = box;
  g.boundingSphere = new THREE.Sphere(box.getCenter(new THREE.Vector3()), radius);
  known.set(g, corners);
  return g;
}

/** The corners of a shape as they came, unless something here has looked at them, there's more to say about them by now, or the graphics card has had them. */
export function unread(g: THREE.BufferGeometry): Readonly<Corners> | undefined {
  const corners = known.get(g);
  const all = Object.values(g.attributes);
  return corners && !corners.asked && all.length === corners.layout.said.length && all.every((a) => a instanceof Unread) ? corners : undefined;
}
