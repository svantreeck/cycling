import * as THREE from 'three/webgpu';
import { Runs, Slots, Tape } from './batches';
import { Blocks, type Backend as BlocksBackend } from './blocks';
import { Handover, type Backend } from './handover';
import type { Heap, Shape } from './heap';

/** has memory cleaned up right away (vite.config.ts) */
declare const gc: () => void;

interface Fake {
  size: number;
  bytes: Uint8Array;
  gone?: boolean;
}
type Op = () => void;
type Part = { b: Fake; from: number; size: number };
const [VERTEX, INDEX, UNIFORM] = [32, 16, 64];

/** A graphics card that does as it's told once it's handed something, and keeps note of what every picture was drawn with. */
function card() {
  const seen: string[] = [];
  /** the pictures, and what's put in its place, in the order the card does them */
  const order: string[] = [];
  const count = { handed: 0, sent: 0, made: 0 };
  const put = (b: Fake, at: number, data: ArrayBufferView | ArrayBuffer, from = 0, size?: number) => {
    const each = (data as Float32Array).BYTES_PER_ELEMENT ?? 1;
    const all = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
    b.bytes.set(all.subarray(from * each, size === undefined ? undefined : (from + size) * each), at);
  };
  const shown = ({ b, from, size }: Part) => {
    if (b.gone) throw new Error('it was gone');
    return b.bytes.subarray(from, from + size).join();
  };
  /** what makes the calls of a picture. Whatever is called on it is noted, and what's drawn with too */
  const calls = (label: string, ops: Op[]) => {
    const set: Record<string, Part[]> = {};
    const part = (b: Fake, from = 0, size = b.size - from): Part => ({ b, from, size });
    return new Proxy({}, {
      get: (_, call: string) => (...a: any[]) => {
        ops.push(() => {
          // where a piece lies in a big buffer makes no difference
          let said = a;
          if (call === 'setVertexBuffer') { set[a[0]] = [part(a[1], a[2], a[3])]; said = [a[0]]; }
          if (call === 'setIndexBuffer') { set.index = [part(a[0], a[2], a[3])]; said = [a[1]]; }
          if (call === 'setBindGroup' && a[1].entries) { set[`group ${a[0]}`] = a[1].entries.map(({ resource: r }: any) => part(r.buffer, r.offset, r.size)); said = [a[0]]; }
          seen.push([label, call, ...said.map((x) => JSON.stringify(x)), ...(call.startsWith('draw') ? Object.values(set).flat().map(shown) : [])].join(' '));
        });
      },
    });
  };
  const encoder = () => {
    const ops: Op[] = [];
    return {
      beginRenderPass: ({ label }: { label: string }) => { ops.push(() => order.push(label)); return calls(label, ops); },
      copyBufferToBuffer: (a: Fake, from: number, b: Fake, at: number, n: number) => ops.push(() => { order.push('copy'); b.bytes.set(a.bytes.subarray(from, from + n), at); }),
      finish: () => ops,
    };
  };
  const device = {
    createBuffer: ({ size }: { size: number; usage?: number }): Fake => { count.made++; const b: Fake & { destroy(): void } = { size, bytes: new Uint8Array(size), destroy: () => (b.gone = true) }; return b; },
    createCommandEncoder: encoder,
    createBindGroup: (how: { entries: object[] }) => how,
    queue: {
      submit: (all: Op[][]) => { count.handed++; for (const ops of all) for (const op of ops) op(); },
      writeBuffer: (...a: Parameters<typeof put>) => { count.sent++; put(...a); },
    },
  };
  return { device, seen, order, count };
}

/** how a frame is handed over: every picture by itself, all in one, or that and what stays as it is in big buffers */
type Way = 'singly' | 'gathered' | 'in blocks';

