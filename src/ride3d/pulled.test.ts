import * as THREE from 'three/webgpu';
import { Batches } from './batches';
import { layoutOf, placesOnly } from './pulled';
import { makeRenderer, start } from './renderer';
import { pretend } from './pretend';

function shape(says: Record<string, THREE.BufferAttribute> = {}) {
  const g = new THREE.BoxGeometry();
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(96), 4, true));
  for (const [name, a] of Object.entries(says)) g.setAttribute(name, a);
  return g;
}
const color = () => new THREE.BufferAttribute(new Uint8Array(96), 4, true);

it('has the same layout for shapes that say the same, in whatever order, with where a corner is first', () => {
  const [a, b] = [shape(), shape()];
  a.setAttribute('color', color()).setAttribute('wet', new THREE.BufferAttribute(new Float32Array(24), 1));
  b.setAttribute('wet', new THREE.BufferAttribute(new Float32Array(24), 1)).setAttribute('color', color());
  expect(layoutOf(b)).toBe(layoutOf(a));
  // 3 numbers, a color, which way it faces, where on the picture and how wet
  expect(layoutOf(a).words).toBe(3 + 1 + 1 + 2 + 1);
  expect(layoutOf(a).said[0]).toMatchObject({ name: 'position', at: 0 });
  expect(layoutOf(shape()).key).not.toBe(layoutOf(a).key);
  // who only wants to know where it is finds it in the same list
  expect(placesOnly(layoutOf(a))).toMatchObject({ words: 8, said: [{ name: 'position' }] });
});

/** the shaders for a stand-in */
const written = (own: THREE.Mesh, of: 'seen' | 'far' | 'casting' = 'seen') =>
  pretend(async (canvas) => {
    const renderer = makeRenderer({ canvas });
    await start(renderer);
    const { mesh } = new Batches()[of](own);
    const { vertexShader, fragmentShader } = await renderer.debug.getShaderAsync(new THREE.Scene().add(new THREE.HemisphereLight()), new THREE.PerspectiveCamera(), mesh);
    return { vertex: vertexShader!, fragment: fragmentShader! };
  });

it('looks up all there is to say about a corner, and where it stands, with nothing handed over', async () => {
  const own = new THREE.Mesh(shape({ color: color() }), new THREE.MeshLambertMaterial({ vertexColors: true }));
  const { vertex, fragment } = await written(own);
  expect(vertex).not.toMatch(/@location\( \d \) \w+ : [^,)]+,? ?[^)]*\) -> /);
  expect(vertex).toContain('vertex_index');
  expect(vertex).toContain('instance_index');
  expect(vertex).toContain('unpack4x8snorm');
  expect(vertex).toContain('unpack4x8unorm');
  expect(fragment).not.toContain('unpack4x8');
  // eight words a corner: 3 numbers, a color, which way it faces and where on the picture
  expect(layoutOf(own.geometry).words).toBe(7);
  expect(vertex).toMatch(/vertexIndex \* 7u/);
});

it('reads no more than where a corner is, if only that matters', async () => {
  const own = new THREE.Mesh(shape({ color: color() }), new THREE.MeshLambertMaterial({ vertexColors: true }));
  for (const of of ['far', 'casting'] as const) {
    const { vertex } = await written(own, of);
    expect(vertex).toMatch(/vertexIndex \* 7u/);
    expect(vertex).not.toContain('unpack4x8');
  }
});

it('gives many of the same each their own color, if they have one', async () => {
  const many = new THREE.InstancedMesh(shape(), new THREE.MeshLambertMaterial(), 2);
  const rows = (code: string) => new Set([...code.matchAll(/instanceIndex \* 4u \) \+ (\d)u/g)].map((m) => m[1]));
  const plain = rows((await written(many)).vertex);
  many.setColorAt(0, new THREE.Color('red'));
  const tinted = rows((await written(many)).vertex);
  expect([plain.has('3'), tinted.has('3')]).toEqual([false, true]);
});
