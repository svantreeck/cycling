/**
 * Each thing there is to say about the corners of a shape has a buffer of its own on the graphics card, and so has where a
 * thing stands: more than ten thousand of them, on a ride. For every frame Safari goes through all that it's drawn with, and
 * the system does again. What's recorded (scenery.ts) stays as it is, so here that lies together in a few big buffers.
 */

/** the big buffers are this big for shapes, and for where things are and how they look (bytes) */
const SHAPES = 1 << 22;
const NUMBERS = 1 << 20;
/** what's given to shaders has to start at a multiple of this, and there's no harm in it for shapes (bytes) */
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
}

/** the part of three.js's renderer that talks to the graphics card */
export interface Backend {
  device: GPUDevice;
  createUniformBuffer(b: { groupNode?: { shared: boolean } }): void;
}

type Encoder = Pick<GPURenderBundleEncoder, 'setVertexBuffer' | 'setIndexBuffer'>;
/** Draw with a shape's buffers, which may be pieces. */
export function setVertices(on: Encoder, i: number, b: GPUBuffer | Piece) {
  if (b instanceof Piece) on.setVertexBuffer(i, b.block.buffer, b.from, b.size);
  else on.setVertexBuffer(i, b);
}
export function setIndex(on: Encoder, b: GPUBuffer | Piece, format: GPUIndexFormat) {
  if (b instanceof Piece) on.setIndexBuffer(b.block.buffer, format, b.from, b.size);
  else on.setIndexBuffer(b, format);
}

export class Blocks {
  private pools: { use: number; pool: Pool }[];
  /** is a buffer being made that many things share? Those change with every picture */
  private shared = false;

  /** `recording` says whether what's being drawn just now is recorded. */
  constructor(backend: Backend, private recording: () => boolean) {
    const { device } = backend;
    const make = device.createBuffer.bind(device);
    const { VERTEX, INDEX, UNIFORM, COPY_DST } = GPUBufferUsage;
    this.pools = [
      { use: VERTEX, pool: new Pool(make, 'shapes', SHAPES, VERTEX | COPY_DST) },
      { use: INDEX, pool: new Pool(make, 'triangles', SHAPES, INDEX | COPY_DST) },
      { use: UNIFORM, pool: new Pool(make, 'things', NUMBERS, UNIFORM | COPY_DST) },
    ];
    const { createUniformBuffer } = backend;
    backend.createUniformBuffer = (b) => {
      this.shared = b.groupNode?.shared !== false;
      createUniformBuffer.call(backend, b);
      this.shared = false;
    };
    const bind = device.createBindGroup.bind(device);
    device.createBindGroup = (how) => {
      for (const e of how.entries as GPUBindGroupEntry[]) {
        const b = (e.resource as { buffer?: unknown }).buffer;
        if (b instanceof Piece) e.resource = { buffer: b.block.buffer, offset: b.from, size: b.size };
      }
      return bind(how);
    };
    const record = device.createRenderBundleEncoder.bind(device);
    device.createRenderBundleEncoder = (how) => {
      const e = record(how);
      const real: Encoder = { setVertexBuffer: e.setVertexBuffer.bind(e), setIndexBuffer: e.setIndexBuffer.bind(e) };
      e.setVertexBuffer = (i: number, b: GPUBuffer | Piece | null | undefined) => setVertices(real, i, b as GPUBuffer);
      e.setIndexBuffer = (b: GPUBuffer | Piece, format: GPUIndexFormat) => setIndex(real, b, format);
      return e;
    };
  }

  /** A piece to use in place of a new buffer, if that's for something that stays as it is. */
  piece({ size, usage }: GPUBufferDescriptor) {
    if (this.shared || usage & GPUBufferUsage.STORAGE || !this.recording()) return;
    return this.pools.find(({ use }) => usage & use)?.pool.piece(size);
  }

  /** A frame has been handed over. */
  tidy() {
    for (const { pool } of this.pools) pool.tidy();
  }
}
