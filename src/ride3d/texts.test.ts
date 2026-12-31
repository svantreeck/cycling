import { mat2 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { lively, small, tagSmall } from './effects';
import { pretend } from './pretend';
import { makeRenderer, start } from './renderer';
import { eitherSide, extend, sliding } from './shaders';
import { Sun } from './sunShadow';
import { handedOver, renumbered, rounded } from './texts';
import { shared, uniform, uv, vec3 } from './tsl';
import { written } from './written';

it('numbers names by where they first come up in a text', () => {
  const text = 'nodeVar7 = textureSample( nodeUniform3, nodeUniform3_sampler, nodeVarying2 ) * nodeVar12 + nodeVar7; nodeUniform3Struct my_nodeVar7';
  expect(renumbered(text)).toBe('nodeVar0 = textureSample( nodeUniform0, nodeUniform0_sampler, nodeVarying0 ) * nodeVar1 + nodeVar0; nodeUniform0Struct my_nodeVar7');
});

it('writes numbers with no more digits than browsers agree on', () => {
  const text = (a: number, b: number) => `vec3<f32>( ${a}, ${b}, 0.5 ) * nodeVar12345678901 + 0.1`;
  // the sine of 1, and its power, as Safari and Chrome may have it
  expect(rounded(text(0.8414709848078965, 1.2345678901234567e-7))).toBe(rounded(text(0.8414709848078966, 1.2345678901234569e-7)));
  expect(rounded(text(0.8414709848078965, 1.2345678901234567e-7))).toBe(text(0.841470985, 1.23456789e-7));
});

it('leaves out what is handed over and never asked for', () => {
  const text = (more: string) => `fn main( @location( 0 ) a : vec3<f32>, ${more}@location( 2 ) c : vec2<f32>, @builtin( position ) at : vec4<f32> ) -> Out { return a + c + at; }`;
  expect(handedOver(text('@location( 1 ) @interpolate( perspective, centroid ) b : vec3<f32>, '))).toBe(text(''));
});

it('draws all plain things with the same shader, whatever they look like, and one more for those with a picture', async () => {
  const light = new Sun('#fff', 2);
  light.castShadow = true;
  const drawn = async (mat: THREE.Material, says: Record<string, number> = {}, shaded = true, many = false) => {
    tagSmall(new THREE.Mesh(new THREE.BufferGeometry(), mat), { on: true });
    return (await written(mat, { light, says, shaded, many })).fragment;
  };
  const plain = (how: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial(how);
  const one = await drawn(plain());
  expect(await drawn(plain({ color: 'red', side: THREE.DoubleSide }))).toBe(one);
  expect(await drawn(plain({ flatShading: true, emissive: 'blue' }), {}, false)).toBe(one);
  expect(await drawn(plain({ vertexColors: true }), { color: 4 }, true, true)).toBe(one);
  expect(await drawn(eitherSide(small(plain())))).toBe(one);
  expect(await drawn(extend(lively(plain()), 'in some color', { tinted: uniform(new THREE.Vector3()), placed: vec3(1, 2, 3) }))).toBe(one);
  const map = new THREE.Texture();
  const pictured = await drawn(plain({ map }));
  expect(pictured).not.toBe(one);
  expect(await drawn(plain({ map, emissiveMap: map, emissive: 'red', flatShading: true }))).toBe(pictured);
  expect(await drawn(sliding(plain({ map: new THREE.Texture() }), shared(new THREE.Vector2())), {}, false)).toBe(pictured);
});

it('writes matrices as lists of their columns', async () => {
  const { vertex, fragment } = await written(new THREE.MeshPhongMaterial(), { many: true });
  expect(vertex + fragment).not.toMatch(/mat\dx\d|\bmat\d\b|inverse_mat/);
  expect(vertex).toMatch(/cameraProjectionMatrix : array<vec4<f32>, 4>/);
  for (const name of ['mat4_vec4', 'mat4_mat4', 'mat3_vec3', 'facing_mat3']) expect(vertex.match(new RegExp(`fn ${name}\\(`, 'g'))).toHaveLength(1);
  // but for the small ones that sprites are turned by
  const turned = new THREE.MeshBasicNodeMaterial();
  turned.colorNode = vec3(mat2(1, 2, 3, 4).mul(uv()), 0);
  const { fragment: small } = await written(turned);
  expect([small.includes('mat2x2<f32>( 1.0'), /mat2_/.test(small)]).toEqual([true, false]);
});

it('has a shader know nothing of what it was made with, which is a lot', async () => {
  const own = await pretend(async (canvas) => {
    const renderer = makeRenderer({ canvas });
    await start(renderer);
    type Builder = { uniformGroups: Record<string, { uniforms: object[] }> };
    const made = vi.spyOn(renderer.backend as unknown as { createNodeBuilder(): Builder }, 'createNodeBuilder');
    for (const mat of [new THREE.MeshLambertMaterial(), new THREE.MeshBasicMaterial()]) await renderer.debug.getShaderAsync(new THREE.Scene(), new THREE.PerspectiveCamera(), new THREE.Mesh(new THREE.BoxGeometry(), mat));
    const lists = made.mock.results.flatMap((r) => Object.values((r.value as Builder).uniformGroups).map((g) => g.uniforms));
    return lists.flatMap((l) => Object.values(l)).filter((x) => typeof x === 'function');
  });
  // the lists of what it's told are kept with the shader, and with them all that their own functions know of
  expect(own.length).toBeGreaterThan(2);
  expect(new Set(own).size).toBe(1);
});
