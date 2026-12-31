/**
 * three.js keeps the numbers that say how something looks in a buffer of its own on the graphics card: more than a thousand of
 * them, on a ride. For every frame Safari goes through all that it's drawn with, and the system does again. For the still
 * scenery they stay as they are, so here those lie together in a few big buffers.
 */
import type { Told } from './heap';
import { corners, LISTS, places } from './pulled';

/** the big buffers are this big (bytes) */
const NUMBERS = 1 << 20;
/** what's given to shaders has to start at a multiple of this (bytes) */
const STEP = 256;

/** A piece of a big buffer. three.js takes it for a buffer. */
export class Piece {
  constructor(
    private pool: Pool,
    readonly block: Block,
    readonly from: number,
    readonly size: number,
  ) {}

  destroy() {
    this.pool.leave(this);
  }
}

interface Block {
  readonly buffer: GPUBuffer;
  used: number;
}

const stepsOf = (size: number) => Math.ceil(size / STEP);

/** Big buffers for one use, and what's free in them. */
export class Pool {
  readonly blocks: Block[] = [];
  /** pieces nobody needs any more, by how many steps long they are */
  private free = new Map<number, Piece[]>();
  private left: Piece[] = [];

  constructor(
    private make: (how: GPUBufferDescriptor) => GPUBuffer,
    private label: string,
    private size: number,
    private usage: number,
  ) {}

  /** Room for so many bytes, or nothing if that's better off by itself. */
  piece(size: number) {
    const steps = stepsOf(size);
    const need = steps * STEP;
    if (need > this.size / 2) return;
    const had = this.free.get(steps)?.pop();
    if (had) return new Piece(this, had.block, had.from, size);
    let block = this.blocks.at(-1);
    if (!block || block.used + need > this.size) this.blocks.push((block = { buffer: this.make({ label: this.label, size: this.size, usage: this.usage }), used: 0 }));
    const p = new Piece(this, block, block.used, size);
    block.used += need;
    return p;
  }

  leave(p: Piece) {
    this.left.push(p);
  }

  /** What was left may be used for something else from now on: nothing that's still to be drawn needs it. */
  tidy() {
    for (const p of this.left) {
      const steps = stepsOf(p.size);
      const same = this.free.get(steps);
      if (same) same.push(p);
      else this.free.set(steps, [p]);
    }
    this.left.length = 0;
  }

  dispose() {
    for (const { buffer } of this.blocks) buffer.destroy();
  }
}

/** the part of three.js's renderer that talks to the graphics card */
export interface Backend {
  device: GPUDevice;
  get(o: object): { buffer?: unknown };
  createUniformBuffer(b: { groupNode?: { shared: boolean } }): void;
}

export class Blocks {
  private pool: Pool;
  /** is a buffer being made that many things share? Those change with every picture */
  private shared = false;
  /** what three.js has made for the lists of the still scenery (heap.ts) */
  private lists = new WeakMap<GPUBindGroup, Told>();
  /** have the card do as it did before */
  private leave: () => void;

  /** `recording` says whether what's being drawn just now is one of the still scenery's stand-ins (batches.ts). */
  constructor(backend: Backend, private recording: () => boolean) {
    const { device } = backend;
    const { createBindGroup } = device;
    this.leave = () => Object.assign(device, { createBindGroup });
    this.pool = new Pool(device.createBuffer.bind(device), 'things', NUMBERS, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const { createUniformBuffer } = backend;
    backend.createUniformBuffer = (b) => {
      this.shared = b.groupNode?.shared !== false;
      createUniformBuffer.call(backend, b);
      this.shared = false;
    };
    device.createBindGroup = (how) => {
      const all = how.entries as GPUBindGroupEntry[];
      const buffers = all.map((e) => (e.resource as { buffer?: unknown }).buffer);
      all.forEach((e, i) => {
        const b = buffers[i];
        if (b instanceof Piece) e.resource = { buffer: b.block.buffer, offset: b.from, size: b.size };
      });
      const group = createBindGroup.call(device, how);
      if (how.label === `bindGroup_${LISTS}`) {
        const known = new Map([[backend.get(corners).buffer, 'corners'], [backend.get(places).buffer, 'places']] as const);
        this.lists.set(group, { layout: how.layout as GPUBindGroupLayout, order: buffers.map((b) => known.get(b)!) });
      }
      return group;
    };
  }

  /** What's known of a bind group, if it's one for the lists. */
  told = (g: GPUBindGroup) => this.lists.get(g);

  /** A piece to use in place of a new buffer, if that's for something that stays as it is. */
  piece({ size, usage }: GPUBufferDescriptor) {
    if (!this.shared && usage & GPUBufferUsage.UNIFORM && this.recording()) return this.pool.piece(size);
  }

  /** A frame has been handed over. */
  tidy() {
    this.pool.tidy();
  }

  dispose() {
    this.leave();
    this.pool.dispose();
  }
}
