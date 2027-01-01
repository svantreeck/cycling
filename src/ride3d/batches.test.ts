import * as THREE from 'three/webgpu';
import { Batches, play, Runs, Slots, Tape, type Batch, type Draw } from './batches';
import { Heap, type Shape, type Told } from './heap';
import { listCard } from './written';

const batch = (id: number, kind = id) => ({ id, kind, mesh: new THREE.Mesh(), tapes: [] }) satisfies Batch;
const lists = [0, 1].map((n) => ({ n, buffer: `list ${n}` }) as unknown as Shape['corners']);
const slots = new Slots();
/** something to draw: `count` tells them apart */
const draw = (b: Batch, count: number, { corners = 0, triangles = 0, wide = false } = {}): Draw => ({ slot: slots.of(b, { corners: lists[corners], triangles: lists[triangles], wide } as Shape), count, times: 1, first: 2, base: 3, from: 4 });

/** which there are, by what they're drawn as */
function laid({ slots, ends, numbers }: Runs) {
  return slots.map(({ batch }, s) => [batch.id, Array.from({ length: (ends[s] - (ends[s - 1] ?? 0)) / 5 }, (_, i) => numbers[(ends[s - 1] ?? 0) + i * 5])]);
}

describe('what a picture shows', () => {
  const [a, b, c] = [batch(0, 1), batch(1, 0), batch(2, 1)];

  it('is sorted by what it is drawn with, but for what has to come first or last', () => {
    const runs = new Runs();
    runs.parts[0].push(draw(c, 1));
    runs.parts[1].push(draw(a, 2), draw(b, 3), draw(a, 4, { corners: 1 }), draw(c, 5), draw(a, 6), draw(b, 7));
    runs.parts[2].push(draw(a, 8));
    runs.lay();
    // those of one kind of shader are together, and those in the same lists
    expect(laid(runs)).toEqual([[2, [1]], [1, [3, 7]], [0, [2, 6]], [0, [4]], [2, [5]], [0, [8]]]);
    expect(runs.batches.map((x) => x.id)).toEqual([2, 1, 0, 2, 0]);
    expect([...runs.numbers.subarray(0, 5)]).toEqual([1, 1, 2, 3, 4]);
  });

  it('is put together again only when something in it has changed', () => {
    const runs = new Runs();
    const all = [draw(a, 1), draw(b, 2)];
    const lay = (...draws: Draw[]) => {
      runs.parts[1].splice(0, Infinity, ...draws);
      runs.numbers.fill(0);
      runs.lay();
      return runs.numbers.some((n) => n);
    };
    expect([lay(...all), lay(...all), lay(all[0]), lay(all[1]), lay(all[1]), lay(), lay(...all)]).toEqual([true, false, true, true, false, false, true]);
    expect(laid(runs)).toEqual([[1, [2]], [0, [1]]]);
    // the same, but in another part
    runs.parts[2].push(runs.parts[1].pop()!);
    runs.lay();
    expect(laid(runs)).toEqual([[0, [1]], [1, [2]]]);
  });

  it('has room for as much as there is', () => {
    const runs = new Runs();
    const n = 5000;
    runs.parts[1].push(...Array.from({ length: n }, (_, i) => draw(i % 2 ? a : b, i + 1)));
    runs.lay();
    expect(laid(runs).flatMap(([, all]) => all as number[]).sort((x, y) => x - y)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  });
});

describe('drawing it', () => {
  const both: Told = { layout: {} as GPUBindGroupLayout, order: ['corners', 'places'] };
  const told = (g: unknown) => (g === 'lists' ? both : undefined);
  /** what three.js does for something, with these pipelines, and what's its own */
  function taped(own: string, ...pipelines: string[]) {
    const t = new Tape(told as never);
    for (const p of pipelines) {
      t.setPipeline(p as never);
      if (p === pipelines[0]) for (const [i, g] of ['camera', own, 'lists'].entries()) t.setBindGroup(i, g as never);
      t.setIndexBuffer();
      t.drawIndexed();
    }
    return t;
  }
  const calls = (runs: Runs, tapes: (Tape | undefined)[]) => {
    const { card } = listCard();
    const heap = new Heap({ ...card, device: { ...card.device, createBindGroup: ({ entries }: GPUBindGroupDescriptor) => `lists of ${(entries as unknown as { resource: { buffer: string } }[])[0].resource.buffer}` as never } });
    heap.stand(new Float32Array(16));
    const out: string[] = [];
    const on = new Proxy({}, { get: (_, call: string) => (...x: unknown[]) => void out.push([call.replace('set', '').replace('drawIndexed', 'draw'), ...x].join(' ')) });
    play(on as GPURenderPassEncoder, runs, tapes, heap, { group: (g) => g });
    return out;
  };

  it('sets only what is different from one thing to the next', () => {
    const [a, b] = [batch(0), batch(1)];
    const runs = new Runs();
    runs.parts[1].push(draw(a, 3), draw(a, 6), draw(b, 9), draw(b, 12, { corners: 1, triangles: 1, wide: true }));
    runs.lay();
    expect(calls(runs, [taped('red', 'plain'), taped('blue', 'plain')])).toEqual([
      'Pipeline plain', 'BindGroup 0 camera', 'BindGroup 1 red', 'BindGroup 2 lists of list 0', 'IndexBuffer list 0 uint16', 'draw 3 1 2 3 4', 'draw 6 1 2 3 4',
      'BindGroup 1 blue', 'draw 9 1 2 3 4',
      'BindGroup 2 lists of list 1', 'IndexBuffer list 1 uint32', 'draw 12 1 2 3 4',
    ]);
  });

  it('draws twice what shows its back first and then its front, and leaves out what is not ready yet', () => {
    const [a, b, c] = [batch(0), batch(1), batch(2)];
    const runs = new Runs();
    runs.parts[1].push(draw(a, 3), draw(b, 6), draw(c, 9));
    runs.lay();
    const later = taped('x', 'y');
    later.settings.length = 0;
    const said = calls(runs, [taped('glass', 'back', 'front'), later, undefined]);
    expect(said.filter((s) => /Pipeline|draw/.test(s))).toEqual(['Pipeline back', 'draw 3 1 2 3 4', 'Pipeline front', 'draw 3 1 2 3 4']);
  });

  it('would notice if a shader still wanted its corners handed over', () => {
    expect(() => new Tape(told as never).setVertexBuffer()).toThrow();
  });
});

describe('what is drawn alike', () => {
  const box = (says: string[] = []) => {
    const g = new THREE.BoxGeometry();
    g.deleteAttribute('uv');
    for (const name of says) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(24), 1));
    return g;
  };
  const thing = (mat: THREE.Material, { casts = true, receives = true, says = [] as string[] } = {}) => Object.assign(new THREE.Mesh(box(says), mat), { castShadow: casts, receiveShadow: receives });
  const lambert = (how: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial(how);

  it('is all of one material whose corners have as much to say, unless some are turned inside out', () => {
    const all = new Batches();
    const [mat, other] = [lambert(), lambert({ color: 'red' })];
    const [one, inside] = [thing(mat), thing(mat)];
    inside.scale.x = -1;
    inside.updateMatrixWorld();
    const is = all.seen(one);
    expect(all.seen(thing(mat))).toBe(is);
    const others = [thing(other), thing(mat, { receives: false }), thing(mat, { says: ['wet'] }), inside].map((o) => all.seen(o));
    expect(new Set([is, ...others]).size).toBe(5);
    // a color makes no other shader
    expect(others.map((b) => b.kind === is.kind)).toEqual([true, false, false, false]);
    // three.js has to be told by the stand-in
    expect(all.seen(inside).mesh.matrixWorld.determinant()).toBeLessThan(0);
  });

  it('casts its shadow like all others do, unless it is bent or cut out', () => {
    const all = new Batches();
    const cut = lambert({ alphaTest: 0.5 });
    const [plain, red, thin, leaf] = [lambert(), lambert({ color: 'red' }), lambert({ shadowSide: THREE.DoubleSide }), cut].map((mat) => all.casting(thing(mat)));
    expect(red).toBe(plain);
    expect(thin).not.toBe(plain);
    expect(leaf.mesh.material).toBe(cut);
    // the sun sees the backs of what you see the fronts of, as three.js has it
    expect((plain.mesh.material as THREE.Material).shadowSide).toBe(THREE.BackSide);
  });

  it('is shown to three.js anew once a picture on it was let go of, and is then forgotten by a picture that outlives it', () => {
    const all = new Batches();
    const map = new THREE.Texture();
    const batch = all.seen(thing(lambert({ map })));
    const tape = Object.assign(new Tape(() => undefined), { version: 3 });
    batch.tapes.push(tape);
    map.dispose();
    expect(tape.version).toBe(-1);
    all.dispose();
    expect((map as unknown as { _listeners: { dispose: unknown[] } })._listeners.dispose).toEqual([]);
  });

  it('is only as far off as it is, where nothing else matters: so all of them are drawn alike there', () => {
    const all = new Batches();
    const [a, b, thin] = [lambert(), lambert({ color: 'red' }), lambert({ side: THREE.DoubleSide })].map((mat) => all.far(thing(mat)));
    expect(b).toBe(a);
    expect(thin).not.toBe(a);
    expect(a.mesh.material).toMatchObject({ colorWrite: false, polygonOffset: true });
  });
});