/** three.js, as far as it's of interest here */
function three(way: Way) {
  const { device, seen, order, count } = card();
  const pictures = new Map<string, { encoder: any; pass: any }>();
  const backend = {
    device,
    beginRender(name: string) {
      const encoder = this.device.createCommandEncoder() as any;
      pictures.set(name, { encoder, pass: encoder.beginRenderPass({ label: name, colorAttachments: [] }) });
    },
    createUniformBuffer(b: { size: number; made?: Fake }) {
      b.made = this.device.createBuffer({ size: b.size, usage: UNIFORM });
    },
  };
  let recording = false;
  const blocks = way === 'in blocks' ? new Blocks(backend as unknown as BlocksBackend, () => recording) : undefined;
  const handover = new Handover(backend as unknown as Backend, blocks);
  handover.on = way !== 'singly';
  const picture = (name: string, draw: (pass: any) => void) => {
    backend.beginRender(name);
    const { encoder, pass } = pictures.get(name)!;
    draw(pass);
    pass.end();
    device.queue.submit([encoder.finish()]);
  };
  const buffer = (size: number, usage = VERTEX) => device.createBuffer({ size, usage });
  const write = (b: Fake, at: number, data: ArrayBufferView | ArrayBuffer, from?: number, size?: number) => device.queue.writeBuffer(b as never, at, data, from, size);
  const numbers = (size: number, shared: boolean) => { const b = { size, groupNode: { shared } } as { size: number; made?: Fake }; backend.createUniformBuffer(b); return b.made!; };
  /** have something be one of the still scenery's stand-ins */
  const record = <T>(make: () => T) => {
    recording = true;
    const made = make();
    recording = false;
    return made;
  };
  return { handover, blocks, picture, record, buffer, numbers, write, seen, order, count, device };
}

beforeAll(() => void vi.stubGlobal('GPUBufferUsage', { COPY_SRC: 4, COPY_DST: 8, INDEX, VERTEX, UNIFORM, STORAGE: 128 }));

/** the same, each picture by itself and all in one: what came of it, and how often something was handed over in the last frame */
function both(frames: (t: ReturnType<typeof three>) => (() => void)[]) {
  const run = (way: Way) => {
    const t = three(way);
    let handed = 0;
    for (const frame of frames(t)) {
      const { handed: was } = t.count;
      t.handover.begin();
      frame();
      t.handover.end();
      handed = t.count.handed - was;
    }
    return { seen: t.seen, handed };
  };
  const [single, one, blocks] = [run('singly'), run('gathered'), run('in blocks')];
  expect(one.seen).toEqual(single.seen);
  expect(blocks.seen).toEqual(single.seen);
  expect(one.seen.length).toBeGreaterThan(0);
  return { single: single.handed, one: one.handed };
}

const show = (b: Fake) => (pass: any) => {
  pass.setVertexBuffer(0, b);
  pass.draw(3, 1, 0, 0);
};
/** the same for numbers */
const showNumbers = ({ device }: ReturnType<typeof three>, ...all: Fake[]) => {
  const group = device.createBindGroup({ entries: all.map((b) => ({ resource: { buffer: b } })) });
  return (pass: any) => {
    pass.setBindGroup(0, group);
    pass.draw(3, 1, 0, 0);
  };
};

it('hands over a frame once, with every picture drawn with what it would be by itself', () => {
  const handed = both(({ picture, buffer, write }) => {
    const [camera, crowd] = [buffer(16), buffer(8)];
    return [1, 2].map((n) => () => {
      write(camera, 0, new Float32Array([n, 2, 3, 4]));
      picture('shadows', show(camera));
      write(camera, 4, new Float32Array([9, 5 * n, 6]), 1, 1);
      write(crowd, 0, new Uint16Array([1, 2, 3, n]));
      picture('scene', (pass) => { show(camera)(pass); show(crowd)(pass); });
      // changed, but only drawn with in the next frame
      write(crowd, 4, new Uint8Array([7, 7, 7, 7]).buffer);
    });
  });
  expect(handed).toEqual({ single: 2, one: 1 });
});

it('draws a picture that shows in another first, though that was begun before', () => {
  both(({ picture, buffer, write }) => {
    const camera = buffer(4);
    return [() => {
      write(camera, 0, new Uint8Array([1, 0, 0, 0]));
      picture('scene', (pass) => {
        write(camera, 0, new Uint8Array([2, 0, 0, 0]));
        picture('shadows', show(camera));
        write(camera, 0, new Uint8Array([3, 0, 0, 0]));
        show(camera)(pass);
      });
    }];
  });
});

it('keeps the order with what others hand over in between', () => {
  const handed = both(({ picture, buffer, write, device, seen }) => {
    const camera = buffer(4);
    return [() => {
      write(camera, 0, new Uint8Array([1, 0, 0, 0]));
      picture('small', show(camera));
      const own = device.createCommandEncoder();
      own.copyBufferToBuffer(camera, 0, camera, 1, 1);
      device.queue.submit([[...own.finish(), () => seen.push(`read ${camera.bytes.join()}`)]]);
      picture('scene', show(camera));
    }];
  });
  expect(handed).toEqual({ single: 3, one: 3 });
});

