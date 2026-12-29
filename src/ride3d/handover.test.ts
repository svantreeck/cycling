import { Blocks, type Backend as BlocksBackend } from './blocks';
import { Handover, type Backend } from './handover';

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
  /** what makes the calls of a picture, or of something recorded. Whatever is called on it is noted, and what's drawn with too */
  const calls = (label: string, ops: Op[]) => {
    const set: Record<string, Part[]> = {};
    const part = (b: Fake, from = 0, size = b.size - from): Part => ({ b, from, size });
    return new Proxy({}, {
      get: (_, call: string) => (...a: any[]) => {
        if (call === 'finish') return ops;
        if (call === 'executeBundles') return void ops.push(() => a[0].forEach((b: string | Op[]) => (typeof b === 'string' ? seen.push(`${label} ${b}`) : b.forEach((op) => op()))));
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
      beginRenderPass: ({ label }: { label: string }) => calls(label, ops),
      copyBufferToBuffer: (a: Fake, from: number, b: Fake, at: number, n: number) => ops.push(() => b.bytes.set(a.bytes.subarray(from, from + n), at)),
      finish: () => ops,
    };
  };
  const device = {
    createBuffer: ({ size }: { size: number; usage?: number }): Fake => { count.made++; const b: Fake & { destroy(): void } = { size, bytes: new Uint8Array(size), destroy: () => (b.gone = true) }; return b; },
    createCommandEncoder: encoder,
    createBindGroup: (how: { entries: object[] }) => how,
    createRenderBundleEncoder: ({ label }: { label: string }): any => {
      const all: any = calls(label, []);
      return Object.fromEntries(['setVertexBuffer', 'setIndexBuffer', 'setBindGroup', 'draw', 'finish'].map((call) => [call, all[call]]));
    },
    queue: {
      submit: (all: Op[][]) => { count.handed++; for (const ops of all) for (const op of ops) op(); },
      writeBuffer: (...a: Parameters<typeof put>) => { count.sent++; put(...a); },
    },
  };
  return { device, seen, count };
}

/** how a frame is handed over: every picture by itself, all in one, or that and what's recorded in big buffers */
type Way = 'singly' | 'gathered' | 'in blocks';

/** three.js, as far as it's of interest here */
function three(way: Way) {
  const { device, seen, count } = card();
  const pictures = new Map<string, { encoder: any; pass: any }>();
  const backend = {
    device,
    beginRender(name: string) {
      const encoder = this.device.createCommandEncoder() as any;
      pictures.set(name, { encoder, pass: encoder.beginRenderPass({ label: name }) });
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
  const record = (name: string, draw: (on: any) => void) => {
    recording = true;
    const on = device.createRenderBundleEncoder({ label: name });
    draw(on);
    recording = false;
    return on.finish();
  };
  return { handover, blocks, picture, record, buffer, numbers, write, seen, count, device };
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
      pass.executeBundles(['trees', 'town']);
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

/** something recorded: a shape of so many bytes with its triangles, and where it stands */
const thing = ({ record, buffer, write, numbers, device }: ReturnType<typeof three>, n: number, size = 12) =>
  record(`thing ${n}`, (on) => {
    const [corners, triangles, place, camera] = [buffer(size), buffer(8, INDEX), numbers(16, false), numbers(16, true)];
    write(corners, 0, new Uint8Array(size).fill(n));
    // three.js sends what's over by itself
    write(triangles, 0, new Uint8Array([1, 2, 3, n]));
    write(triangles, 4, new Uint8Array([n, 0, 0, 0]));
    write(place, 0, new Float32Array([n, n, n, 1]));
    write(camera, 0, new Float32Array([5, 6, 7, 8]));
    on.setBindGroup(0, device.createBindGroup({ entries: [camera, place].map((b) => ({ resource: { buffer: b } })) }));
    on.setVertexBuffer(0, corners);
    on.setIndexBuffer(triangles, 'uint16');
    on.draw(3, 1, 0, 0);
  });

it('draws what lies in the big buffers just the same', () => {
  both((t) => {
    const things: unknown[] = [];
    return [1, 2, 3].map((n) => () => {
      // two more are recorded in the middle of a picture
      t.picture('scene', (pass) => {
        things.push(thing(t, 2 * n), thing(t, 2 * n + 1, 3000));
        pass.executeBundles([...things]);
      });
      t.picture('mirror', (pass) => pass.executeBundles(things.slice(1)));
    });
  });
});

it('makes a few big buffers of many small ones, but for what all things share', () => {
  const [apart, together] = (['gathered', 'in blocks'] as const).map((way) => {
    const t = three(way);
    t.handover.begin();
    for (let n = 0; n < 50; n++) thing(t, n);
    t.handover.end();
    return t.count.made;
  });
  // … and one for what changes
  expect([apart, together]).toEqual([50 * 4 + 1, 50 + 3 + 1]);
});

it('draws a picture of its own with a piece, as when a shape is recorded here and drawn by itself there', () => {
  both((t) => {
    let [corners, triangles] = [] as Fake[];
    t.record('both', () => { [corners, triangles] = [t.buffer(4), t.buffer(4, INDEX)]; });
    return [1, 2].map((n) => () => {
      t.write(corners, 0, new Uint8Array([n, 1, 1, 1]));
      t.write(triangles, 0, new Uint8Array([2, n, 2, 2]));
      t.picture('scene', (pass) => { pass.setIndexBuffer(triangles, 'uint16'); show(corners)(pass); });
    });
  });
});

it('uses a piece again that nobody needs any more, but only once the frame is handed over', () => {
  const t = three('in blocks');
  const piece = (n: number) => {
    let b!: Fake;
    t.record('it', () => { b = t.buffer(4); });
    t.write(b, 0, new Uint8Array([n, 0, 0, 0]));
    return b as Fake & { destroy(): void; from: number };
  };
  t.handover.begin();
  const a = piece(1);
  t.picture('one', show(a));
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
