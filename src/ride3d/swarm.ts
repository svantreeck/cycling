/**
 * Many small squares with something drawn on each, such as smoke and flames, wherever they are in the world, all in one go.
 * Each has twelve numbers from which the graphics card works out where it is and what it looks like, so they only have to
 * be sent there again once you've come near others.
 */
import * as THREE from 'three/webgpu';

/** which are near enough is looked up again after a move this far (m) */
const AGAIN_M = 25;
/** how many numbers each has: three times four */
export const EACH = 12;

interface SwarmOpts<T> {
  /** where to find them on what's been built (`userData`), and how they look there `by` times as large */
  name: string;
  scaled: (thing: T, by: number) => T;
  /** the numbers of each of its squares, and how many of those it has */
  squares: (thing: T) => Iterable<number[]>;
  count: (thing: T) => number;
  /** at most so many squares, and how near they have to be (m) */
  most: number;
  seenM: number;
  /** so many more, before those: their numbers are up to someone else */
  own?: number[][];
}

export class Swarm<T extends { at: THREE.Vector3 }> {
  /** its corners are -1…1 each way; `a`, `b` and `c` are the numbers */
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  readonly buffer: THREE.InstancedInterleavedBuffer;
  private all: T[] = [];
  private from = new THREE.Vector3(Infinity, 0, 0);
  private own: number;
  /** all the numbers are to be sent, not only those that `set` changed */
  private whole = true;

  constructor(
    mat: THREE.Material,
    private o: SwarmOpts<T>,
  ) {
    const own = o.own ?? [];
    this.own = own.length;
    this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array((o.most + own.length) * EACH), EACH).setUsage(THREE.DynamicDrawUsage);
    own.forEach((numbers, i) => this.buffer.array.set(numbers, i * EACH));
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    ['a', 'b', 'c'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.instanceCount = this.own;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.onAfterRender = () => {
      this.whole = false;
    };
  }

  /** Note those on what's in `o`, which stays where it is. */
  take(o: THREE.Object3D) {
    o.traverse((x) => {
      const some = x.userData[this.o.name] as T[] | undefined;
      if (!some) return;
      x.updateWorldMatrix(true, false);
      const by = x.matrixWorld.getMaxScaleOnAxis();
      for (const t of some) this.all.push({ ...this.o.scaled(t, by), at: t.at.clone().applyMatrix4(x.matrixWorld) });
      this.from.x = Infinity;
    });
  }

  /** Before each frame: `from` is where you see them from. */
  update(from: THREE.Vector3) {
    if (this.from.distanceTo(from) < AGAIN_M) return;
    this.from.copy(from);
    const { most, seenM, squares, count } = this.o;
    const near = this.all.map((t) => ({ t, away: t.at.distanceTo(from) })).filter(({ away }) => away < seenM).sort((a, b) => a.away - b.away);
    let n = 0;
    // the furthest first, as they're seen through one another
    const fit = near.filter(({ t }) => (n += count(t)) <= most).reverse();
    let i = this.own;
    for (const { t } of fit) for (const numbers of squares(t)) this.buffer.array.set(numbers, i++ * EACH);
    this.mesh.geometry.instanceCount = i;
    this.mesh.visible = i > 0;
    this.buffer.clearUpdateRanges();
    this.buffer.needsUpdate = true;
    this.whole = true;
  }

  /** Give the `i`th of its own other numbers. */
  set(i: number, numbers: number[]) {
    this.buffer.array.set(numbers, i * EACH);
    if (!this.whole) this.buffer.addUpdateRange(i * EACH, EACH);
    this.buffer.needsUpdate = true;
  }
}

/** Seen through, and leaving alone the alpha of what's behind, which tells the effects something (effects.ts). */
export const SEEN_THROUGH = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;

/** a number between 0 and 1 that's a spot's own */
export const ownOf = ({ x, z }: { x: number; z: number }) => Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
