import * as THREE from 'three/webgpu';
import { Runs, Slots, Tape } from './batches';
import { Handover, type Backend } from './handover';
import type { Heap, Shape } from './heap';
import { FRAMES } from './views';

/** has memory cleaned up right away (vite.config.ts) */
declare const gc: () => void;

const LAYOUT = 'its layout';

/** A view, as Safari has it: it notes every frame it's used in, and keeps that for as long as it's there. */
interface Noting {
  shows: string;
  frames: Set<number>;
}
interface Made {
  layout: string;
  entries: { binding: number; resource: Noting | { buffer: object } | { sampler: string } }[];
}

/** A graphics card with such views, and what three.js has it draw: `said` is what the last frame was drawn with. */
function ride() {
  let frame = 0;
  const views: WeakRef<Noting>[] = [];
  /** how many groups were made in which frame */
  const made: number[] = [];
  const said: string[] = [];
  const uses = (x: Made['entries'][number]['resource']) => {
    if ('buffer' in x) return 'numbers';
    if ('sampler' in x) return x.sampler;
    x.frames.add(frame);
    return x.shows;
  };
  const device = {
    createTexture: ({ label }: { label: string }) => ({
      createView: (how: object = {}) => {
        const view = { shows: [label, ...Object.values(how)].join(' '), frames: new Set<number>() };
        views.push(new WeakRef(view));
        return view;
      },
    }),
    createBindGroup: (how: Made) => {
      if (how.layout !== LAYOUT) throw new Error('it would not fit');
      made[frame] = (made[frame] ?? 0) + 1;
      return { entries: how.entries.map((e) => ({ ...e })) };
    },
    createBuffer: () => ({}),
    createCommandEncoder: () => ({
      beginRenderPass: ({ colorAttachments: all, depthStencilAttachment: far }: GPURenderPassDescriptor) => {
        said.push(`into ${[...[...all].flatMap((c) => [c!.view, c!.resolveTarget]), far?.view].filter((v) => v).map((v) => uses(v as never)).join(', ')}`);
        return new Proxy({}, { get: (_, call) => (i: number, g: Made) => void (call === 'setBindGroup' && said.push(`${i}: ${g.entries.map((e) => `${e.binding} ${uses(e.resource)}`).join(', ')}`)) });
      },
      finish() {},
    }),
    queue: { submit() {}, writeBuffer() {} },
  };
  const before = { ...device };
  const handover = new Handover({ device, beginRender: () => {} } as unknown as Backend);
  const { createTexture, createBindGroup } = device as unknown as GPUDevice;
  return {
    device,
    before,
    handover,
    said,
    made,
    picture: (label: string) => createTexture({ label } as never),
    group: (...all: unknown[]) => createBindGroup({ layout: LAYOUT as never, entries: all.map((resource, binding) => ({ binding, resource: resource as GPUBindingResource })) }),
    /** draw so many frames */
    frames(n: number, draw: (frame: number) => void) {
      for (let i = 0; i < n; i++, frame++) {
        said.length = 0;
        handover.begin();
        draw(frame);
        handover.end();
      }
    },
    /** what there is of a picture's views, and how many frames each was used in */
    of: (label: string) => views.map((v) => v.deref()).filter((v) => v?.shows.startsWith(label)).map((v) => v!.frames.size),
  };
}

/** a scene with a mirror in it, drawn into `screen`: where three.js keeps what it draws with, and what goes into what */
function scene({ picture, group, handover }: ReturnType<typeof ride>) {
  const [wood, shadows, mirror, screen, smooth, far] = ['wood', 'shadows', 'mirror', 'screen', 'smooth', 'far'].map(picture);
  // it uses these over and over
  const how = { dimension: '2d' as const, baseMipLevel: 1 };
  const [grain, shade] = [wood.createView(how), shadows.createView()];
  how.baseMipLevel = 5;
  const into = {
    mirror: { colorAttachments: [{ view: mirror.createView() }] },
    screen: { colorAttachments: [{ view: screen.createView(), resolveTarget: smooth.createView() }], depthStencilAttachment: { view: far.createView() } },
  } as unknown as Record<string, GPURenderPassDescriptor>;
  const [camera, house, tree, lake] = [group({ buffer: {} }), group(grain, { sampler: 'smoothly' }, shade, { buffer: {} }), group(shade), group(mirror.createView())];
  return (...more: GPUBindGroup[]) => {
    for (const [d, all] of [[into.mirror, [camera, house]], [into.screen, [camera, house, tree, lake, ...more]]] as const) {
      const p = handover.picture(d);
      all.forEach((g) => p.setBindGroup(1, g));
      p.draw(3, 1, 0, 0);
      handover.add(p);
    }
  };
}

