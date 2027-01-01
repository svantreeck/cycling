/**
 * A frame is some twenty-five pictures: shadows, what the water shows, the scene, and a dozen worked out from it. three.js
 * hands each of them to the graphics card by itself, and in between whatever has changed since the last one. In Safari
 * half of what its own graphics process had to do was handing over. This gathers a whole frame and hands it over once, in the
 * same order.
 */

import { play, type Runs, type Tape } from './batches';
import { Piece, type Blocks } from './blocks';
import type { Card, Heap } from './heap';
import { Views } from './views';

/** what three.js asks of a picture while it draws it */
const enum Call {
  Pipeline,
  Group,
  Vertices,
  Index,
  Draw,
  DrawIndexed,
  Several,
  Still,
  Viewport,
  Scissor,
  Stencil,
  Blend,
}

/**
 * Something of which only several parts are drawn, one right after another (forest.ts). There are five numbers for each part: how
 * many corners, how many times, from which corner on, what to add to their numbers, and where the first of them stands.
 */
export interface Several {
  n: number;
  numbers: Uint32Array;
}
export const PART = 5;

/**
 * One picture, as the calls that draw it, kept until it's done: up to then what it's drawn with may still change, and
 * others may be drawn that show in it, and all of that has to come first.
 */
export class Picture {
  private into!: GPURenderPassDescriptor;
  /** the calls, and what they're made with. Used again for picture after picture, so there's nothing to clear away */
  private calls: Call[] = [];
  private things: unknown[] = [];
  private numbers: number[] = [];
  private c = 0;
  private t = 0;
  private n = 0;
  /** how many things the picture before was drawn with */
  private had = 0;

  // three.js takes it for what makes the calls, for the picture itself, and for the finished calls

  beginRenderPass(into: GPURenderPassDescriptor) {
    this.into = into;
    this.c = this.t = this.n = 0;
    return this;
  }
  end() {}
  finish() {
    return this;
  }

  setPipeline(p: GPURenderPipeline) {
    this.calls[this.c++] = Call.Pipeline;
    this.things[this.t++] = p;
  }
  setBindGroup(i: number, g: GPUBindGroup) {
    this.calls[this.c++] = Call.Group;
    this.numbers[this.n++] = i;
    this.things[this.t++] = g;
  }
  setVertexBuffer(i: number, b: GPUBuffer) {
    this.calls[this.c++] = Call.Vertices;
    this.numbers[this.n++] = i;
    this.things[this.t++] = b;
  }
  setIndexBuffer(b: GPUBuffer, format: GPUIndexFormat) {
    this.calls[this.c++] = Call.Index;
    this.things[this.t++] = b;
    this.things[this.t++] = format;
  }
  draw(count: number, times: number, first: number, from: number) {
    this.calls[this.c++] = Call.Draw;
    this.four(count, times, first, from);
  }
  drawIndexed(count: number, times: number, first: number, base: number, from: number) {
    this.calls[this.c++] = Call.DrawIndexed;
    this.four(count, times, first, base);
    this.numbers[this.n++] = from;
  }
  /** how many calls there are */
  get length() {
    return this.c;
  }
  /** What was drawn last is there in parts: draw those instead of all of it. */
  instead(several: Several) {
    this.n -= PART;
    this.calls[this.c - 1] = Call.Several;
    this.things[this.t++] = several;
  }
  /** The still scenery that's in it: see `play`. `told` are the numbers all of it is told. */
  still(runs: Runs, tapes: readonly (Tape | undefined)[], heap: Heap, told: readonly GPUBuffer[]) {
    this.calls[this.c++] = Call.Still;
    this.things[this.t++] = runs;
    this.things[this.t++] = tapes;
    this.things[this.t++] = heap;
    this.things[this.t++] = told;
  }
  setViewport(x: number, y: number, w: number, h: number, near: number, far: number) {
    this.calls[this.c++] = Call.Viewport;
    this.four(x, y, w, h);
    this.numbers[this.n++] = near;
    this.numbers[this.n++] = far;
  }
  setScissorRect(x: number, y: number, w: number, h: number) {
    this.calls[this.c++] = Call.Scissor;
    this.four(x, y, w, h);
  }
  setStencilReference(n: number) {
    this.calls[this.c++] = Call.Stencil;
    this.numbers[this.n++] = n;
  }
  setBlendConstant({ r, g, b, a }: GPUColorDict) {
    this.calls[this.c++] = Call.Blend;
    this.four(r, g, b, a);
  }
  private four(a: number, b: number, c: number, d: number) {
    const { numbers, n } = this;
    numbers[n] = a;
    numbers[n + 1] = b;
    numbers[n + 2] = c;
    numbers[n + 3] = d;
    this.n += 4;
  }

