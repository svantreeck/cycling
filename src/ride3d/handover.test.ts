import { Handover, type Backend } from './handover';

interface Fake {
  size: number;
  bytes: Uint8Array;
  gone?: boolean;
}
type Op = () => void;

/** A graphics card that does as it's told once it's handed something, and keeps note of what every picture was drawn with. */
function card() {
  const seen: string[] = [];
  const count = { handed: 0, sent: 0 };
  const put = (b: Fake, at: number, data: ArrayBufferView | ArrayBuffer, from = 0, size?: number) => {
    const each = (data as Float32Array).BYTES_PER_ELEMENT ?? 1;
    const all = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
    b.bytes.set(all.subarray(from * each, size === undefined ? undefined : (from + size) * each), at);
  };
  const encoder = () => {
    const ops: Op[] = [];
    return {
      beginRenderPass: ({ label }: { label: string }) => {
        const set: Record<string, unknown> = {};
        // whatever is called on it is noted, and what's drawn with too
        return new Proxy({}, {
          get: (_, call: string) => (...a: unknown[]) => {
            ops.push(() => {
              if (call === 'setVertexBuffer') set[a[0] as number] = a[1];
              const with_ = call.startsWith('draw') ? Object.values(set).map((b) => { if ((b as Fake).gone) throw new Error('it was gone'); return (b as Fake).bytes.join(); }) : [];
              seen.push([label, call, ...a.map((x) => ((x as Fake)?.bytes ? 'buffer' : JSON.stringify(x))), ...with_].join(' '));
            });
          },
        });
      },
      copyBufferToBuffer: (a: Fake, from: number, b: Fake, at: number, n: number) => ops.push(() => b.bytes.set(a.bytes.subarray(from, from + n), at)),
      finish: () => ops,
    };
  };
  const device = {
    createBuffer: ({ size }: { size: number }): Fake => { const b: Fake & { destroy(): void } = { size, bytes: new Uint8Array(size), destroy: () => (b.gone = true) }; return b; },
    createCommandEncoder: encoder,
    queue: {
      submit: (all: Op[][]) => { count.handed++; for (const ops of all) for (const op of ops) op(); },
      writeBuffer: (...a: Parameters<typeof put>) => { count.sent++; put(...a); },
    },
  };
  return { device, seen, count };
}

/** three.js, as far as it's of interest here */
function three(on: boolean) {
  const { device, seen, count } = card();
  const pictures = new Map<string, { encoder: any; pass: any }>();
  const backend = {
    device,
    beginRender(name: string) {
      const encoder = this.device.createCommandEncoder() as any;
      pictures.set(name, { encoder, pass: encoder.beginRenderPass({ label: name }) });
    },
  };
  const handover = new Handover(backend as unknown as Backend);
  handover.on = on;
  const picture = (name: string, draw: (pass: any) => void) => {
    backend.beginRender(name);
    const { encoder, pass } = pictures.get(name)!;
    draw(pass);
    pass.end();
    device.queue.submit([encoder.finish()]);
  };
  const buffer = (size: number) => device.createBuffer({ size });
  const write = (b: Fake, at: number, data: ArrayBufferView | ArrayBuffer, from?: number, size?: number) => device.queue.writeBuffer(b as never, at, data, from, size);
  return { handover, picture, buffer, write, seen, count, device };
}

beforeAll(() => void vi.stubGlobal('GPUBufferUsage', { COPY_SRC: 4, COPY_DST: 8 }));

/** the same, each picture by itself and all in one: what came of it, and how often something was handed over in the last frame */
function both(frames: (t: ReturnType<typeof three>) => (() => void)[]) {
  const run = (on: boolean) => {
    const t = three(on);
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
  const [single, one] = [run(false), run(true)];
  expect(one.seen).toEqual(single.seen);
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
  const { handover, picture, buffer, write, count } = three(true);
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
  const { handover, picture, buffer, write, seen, count } = three(true);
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
