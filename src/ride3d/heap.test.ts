import * as THREE from 'three/webgpu';
import { Forms, Heap, type Shape, type Told } from './heap';
import { layoutOf, ROWS } from './pulled';
import { forgetful } from './slim';
import { listCard, packedShape } from './written';

/** a shape of `n` corners, all different: their places, which way they face as four small numbers, and maybe where they are on a picture */
function shape(n: number, { uv = false, indexed = true, wide = false } = {}) {
  const g = new THREE.BufferGeometry();
  const count = (size: number, by = 1) => Array.from({ length: n * size }, (_, i) => i * by + n);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count(3, 0.5)), 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count(2, 0.25)), 2));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(count(4)), 4, true));
  if (indexed) g.setIndex(new THREE.BufferAttribute(new (wide ? Uint32Array : Uint16Array)(Array.from({ length: 3 * n }, (_, i) => (i * 7) % n)), 1));
  return g;
}

/** What the graphics card would find of a shape: for each corner of its triangles, all there is to say about it. */
function found({ corners, base, triangles, first, wide }: Shape, { layout, count }: { layout: ReturnType<typeof layoutOf>; count: number }) {
  const bytes = (l: Shape['corners']) => (l.buffer as unknown as { bytes: Uint8Array }).bytes;
  const list = wide ? new Uint32Array(bytes(triangles).buffer) : new Uint16Array(bytes(triangles).buffer);
  return Array.from({ length: count }, (_, i) => {
    const at = (base + list[first + i]) * layout.words;
    return layout.said.map(({ how, size, at: k }) => [...(how === 'numbers' ? new Float32Array(bytes(corners).buffer, (at + k) * 4, size) : new Int8Array(bytes(corners).buffer, (at + k) * 4, 4))]);
  });
}
const wanted = (g: THREE.BufferGeometry, count: number) =>
  Array.from({ length: count }, (_, i) => {
    const c = g.index ? g.index.array[i] : i;
    return layoutOf(g).said.map(({ name }) => { const { array, itemSize } = g.getAttribute(name); return [...array.subarray(c * itemSize, (c + 1) * itemSize)]; });
  });

it('puts shapes of all kinds one after another, each as it was', () => {
  const { card } = listCard();
  const heap = new Heap(card);
  // an odd number of triangles is an odd number of small numbers, and those with more to say about a corner take more room
  const all = [shape(5), shape(7, { uv: true }), shape(3, { indexed: false }), shape(9, { wide: true }), shape(5, { uv: true }), shape(4)];
  const forms = new Forms();
  const places = all.map((g) => heap.shape(forms.of(g)));
  all.forEach((g, i) => {
    const count = g.index?.count ?? g.getAttribute('position').count;
    expect(found(places[i], { layout: layoutOf(g), count })).toEqual(wanted(g, count));
  });
  expect(new Set(places.map((p) => p.corners)).size).toBe(1);
  expect(heap.shape(forms.of(all[1]))).toBe(places[1]);
});

it('has triangles that shapes share only once, also once they have been forgotten', () => {
  const { card } = listCard();
  const heap = new Heap(card);
  const [a, b] = [shape(6), shape(6)];
  b.setIndex(a.index);
  b.getAttribute('position').array.fill(3);
  forgetful(a);
  const want = wanted(b, 18);
  const forms = new Forms();
  const [first, second] = [forms.of(a), forms.of(b)];
  const one = heap.shape(first);
  expect(a.getAttribute('position').array.length).toBe(0);
  expect([first.own, first.faces.numbers]).toEqual([undefined, undefined]);
  const other = heap.shape(second);
  expect([other.triangles, other.first]).toEqual([one.triangles, one.first]);
  expect(found(other, { layout: layoutOf(b), count: 18 })).toEqual(want);
});

it('says so when it is handed a shape whose numbers are gone', () => {
  const { card } = listCard();
  const g = shape(4);
  forgetful(g);
  new Heap(card).shape(new Forms().of(g));
  expect(() => new Heap(card).shape(new Forms().of(g))).toThrow('gone');
});