  /** Draw it, now that all it needs is there, and note what it's drawn with that may change again. */
  draws(to: GPUCommandEncoder, uses: Uses, views: Views) {
    const { calls, things, numbers: n, c } = this;
    const on = to.beginRenderPass(views.into(this.into));
    let [t, i] = [0, 0];
    for (let k = 0; k < c; k++) {
      switch (calls[k]) {
        case Call.Pipeline:
          on.setPipeline(things[t++] as GPURenderPipeline);
          break;
        case Call.Group:
          uses.group(things[t] as GPUBindGroup);
          on.setBindGroup(n[i++], views.group(things[t++] as GPUBindGroup));
          break;
        case Call.Vertices:
          uses.buffer(things[t] as GPUBuffer);
          on.setVertexBuffer(n[i++], things[t++] as GPUBuffer);
          break;
        case Call.Index:
          uses.buffer(things[t] as GPUBuffer);
          on.setIndexBuffer(things[t++] as GPUBuffer, things[t++] as GPUIndexFormat);
          break;
        case Call.Draw:
          on.draw(n[i], n[i + 1], n[i + 2], n[i + 3]);
          i += 4;
          break;
        case Call.DrawIndexed:
          on.drawIndexed(n[i], n[i + 1], n[i + 2], n[i + 3], n[i + 4]);
          i += 5;
          break;
        case Call.Several: {
          const { n: parts, numbers: part } = things[t++] as Several;
          for (let p = 0; p < parts * PART; p += PART) on.drawIndexed(part[p], part[p + 1], part[p + 2], part[p + 3], part[p + 4]);
          break;
        }
        case Call.Still:
          play(on, things[t++] as Runs, things[t++] as Tape[], things[t++] as Heap, views);
          for (const b of things[t++] as GPUBuffer[]) uses.buffer(b);
          break;
        case Call.Viewport:
          on.setViewport(n[i], n[i + 1], n[i + 2], n[i + 3], n[i + 4], n[i + 5]);
          i += 6;
          break;
        case Call.Scissor:
          on.setScissorRect(n[i], n[i + 1], n[i + 2], n[i + 3]);
          i += 4;
          break;
        case Call.Stencil:
          on.setStencilReference(n[i++]);
          break;
        case Call.Blend:
          on.setBlendConstant({ r: n[i], g: n[i + 1], b: n[i + 2], a: n[i + 3] });
          i += 4;
          break;
      }
    }
    on.end();
    // what only the picture before had may be gone by now, but it takes up its room for as long as it's mentioned here
    things.fill(undefined, t, this.had);
    this.had = t;
  }
}

type Data = Parameters<GPUQueue['writeBuffer']>[2];

/** What the pictures gathered so far are drawn with. */
class Uses {
  private all = new Set<GPUBuffer>();
  private of = new WeakMap<GPUBindGroup, GPUBuffer[]>();
  /** there was a group nothing is known of: it might be anything */
  private any = false;

  /** A group is made of these. What's a piece of a big buffer is always taken to be in use. */
  made(g: GPUBindGroup, { entries }: GPUBindGroupDescriptor) {
    this.of.set(g, [...entries].flatMap(({ resource }) => ('buffer' in resource && resource.buffer) || []));
  }
  buffer(b: GPUBuffer) {
    this.all.add(b);
  }
  group(g: GPUBindGroup) {
    const own = this.of.get(g);
    if (own) for (const b of own) this.all.add(b);
    else this.any = true;
  }
  has(b: GPUBuffer) {
    return this.any || this.all.has(b);
  }
  clear() {
    this.all.clear();
    this.any = false;
  }
}