it('puts what has changed in its place before all pictures, but for what one before was drawn with as it was', () => {
  const t = three('gathered');
  const [camera, crowd, page] = [t.buffer(4), t.buffer(4), t.buffer(4, UNIFORM)];
  const to = (b: Fake, n: number) => t.write(b, 0, new Uint8Array([n, 0, 0, 0]));
  const whole = showNumbers(t, page);
  for (const n of [1, 2]) {
    t.order.length = 0;
    t.handover.begin();
    to(camera, n);
    t.picture('shadows', show(camera));
    to(crowd, n);
    to(camera, n + 10);
    t.picture('scene', (pass) => { show(camera)(pass); show(crowd)(pass); });
    to(page, n);
    t.picture('page', whole);
    to(page, n + 10);
    t.picture('corner', whole);
    t.handover.end();
    expect(t.order).toEqual(['copy', 'copy', 'copy', 'shadows', 'copy', 'scene', 'page', 'copy', 'corner']);
  }
  expect(t.seen.filter((s) => s.includes('draw')).slice(-5).map((s) => s.split(' ').at(-1))).toEqual(['2,0,0,0', '12,0,0,0', '2,0,0,0', '2,0,0,0', '12,0,0,0']);
});

it('takes more changes than it has room for', () => {
  both(({ picture, buffer, write }) => {
    const [camera, many] = [buffer(4), buffer(1 << 20)];
    return [1, 2].map((n) => () => {
      write(camera, 0, new Uint8Array([n, 0, 0, 0]));
      picture('shadows', show(camera));
      write(camera, 0, new Uint8Array([n, 1, 0, 0]));
      write(many, 0, new Float32Array(1 << 18).fill(n));
      picture('scene', show(camera));
    });
  });
});

it('fills what is only just made right away, and only once', () => {
  const { handover, picture, buffer, write, count } = three('gathered');
  handover.begin();
  const b = buffer(4);
  write(b, 0, new Uint8Array([1, 0, 0, 0]));
  expect([b.bytes[0], count.sent]).toEqual([1, 1]);
  picture('a', show(b));
  // the picture isn't drawn yet, so this has to wait
  write(b, 0, new Uint8Array([2, 0, 0, 0]));
  expect(b.bytes[0]).toBe(1);
  picture('b', show(b));
  handover.end();
  expect(b.bytes[0]).toBe(2);
});

it('makes every call three.js makes', () => {
  both(({ picture, buffer }) => [() => {
    const b = buffer(4);
    picture('scene', (pass) => {
      pass.setViewport(1, 2, 3, 4, 0, 1);
      pass.setScissorRect(5, 6, 7, 8);
      pass.setPipeline('one');
      pass.setBindGroup(0, 'camera');
      pass.setBindGroup(2, 'own');
      pass.setIndexBuffer(b, 'uint16');
      pass.setVertexBuffer(0, b);
      pass.setStencilReference(3);
      pass.setBlendConstant({ r: 1, g: 2, b: 3, a: 4 });
      pass.drawIndexed(6, 2, 3, 0, 1);
      pass.setPipeline('two');
      pass.draw(3, 1, 0, 0);
    });
    // the next one is written over it
    picture('page', (pass) => pass.draw(3, 1, 0, 0));
  }]);
});

it('hands over what there was of a frame that broke off, and pictures drawn outside of one right away', () => {
  const { handover, picture, buffer, write, seen, count } = three('gathered');
  const b = buffer(4);
  picture('while loading', show(b));
  expect([seen.length > 0, count.handed]).toEqual([true, 1]);
  handover.begin();
  write(b, 0, new Uint8Array([1, 0, 0, 0]));
  picture('one', show(b));
  expect(count.handed).toBe(1);
  // … and something goes wrong
  handover.begin();
  expect([count.handed, b.bytes[0]]).toEqual([2, 1]);
  handover.end();
  expect(count.handed).toBe(2);
});