it('begins another list once one is full, and has one of their own for what is larger than that', () => {
  const { card, made } = listCard();
  const heap = new Heap(card);
  const of = (n: number) => heap.shape(new Forms().of(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n), 3))));
  const [a, b, c] = [of(900_000), of(900_000), of(2_000_000)];
  expect([a, b, c].map((s) => s.corners.n)).toEqual([0, 1, 2]);
  expect(heap.bytes).toBe(made.reduce((n, m) => n + m.size, 0));
  heap.dispose();
  expect([made.every((m) => m.gone), heap.bytes]).toEqual([true, 0]);
});

describe('a shape that is let go of', () => {
  /** three that only fit in there one at a time */
  const three = () => {
    const { card, made } = listCard();
    const heap = new Heap(card, { corners: 640, triangles: 160 });
    const all = [20, 21, 22].map((n) => shape(n, { uv: true }));
    const forms = all.map((g) => new Forms().of(packedShape(g)));
    const is = (i: number) => {
      const { layout, faces: { n: count } } = forms[i];
      expect(found(forms[i].at!, { layout, count })).toEqual(wanted(all[i], count));
    };
    return { heap, made, all, forms, is };
  };

  it('makes room for another, and is put there again just as it was', () => {
    const { heap, made, forms: [a, b, c], is } = three();
    const { bytes } = (heap.shape(a), is(0), heap);
    const { given } = heap;
    let asked = 0;
    const clear = () => (asked++, heap.leave(a) + heap.leave(b) > 0);
    heap.shape(b, clear);
    is(1);
    expect([a.at, asked, heap.bytes, made.length]).toEqual([undefined, 1, bytes, 2]);
    expect(heap.given).toBeGreaterThan(given);
    heap.shape(a, clear);
    is(0);
    expect(b.at).toBeUndefined();
    // there's nothing it can do without
    heap.shape(c, () => false);
    is(0);
    is(2);
    expect(made.length).toBe(4);
  });

  it('leaves its triangles to those that share them', () => {
    const { card } = listCard();
    const heap = new Heap(card);
    const [a, b] = [packedShape(shape(6)), packedShape(shape(6))];
    b.setIndex(a.index);
    const forms = new Forms();
    const [one, other] = [forms.of(a), forms.of(b)];
    heap.shape(one);
    const { triangles, first } = heap.shape(other);
    expect(heap.leave(one)).toBe(6 * 16);
    expect(other.faces.at).toMatchObject({ triangles, first });
    expect(heap.leave(other)).toBe(6 * 16 + 18 * 2);
    expect([other.faces.at, heap.leave(other)]).toEqual([undefined, 0]);
    expect([triangles.left, heap.shape(one).first, triangles.left]).toEqual([triangles.size, 0, triangles.size - 18 * 2]);
  });

  it('stays if there is nothing to put it there from again', () => {
    const { card } = listCard();
    const heap = new Heap(card);
    const form = new Forms().of(shape(5));
    const at = heap.shape(form);
    expect([heap.leave(form), form.at]).toEqual([0, at]);
  });
});

it('hands a shader the lists in the order it wants them, and makes that anew once everything stands elsewhere', () => {
  const { card } = listCard();
  const heap = new Heap(card);
  heap.stand(new Float32Array(ROWS * 4));
  const { corners } = heap.shape(new Forms().of(shape(3)));
  const [one, other] = [{}, {}].map((layout, i): Told => ({ layout: layout as GPUBindGroupLayout, order: i ? ['places', 'corners'] : ['corners', 'places'] }));
  const said = (g: GPUBindGroup) => (g as unknown as { entries: { resource: { buffer: { label: string } } }[] }).entries.map((e) => e.resource.buffer.label);
  expect([one, other].map((t) => said(heap.group(t, corners)))).toEqual([['corners', 'places'], ['places', 'corners']]);
  const had = heap.group(one, corners);
  expect(heap.group(one, corners)).toBe(had);
  heap.stand(new Float32Array(2 * ROWS * 4));
  expect(heap.group(one, corners)).not.toBe(had);
});