/** Some of what has changed: for each, where it lies among all the bytes, and which buffer it's for, where in there, and how many bytes. */
class Changes {
  private n = 0;
  private to: GPUBuffer[] = [];
  private spans: number[] = [];

  get any() {
    return this.n > 0;
  }
  add(from: number, to: GPUBuffer, at: number, bytes: number) {
    const { n, spans } = this;
    this.to[n] = to;
    spans[n * 3] = from;
    spans[n * 3 + 1] = at;
    spans[n * 3 + 2] = bytes;
    this.n++;
  }
  /** Have the card put each in its place. */
  copy(from: GPUBuffer, by: GPUCommandEncoder) {
    const { n, to, spans } = this;
    for (let i = 0; i < n; i++) by.copyBufferToBuffer(from, spans[i * 3], to[i], spans[i * 3 + 1], spans[i * 3 + 2]);
    this.n = 0;
  }
}

/** the part of three.js's renderer that talks to the graphics card */
export interface Backend {
  device: GPUDevice;
  beginRender(context: object): void;
}

/** there's room for this many bytes of changes in one go; it grows if that isn't enough */
const ROOM = 1 << 18;

export class Handover {
  /** gather whole frames? Otherwise each picture goes by itself, as three.js has it */
  on = true;
  /** is a frame being gathered? */
  private open = false;
  private commands?: GPUCommandEncoder;
  private spare: Picture[] = [];
  private device: GPUDevice;
  private real: { encoder: GPUDevice['createCommandEncoder']; buffer: GPUDevice['createBuffer']; submit: GPUQueue['submit']; write: GPUQueue['writeBuffer'] };

  /** all that has changed, one after another */
  private bytes = new Uint8Array(ROOM);
  private floats = new Float32Array(this.bytes.buffer);
  private used = 0;
  /** the same on the graphics card, which puts each in its place */
  private there?: GPUBuffer;
  /**
   * Most of it isn't needed by any picture that was gathered before it changed, so it's put in place before all of them, in
   * one go. The rest has to wait for its turn, between two pictures: the card has to stop what it's doing for that.
   */
  private first = new Changes();
  private next = new Changes();
  private uses = new Uses();
  private views: Views;
  /** nothing that's been gathered is drawn with these, as they're only just made */
  private fresh = new Set<GPUBuffer | Piece>();
  /** have the card do as it did before */
  private leave: () => void;

  /** `blocks`: big buffers for what stays as it is, instead of one for each thing */
  constructor(backend: Backend, private blocks?: Blocks) {
    const { device } = backend;
    this.device = device;
    this.views = new Views(device);
    const { queue, createCommandEncoder, createBuffer, createBindGroup } = device;
    const { submit, writeBuffer } = queue;
    this.leave = () => {
      Object.assign(device, { createCommandEncoder, createBuffer, createBindGroup });
      Object.assign(queue, { submit, writeBuffer });
    };
    const { beginRender } = backend;
    const real = (this.real = { encoder: createCommandEncoder.bind(device), buffer: createBuffer.bind(device), submit: submit.bind(queue), write: writeBuffer.bind(queue) });
    // three.js asks for one of these at the start of each picture. What else asks for one gets a real one
    let starts = false;
    backend.beginRender = function (context) {
      starts = true;
      try {
        beginRender.call(this, context);
      } finally {
        starts = false;
      }
    };
    device.createCommandEncoder = (how) => {
      if (!starts) return real.encoder(how);
      starts = false;
      return (this.spare.pop() ?? new Picture()) as unknown as GPUCommandEncoder;
    };
    device.createBindGroup = (how) => {
      const g = createBindGroup.call(device, how);
      this.uses.made(g, how);
      return g;
    };
    device.createBuffer = (how) => {
      const b = blocks?.piece(how) ?? real.buffer(how);
      if (this.open) this.fresh.add(b);
      return b as GPUBuffer;
    };
    queue.submit = (all) => {
      const [one] = all as unknown[];
      if (one instanceof Picture) return this.add(one);
      this.send();
      real.submit(all);
    };
    queue.writeBuffer = (to: GPUBuffer | Piece, at: number, data: Data, from = 0, size?: number) => {
      const straight = !this.open || this.fresh.delete(to);
      const piece = to instanceof Piece;
      const b = piece ? to.block.buffer : to;
      if (piece) at += to.from;
      if (straight) real.write(b, at, data, from, size);
      else this.change(piece || this.uses.has(b) ? this.next : this.first, b, at, data, from, size);
    };
  }