it('holds on to nothing that only an earlier picture was drawn with', async () => {
  const { picture } = three('gathered');
  const camera = { entries: [] };
  let sign: object | undefined = { entries: [] };
  const there = new WeakRef(sign);
  picture('town', (pass) => { pass.setBindGroup(0, camera); pass.setBindGroup(1, sign); });
  sign = undefined;
  picture('fields', (pass) => pass.setBindGroup(0, camera));
  // what has just been looked at stays until the end of that
  await new Promise((then) => setTimeout(then));
  gc();
  expect(there.deref()).toBeUndefined();
});

it('draws the still scenery in its place among all else, and nothing of it that was there before', () => {
  const { handover, picture, buffer, write, seen, order } = three('gathered');
  const tape = new Tape((g) => ((g as unknown) === 'lists' ? {} : undefined) as never);
  tape.setPipeline('lit' as never);
  tape.setBindGroup(0, 'lists' as never);
  tape.drawIndexed();
  const shape = { corners: { n: 0 }, triangles: { n: 0, buffer: buffer(4, INDEX) }, wide: false } as unknown as Shape;
  const slot = new Slots().of({ id: 0, kind: 0, mesh: new THREE.Mesh(), tapes: [] }, shape);
  const runs = new Runs();
  const heap = { group: () => 'its lists' } as unknown as Heap;
  const camera = buffer(4);
  const all = [3, 6].map((count) => ({ slot, count, times: 1, first: 0, base: 0, from: 0 }));
  handover.begin();
  for (const some of [all, all.slice(1)]) {
    write(camera, 0, new Uint8Array(4));
    picture('scene', (pass) => {
      pass.draw(1, 1, 0, 0);
      runs.parts[1].splice(0, Infinity, ...some);
      runs.lay();
      pass.still(runs, [tape], heap, [camera]);
      pass.draw(2, 1, 0, 0);
    });
  }
  handover.end();
  const drawn = seen.filter((s) => s.includes('draw')).map((s) => s.split(' ').slice(1, 3).join(' '));
  expect(drawn).toEqual(['draw 1', 'drawIndexed 3', 'drawIndexed 6', 'draw 2', 'draw 1', 'drawIndexed 6', 'draw 2']);
  // what it's told isn't changed under its hands
  expect(order).toEqual(['copy', 'scene', 'copy', 'scene']);
});

/** a stand-in's numbers: those all things share, and its own */
const standIn = (t: ReturnType<typeof three>, n: number, size = 16) =>
  t.record(() => {
    const [camera, own] = [t.numbers(16, true), t.numbers(size, false)];
    t.write(own, 0, new Float32Array(size / 4).fill(n));
    t.write(camera, 0, new Float32Array([5, 6, 7, 8]));
    return { camera, own, show: showNumbers(t, camera, own) };
  });

it('draws with numbers in the big buffer just the same', () => {
  both((t) => {
    const all: ReturnType<typeof standIn>[] = [];
    return [1, 2, 3].map((n) => () => {
      // two more come in the middle of a picture, and another changes
      t.picture('scene', (pass) => {
        all.push(standIn(t, 2 * n), standIn(t, 2 * n + 1, 3008));
        t.write(all[0].own, 4, new Float32Array([n, n]));
        for (const x of all) x.show(pass);
      });
      t.picture('mirror', (pass) => all.slice(1).forEach((x) => x.show(pass)));
    });
  });
});

it('makes a big buffer of many small ones, but for what all things share', () => {
  const [apart, together] = (['gathered', 'in blocks'] as const).map((way) => {
    const t = three(way);
    t.handover.begin();
    for (let n = 0; n < 50; n++) standIn(t, n);
    t.handover.end();
    return t.count.made;
  });
  expect([apart, together]).toEqual([50 * 2, 50 + 1]);
});

it('uses a piece again that nobody needs any more, but only once the frame is handed over', () => {
  const t = three('in blocks');
  const piece = (n: number) => {
    const b = t.record(() => t.numbers(4, false)) as Fake & { destroy(): void; from: number };
    t.write(b, 0, new Uint8Array([n, 0, 0, 0]));
    return b;
  };
  t.handover.begin();
  const a = piece(1);
  t.picture('one', showNumbers(t, a));
  a.destroy();
  // written right away, while the picture is still to be drawn
  const b = piece(2);
  expect(b.from).not.toBe(a.from);
  t.handover.end();
  expect(t.seen).toContain('one draw 3 1 0 0 1,0,0,0');
  t.handover.begin();
  expect(piece(3).from).toBe(a.from);
  t.handover.end();
});