it('uses no view of a picture for long, though every frame is drawn with the same things', () => {
  const t = ride();
  const draw = scene(t);
  let first: string[] | undefined;
  t.frames(5 * FRAMES, () => {
    draw();
    first ??= [...t.said];
    if (t.said.join() !== first.join()) throw new Error(`${t.said} instead of ${first}`);
  });
  expect(first).toEqual(['into mirror', '1: 0 numbers', '1: 0 wood 2d 1, 1 smoothly, 2 shadows, 3 numbers', 'into screen, smooth, far', '1: 0 numbers', '1: 0 wood 2d 1, 1 smoothly, 2 shadows, 3 numbers', '1: 0 shadows', '1: 0 mirror']);
  for (const label of ['wood', 'shadows', 'mirror', 'screen', 'smooth', 'far']) expect(Math.max(...t.of(label)), label).toBeLessThan(2 * FRAMES + 10);
});

it('does so too when shaders are given no pictures at all', () => {
  const t = ride();
  const into = { colorAttachments: [{ view: t.picture('sky').createView() }] } as unknown as GPURenderPassDescriptor;
  t.frames(3 * FRAMES, () => t.handover.add(t.handover.picture(into)));
  expect(t.of('sky')).toEqual([FRAMES, FRAMES, FRAMES]);
});

it('makes no more than one group anew for a frame, and none that has no picture in it', () => {
  const t = ride();
  const draw = scene(t);
  const signs = Array.from({ length: 50 }, (_, i) => t.group(t.picture(`sign ${i}`).createView()));
  const numbers = Array.from({ length: 50 }, () => t.group({ buffer: {} }));
  const { length } = t.made;
  t.made[0] = 0;
  t.frames(3 * FRAMES, () => draw(...signs, ...numbers));
  expect(length).toBe(1);
  expect(Math.max(...t.made.filter((n) => n))).toBe(1);
  // the 50 signs and 3 of the scene, every now and then
  expect(t.made.filter((n) => n).length).toBe(2 * 53);
});

it('does the same for the still scenery', () => {
  const t = ride();
  const draw = scene(t);
  const grass = t.group(t.picture('grass').createView());
  const tape = new Tape((g) => ((g as unknown) === 'lists' ? {} : undefined) as never);
  tape.setPipeline('lit' as never);
  tape.setBindGroup(0, 'lists' as never);
  tape.setBindGroup(1, grass);
  tape.drawIndexed();
  const shape = { corners: { n: 0 }, triangles: { n: 0, buffer: {} }, wide: false } as unknown as Shape;
  const runs = new Runs();
  runs.parts[1].push({ slot: new Slots().of({ id: 0, kind: 0, mesh: new THREE.Mesh(), tapes: [] }, shape), count: 3, times: 1, first: 0, base: 0, from: 0 });
  runs.lay();
  const heap = { group: () => ({ entries: [] }) } as unknown as Heap;
  const into = { colorAttachments: [] };
  t.frames(4 * FRAMES, () => {
    draw();
    const p = t.handover.picture(into);
    p.still(runs, [tape], heap, []);
    t.handover.add(p);
  });
  expect(t.said.at(-1)).toBe('1: 0 grass');
  expect(Math.max(...t.of('grass'))).toBeLessThan(2 * FRAMES + 10);
});

it('keeps nothing that three.js has let go of, nor old views for what is not drawn any more', async () => {
  const collect = async () => {
    // what has just been looked at stays until the end of that
    await new Promise((then) => setTimeout(then));
    gc();
  };
  const t = ride();
  const draw = scene(t);
  // one is thrown away after a while, the other only isn't in sight any more
  let gone: GPUBindGroup | undefined = t.group(t.picture('gone').createView());
  const [shared, lamp] = [t.picture('behind').createView(), t.picture('lamp').createView()];
  const behind = [shared, lamp].map((v) => t.group(v, shared));
  t.frames(FRAMES + 100, () => draw(gone!, ...behind));
  expect([t.of('gone').length, t.of('behind').length]).toEqual([2, 2]);
  gone = undefined;
  t.frames(1, () => draw());
  await collect();
  expect(t.of('gone')).toEqual([]);
  t.frames(FRAMES, () => draw());
  await collect();
  // but for the one that three.js has itself, and the one for the next group that wants it
  expect(t.of('behind').length).toBe(2);
  expect(t.of('lamp').length).toBe(2);
  // it's all there again when it comes into sight
  t.frames(1, () => draw(...behind));
  expect(t.said.slice(-2)).toEqual(['1: 0 behind, 1 behind', '1: 0 lamp, 1 behind']);
});

it('leaves pictures alone that come from elsewhere, and the card as it was', () => {
  const t = ride();
  // the page has another one for every frame
  const page = { shows: 'page', frames: new Set<number>() };
  const into = { colorAttachments: [{ view: page }] } as unknown as GPURenderPassDescriptor;
  t.frames(2 * FRAMES, () => {
    page.frames.clear();
    t.handover.add(t.handover.picture(into));
  });
  expect([t.said, page.frames.size]).toEqual([['into page'], 1]);
  t.handover.dispose();
  expect({ ...t.device }).toEqual(t.before);
});
