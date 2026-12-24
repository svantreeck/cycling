import * as THREE from 'three';
import { GTAOShader } from 'three/addons/shaders/GTAOShader.js';
import { PoissonDenoiseShader } from 'three/addons/shaders/PoissonDenoiseShader.js';
import { asphalt, wornPaint } from './asphalt';
import { CloudShadow } from './cloudShadow';
import { clad } from './coverings';
import { facingShader, lively, shadeShader, small, smoothShader, tagSmall } from './effects';
import { LOOK } from './looks';
import { Reflections } from './reflections';
import { extend, type Shader } from './shaders';
import { waterMaterial } from './water';
import { Wind } from './wind';

/** a material's shader, as three.js would hand it over and get it back */
function shaderOf(mat: THREE.Material, lib: { vertexShader: string; fragmentShader: string }) {
  const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as Shader;
  mat.onBeforeCompile(sh, null as unknown as THREE.WebGLRenderer);
  return sh;
}

it('changes a shader on top of earlier changes, and can leave one out again', () => {
  const live = { on: true };
  const mat = new THREE.MeshLambertMaterial();
  const plain = mat.customProgramCacheKey();
  extend(mat, 'one', (sh) => (sh.vertexShader += ' one'));
  extend(mat, 'two', (sh) => (sh.vertexShader += ' two'), live);
  const both = mat.customProgramCacheKey();
  expect(shaderOf(mat, { vertexShader: 'v', fragmentShader: 'f' }).vertexShader).toBe('v one two');
  live.on = false;
  expect(shaderOf(mat, { vertexShader: 'v', fragmentShader: 'f' }).vertexShader).toBe('v one');
  // three.js would mix up the shaders of materials with the same key
  expect(new Set([plain, both, mat.customProgramCacheKey()]).size).toBe(3);
});

// these are written into three.js's own shaders, whose text may change when it's updated
describe('what we add to the shaders of three.js', () => {
  it('has a place for the shadows of the clouds', () => {
    const shadow = new CloudShadow({ glsl: '', uniforms: {}, base: 700, thick: 600 }, new THREE.Vector3(0, 0.5, 0.86));
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial());
    shadow.fallOn(mesh);
    // once is enough
    const key = mesh.material.customProgramCacheKey();
    shadow.fallOn(mesh);
    expect(mesh.material.customProgramCacheKey()).toBe(key);
    expect(shaderOf(mesh.material, THREE.ShaderLib.lambert).fragmentShader).toMatch(/float sunThrough[^]*directLight\.color \*= sunThrough/);
  });

  it('has a place for the wind, in the shadows of the trees too', () => {
    const wind = new Wind();
    expect(shaderOf(wind.tree(new THREE.MeshLambertMaterial()), THREE.ShaderLib.lambert).vertexShader).toMatch(/vec2 breeze[^]*breeze\( instanceMatrix/);
    expect(shaderOf(wind.tree(new THREE.MeshDepthMaterial()), THREE.ShaderLib.depth).vertexShader).toMatch(/vec2 breeze[^]*breeze\( instanceMatrix/);
  });

  it('has a place for leaves to blend into the tree far off, but not needles', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) });
    const drawn = (of: 'leaves' | 'needles') => shaderOf(clad(of), THREE.ShaderLib.lambert).fragmentShader;
    expect(drawn('leaves')).toMatch(/sampledDiffuseColor\.rgb = mix\([^]*vViewPosition[^]*diffuseColor \*= sampledDiffuseColor/);
    expect(drawn('needles')).toBe(THREE.ShaderLib.lambert.fragmentShader);
    vi.unstubAllGlobals();
  });

  it('has a place for the surface of the road, and for wear on its paint', () => {
    const image = (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => new Proxy({}, { get: (_, k) => (k === 'getImageData' ? image : () => {}), set: () => true }) }) });
    const road = shaderOf(asphalt(new THREE.MeshLambertMaterial(), 3.5, '#998877'), THREE.ShaderLib.lambert);
    expect(road.vertexShader).toMatch(/attribute vec2 lay;[^]*vLay = lay;/);
    expect(road.fragmentShader).toMatch(/uniform sampler2D uCover;[^]*diffuseColor\.rgb \*= light;/);
    const paint = shaderOf(wornPaint(new THREE.MeshBasicMaterial()), THREE.ShaderLib.basic);
    expect(paint.vertexShader).toMatch(/vRoad = \(/);
    expect(paint.fragmentShader).toMatch(/diffuseColor\.rgb \*= 1\.0 - 0\.5/);
    vi.unstubAllGlobals();
  });

  it('has a place for reflections in water, but none on low graphics', () => {
    const water = { speed: 1, dusk: false, clock: { value: 0 } };
    const shining = shaderOf(waterMaterial({ ...water, reflections: new Reflections(LOOK.lake.day, false) }), THREE.ShaderLib.phong);
    expect(shining.vertexShader).toMatch(/vAt = /);
    expect(shining.fragmentShader).toMatch(/vec3 reflected\([^]*outgoingLight = mix\([^]*reflected\( ?vAt/);
    expect(shaderOf(waterMaterial(water), THREE.ShaderLib.phong).fragmentShader).not.toMatch(/reflected\( ?vAt/);
  });

  it('has the shade read everything from one small picture, not the depth of the whole scene', () => {
    const glsl = GTAOShader.fragmentShader;
    expect(facingShader(glsl)).toMatch(/vec3 normal = computeNormalFromDepth\(vUv\);/);
    const main = (s: string) => s.slice(s.indexOf('void main() {'));
    expect(main(shadeShader(glsl))).toMatch(/facingOf\(here\)[^]*placeOf\(sampleSceneUvDepth/);
    expect(main(shadeShader(glsl))).not.toMatch(/getViewNormal|getViewPosition\(sample/);
    const smooth = smoothShader(PoissonDenoiseShader.fragmentShader);
    expect(smooth).toMatch(/facingOf\(facing\)[^]*placeOf\(sampleUv[^]*facingOf\(here\)[^]*placeOf\(vUv/);
    expect(smooth).not.toMatch(/= getDepth\(|= getViewNormal\(/);
  });

  it('has a place for small things to shade only what they nearly touch, on either side', () => {
    expect(shadeShader(GTAOShader.fragmentShader).match(/(?<=cosHorizons\.)[xy](?=\) sampleCosHorizon = mix\()/g)).toEqual(['x', 'y']);
    // and to look another way each frame, for the average
    expect(shadeShader(GTAOShader.fragmentShader)).toMatch(/uniform float uTurn;[^]*tangent = normalize\(vec3\(mat2\(cos\(uTurn/);
    // half the distances at a time, in turns
    expect(shadeShader(GTAOShader.fragmentShader)).toMatch(/uniform float uOut;[^]*fract\(uOut[^]*\/ float\(STEPS\), distanceExponent/);
    const live = { on: true };
    const [grass, person, tree] = [small(new THREE.MeshLambertMaterial()), lively(new THREE.MeshLambertMaterial()), new THREE.MeshLambertMaterial()];
    for (const m of [grass, person, tree]) tagSmall(new THREE.Mesh(new THREE.BufferGeometry(), m), live);
    const alpha = (m: THREE.Material) => shaderOf(m, THREE.ShaderLib.lambert).fragmentShader.match(/gl_FragColor\.a = ([-\d.]+)/)?.[1];
    expect([grass, person, tree].map(alpha)).toEqual(['0.0', '-7.0', undefined]);
    // with the effects off nothing puts it back, and the page would show through
    live.on = false;
    expect([grass, person].map(alpha)).toEqual([undefined, undefined]);
  });
});
