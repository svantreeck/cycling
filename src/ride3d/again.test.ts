import * as THREE from 'three/webgpu';
import { agains, drawPass, passMaterial } from './passes';
import { openCard } from './card';
import { pretend } from './pretend';
import { gather, makeRenderer, start } from './renderer';
import { screenUV, texture, uniform, vec4 } from './tsl';

/** What the graphics card is told, with everything on it numbered in the order it was made. */
async function noted(canvas: HTMLCanvasElement) {
  const { device } = await openCard();
  const said: string[] = [];
  const counts: Record<string, number> = {};
  const name = <T extends object>(what: string, more: T) => {
    counts[what] = (counts[what] ?? 0) + 1;
    return { name: `${what} ${counts[what]}`, ...more };
  };
  const of = (x: unknown): string => {
    if (x && typeof x === 'object' && 'name' in x) return x.name as string;
    return x && typeof x === 'object' ? `{${Object.entries(x).map(([k, v]) => `${k}: ${of(v)}`).join(', ')}}` : String(x);
  };
  const { createTexture } = device;
  const own = {
    createTexture: (how: GPUTextureDescriptor) => {
      const t = createTexture.call(device, how);
      const it = name('texture', {});
      return Object.assign(t, it, { createView: () => ({ name: `a look at ${it.name}` }), destroy: () => said.push(`${it.name} goes`) });
    },
    createSampler: () => name('sampler', {}),
    createBuffer: () => name('buffer', { destroy() {}, getMappedRange: () => new ArrayBuffer(4096), unmap() {} }),
    createBindGroup: ({ entries }: GPUBindGroupDescriptor) => ({ name: `[${[...entries].map((e) => of(e.resource)).join(', ')}]` }),
    createRenderPipeline: () => name('way', {}),
    createCommandEncoder: () => ({
      copyBufferToBuffer: (_: object, _at: number, to: object, at: number, n: number) => said.push(`${n} bytes to ${of(to)} from ${at}`),
      beginRenderPass: ({ colorAttachments }: GPURenderPassDescriptor) => {
        said.push(`into ${of([...colorAttachments][0])}`);
        return new Proxy({}, { get: (_, call) => (...a: unknown[]) => said.push(`${String(call)} ${a.map(of).join(' ')}`) });
      },
      finish: () => ({}),
    }),
  };
  Object.assign(device, own);
  const writes: string[] = [];
  device.queue.submit = () => void said.push('go');
  const written = (to: GPUBuffer, _: number, data: ArrayBufferView | ArrayBuffer, from = 0, n?: number) => {
    const [whole, each] = ArrayBuffer.isView(data) ? [new Uint8Array(data.buffer, data.byteOffset, data.byteLength), (data as Float32Array).BYTES_PER_ELEMENT] : [new Uint8Array(data), 1];
    writes.push(`${of(to)} is told ${new Float32Array(whole.slice(from * each, n && (from + n) * each).buffer).join(' ')}`);
  };
  device.queue.writeBuffer = written as GPUQueue['writeBuffer'];
  const renderer = makeRenderer({ canvas });
  await start(renderer);
  return { renderer, handover: gather(renderer), said, writes };
}

/** One picture worked out from two others by turns, and another from that; and all that may come to change about them. */
async function frames(canvas: HTMLCanvasElement, again: boolean) {
  const { renderer, handover, said, writes } = await noted(canvas);
  if (!again) agains.delete(renderer);
  const picture = (n: number) => new THREE.RenderTarget(n, n, { depthBuffer: false });
  const [a, b, half, last] = [8, 8, 4, 8].map(picture);
  const plain = [a, b].map((to, i) => ({ to, mat: Object.assign(passMaterial(), { fragmentNode: vec4(i, 0, 0, 1) }) }));
  const much = uniform(0.5);
  const from = texture(a.texture);
  const [small, big] = [Object.assign(passMaterial(), { fragmentNode: from.sample(screenUV).mul(much) }), Object.assign(passMaterial(), { fragmentNode: texture(half.texture).sample(screenUV) })];
  const drawn: number[] = [];
  const frame = () => {
    const { calls } = renderer.info;
    handover.begin();
    for (const { mat, to } of plain) drawPass(renderer, mat, to);
    drawPass(renderer, small, half);
    drawPass(renderer, big, last);
    handover.end();
    drawn.push(renderer.info.calls - calls);
  };
  const look: string[][] = [];
  const next = (change: () => void) => {
    change();
    said.length = writes.length = 0;
    frame();
    look.push([...said, ...writes]);
  };
  next(() => {});
  next(() => {});
  next(() => (much.value = 0.25));
  next(() => (from.value = b.texture));
  next(() => (from.value = a.texture));
  next(() => half.setSize(2, 2));
  next(() => {});
  next(() => {
    big.fragmentNode = texture(half.texture).sample(screenUV).mul(2);
    big.needsUpdate = true;
  });
  next(() => small.dispose());
  next(() => {});
  return { look, drawn };
}

it('draws what is worked out from other pictures just as three.js would, whatever changes about it', async () => {
  const [plain, again] = [await pretend((c) => frames(c, false)), await pretend((c) => frames(c, true))];
  expect(again.look).toEqual(plain.look);
  // four pictures each time, and what they're drawn with
  expect(plain.look[1].filter((s) => s.startsWith('into'))).toHaveLength(4);
  expect(plain.look[1].filter((s) => s.startsWith('draw'))).toHaveLength(4);
  expect(plain.look[2].join()).toContain('0.25');
  expect(plain.look[3]).not.toEqual(plain.look[1]);
});

it('asks three.js only when something about one has changed', () =>
  pretend(async (canvas) => {
    const { look } = await frames(canvas, true);
    expect(look).toHaveLength(10);
    const { renderer, handover } = await noted(canvas);
    const [mat, to] = [Object.assign(passMaterial(), { fragmentNode: vec4(1) }), new THREE.RenderTarget(4, 4)];
    const render = vi.spyOn(renderer, 'render');
    const asked = () => {
      render.mockClear();
      handover.begin();
      drawPass(renderer, mat, to);
      handover.end();
      return render.mock.calls.length;
    };
    expect([asked(), asked(), asked()]).toEqual([1, 0, 0]);
    to.setSize(8, 8);
    expect([asked(), asked()]).toEqual([1, 0]);
    mat.needsUpdate = true;
    expect([asked(), asked()]).toEqual([1, 0]);
    mat.dispose();
    expect([asked(), asked()]).toEqual([1, 0]);
  }));
