import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { weave } from './heap';
import { rng } from './kit';
import { In, Out, readCorners, readList, readTriangles, writeCorners, writeList, writeTriangles } from './packed';
import { layoutOf } from './pulled';

const written = (write: (out: Out) => void) => {
  const out = new Out();
  write(out);
  return out.bytes;
};

describe('a list of numbers', () => {
  const again = (all: number[], wide?: number) => {
    const bytes = written((out) => writeList(out, all, wide));
    return { all: readList(new In(bytes), new Array<number>(all.length).fill(0)), bytes: bytes.length };
  };
  const rand = rng(1);

  it.each<[string, number[]]>([
    ['none', []],
    ['whole ones', [0, 1, -1, 254, 255, 256, 65534, 65535, 65536, -70000, 2 ** 27]],
    ['some in fine steps', [0.5, 1 / 512, -3.25, 100_000.125]],
    ['any others', [Math.PI, -1e-9, 1 / 3, 1e12]],
    ['those of 4 bytes', [0.1, -7.7].map(Math.fround)],
    ['those there is no end to', [Infinity, -Infinity, 1]],
  ])('comes back just as it was: %s', (_, all) => {
    expect(again(all).all).toEqual(all);
  });

  it('takes a byte for each where they are near to each other', () => {
    const line = Array.from({ length: 1000 }, (_, i) => 5000 + i / 4 + Math.round(rand() * 8) / 16);
    expect(again(line).all).toEqual(line);
    expect(again(line).bytes).toBeLessThan(2100);
  });

  it('goes by what is beside and above in a sheet', () => {
    const wide = 40;
    const hill = Array.from({ length: wide * 30 }, (_, i) => Math.round(Math.sin((i % wide) / 13) * Math.sin(Math.floor(i / wide) / 9) * 100 * 64) / 64 + 0);
    expect(again(hill, wide).all).toEqual(hill);
    expect(again(hill, wide).bytes).toBeLessThan(again(hill).bytes * 0.6);
  });
});

it('keeps which corners the triangles have', () => {
  const of = Uint16Array.from([0, 1, 2, 2, 1, 3, 9, 8, 7, 0, 65_000, 3]);
  expect(readTriangles(new In(written((out) => writeTriangles(out, of))), new Uint16Array(of.length))).toEqual(of);
});

describe('the corners of a shape', () => {
  /** all there is to say of each corner of its triangles, one after another; a 0 that's below 0 is as good as any other */
  const said = (words: Uint32Array, each: number, of: ArrayLike<number>) => Array.from(of, (i) => Array.from(words.subarray(i * each, (i + 1) * each), (x) => (x === 2 ** 31 ? 0 : x)));
  const both = (g: THREE.BufferGeometry) => {
    const layout = layoutOf(g);
    const was = new Uint32Array(g.getAttribute('position').count * layout.words);
    weave(g, layout, was);
    const out = new Out();
    const { n, of } = writeCorners(out, g);
    // it's read from in the midst of others
    const from = new In(out.bytes);
    const is = new Uint32Array(n * layout.words + 8).fill(7);
    readCorners(from, layout, n, is);
    expect(from.at).toBe(out.at);
    expect([...is.subarray(n * layout.words)]).toEqual(Array(8).fill(7));
    const index = g.index?.array ?? Array.from({ length: g.getAttribute('position').count }, (_, i) => i);
    return { n, was: said(was, layout.words, index), is: said(is, layout.words, of ?? index) };
  };
  /** a box in steps that are kept, with a color for each corner */
  const box = (colors: number[][]) => {
    const g = new THREE.BoxGeometry(2, 4.5, 6.25).deleteAttribute('normal').deleteAttribute('uv');
    const n = g.getAttribute('position').count;
    return g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, i) => colors[(i >> 2) % colors.length][i % 4]), 4, true));
  };

  it('come back where they were, each once', () => {
    const { n, was, is } = both(box([[255, 0, 0, 255]]));
    expect(is).toEqual(was);
    expect(n).toBe(8);
  });

  it('stay apart where they differ in anything', () => {
    const { n, was, is } = both(box([[255, 0, 0, 255], [0, 255, 0, 200]]));
    expect(is).toEqual(was);
    expect(n).toBeGreaterThan(8);
  });

  it('have as many colors as they need', () => {
    const many = Array.from({ length: 400 }, (_, i) => [i % 251, (i * 7) % 256, (i * 31) % 256, 255]);
    const g = new THREE.PlaneGeometry(19, 19, 19, 19).deleteAttribute('normal').deleteAttribute('uv');
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(many.flat()), 4, true));
    const { was, is } = both(g);
    expect(is).toEqual(was);
  });

  it('keep whatever else is said about them', () => {
    const g = new THREE.PlaneGeometry(8, 8, 4, 4);
    const n = g.getAttribute('position').count;
    g.setAttribute('facing', new THREE.BufferAttribute(Int8Array.from({ length: n * 4 }, (_, i) => (i * 37) % 127), 4, true));
    g.setAttribute('deep', new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => i / 8), 1));
    const { was, is } = both(g);
    expect(is).toEqual(was);
  });

  it('are kept to 2 mm, wherever they are', () => {
    const g = new THREE.BufferGeometry();
    const at = Array.from({ length: 300 }, (_, i) => (i % 3 === 1 ? 300 : 9000) * Math.sin(i * 1.7));
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    const { was, is } = both(g);
    const meters = (all: number[][]) => [...new Float32Array(Uint32Array.from(all.flat()).buffer)];
    expect(Math.max(...meters(is).map((x, i) => Math.abs(x - meters(was)[i])))).toBeLessThanOrEqual(1 / 1024);
  });
});