  /** From here on, gather what's drawn. */
  begin() {
    // the last frame may have broken off
    if (this.open) this.end();
    this.open = this.on;
  }

  /** Hand over the frame. */
  end() {
    this.send();
    this.open = false;
    this.fresh.clear();
    this.blocks?.tidy();
  }

  /** For what's put where nothing that waits to be drawn looks (heap.ts): that needn't wait for its turn. */
  get card(): Card {
    const { write, buffer: createBuffer } = this.real;
    return { device: { createBuffer, createBindGroup: (how) => this.device.createBindGroup(how) }, write: (to, at, data, from, size) => write(to, at, data as Uint8Array<ArrayBuffer>, from, size) };
  }

  /** One more picture to draw into `into`, which is then handed to `add`. */
  picture(into: GPURenderPassDescriptor) {
    return (this.spare.pop() ?? new Picture()).beginRenderPass(into);
  }

  add(p: Picture) {
    const to = this.settled();
    p.draws(to, this.uses, this.views);
    this.spare.push(p);
    if (!this.open) this.send();
  }

  private change(when: Changes, b: GPUBuffer, at: number, data: Data, from: number, size?: number) {
    const view = ArrayBuffer.isView(data) ? (data as Float32Array) : undefined;
    const each = view?.BYTES_PER_ELEMENT ?? 1;
    const bytes = size === undefined ? data.byteLength - from * each : size * each;
    if (!bytes) return;
    if (this.used + bytes > this.bytes.length) this.grow(bytes);
    const { used } = this;
    if (view instanceof Float32Array && bytes < 1024) for (let i = 0, to = used / 4, n = bytes / 4; i < n; i++) this.floats[to + i] = view[from + i];
    else this.bytes.set(new Uint8Array(view ? view.buffer : (data as ArrayBuffer), (view?.byteOffset ?? 0) + from * each, bytes), used);
    when.add(used, b, at, bytes);
    this.used += bytes;
  }

  /** Make room for so many bytes more. */
  private grow(bytes: number) {
    this.send();
    if (bytes <= this.bytes.length) return;
    this.bytes = new Uint8Array(2 ** Math.ceil(Math.log2(bytes)));
    this.floats = new Float32Array(this.bytes.buffer);
  }

  /** The commands gathered so far, with everything put in its place that has waited for its turn. */
  private settled() {
    const commands = (this.commands ??= this.real.encoder());
    if (this.next.any) this.next.copy(this.room(), commands);
    return commands;
  }
  /** as much on the graphics card as there is here */
  private room() {
    const { length } = this.bytes;
    if (this.there?.size === length) return this.there;
    this.there?.destroy();
    return (this.there = this.real.buffer({ label: 'changes', size: length, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST }));
  }

  /** Nothing more is to be drawn: from here on the card is for whoever comes next. */
  dispose() {
    this.leave();
    this.views.leave();
    this.there?.destroy();
    this.blocks?.dispose();
  }

  /** Hand over what's been gathered so far. */
  private send() {
    const { real, used, first, next } = this;
    if (!this.commands && !first.any && !next.any) return;
    const all = [this.settled()];
    if (first.any) {
      const before = real.encoder();
      first.copy(this.room(), before);
      all.unshift(before);
    }
    if (used) real.write(this.there!, 0, this.bytes as Uint8Array<ArrayBuffer>, 0, used);
    real.submit(all.map((c) => c.finish()));
    this.commands = undefined;
    this.used = 0;
    this.uses.clear();
    this.views.next();
  }
}
