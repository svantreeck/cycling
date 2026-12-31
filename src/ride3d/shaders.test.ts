import * as THREE from 'three/webgpu';
import { asphalt, wornPaint } from './asphalt';
import { clad } from './coverings';
import { lively, small, tagSmall } from './effects';
import { FoamMap } from './foam';
import { Greens } from './greens';
import { Haze } from './haze';
import { LOOK } from './looks';
import { Reflections } from './reflections';
import { RiderShadow } from './riderShadow';
import { extend, MOST_LIGHT, sliding, standAside, traits } from './shaders';
import { Sun } from './sunShadow';
import { diffuseColor, shared } from './tsl';
import { waterMaterial } from './water';
import { Wind } from './wind';
import { written } from './written';

const pictures = (code: string) => code.match(/texture_(depth_)?2d(_array)?\b/g)?.length ?? 0;

it('changes a shader on top of earlier changes, the last first, and can leave one out again', async () => {
  const live = { on: true };
  const by = (n: number) => ({ colored: () => diffuseColor.rgb.mulAssign(n) });
  const make = () => extend(extend(new THREE.MeshLambertMaterial(), 'one', by(0.111)), 'two', by(0.222), live);
  const [plain, both] = [new THREE.MeshLambertMaterial().customProgramCacheKey(), make()];
  const { fragment } = await written(both);
  expect(fragment.indexOf('0.222')).toBeGreaterThan(-1);
  expect(fragment.indexOf('0.222')).toBeLessThan(fragment.indexOf('0.111'));
  const key = both.customProgramCacheKey();
  live.on = false;
  const one = (await written(make())).fragment;
  expect(one).toContain('0.111');
  expect(one).not.toContain('0.222');
  // three.js would mix up the shaders of materials with the same key
  expect(new Set([plain, key, both.customProgramCacheKey()]).size).toBe(3);
});

it('reads colors packed into 4 bytes, and as they are where the fourth says how much shows', async () => {
  const squared = /color\.xyz \* \w*\.?color\.xyz/;
  const drawn = async (mat: THREE.Material, n: number) => Object.values(await written(mat, { says: { color: n } })).join();
  expect(await drawn(new THREE.MeshLambertMaterial({ vertexColors: true }), 4)).toMatch(squared);
  expect(await drawn(new THREE.MeshLambertMaterial({ vertexColors: true }), 3)).not.toMatch(squared);
  const paint = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
  paint.userData.trueAlpha = true;
  expect(await drawn(paint, 4)).not.toMatch(squared);
});

it("has the riders' shadows dim the sun, but not on the riders themselves", async () => {
  const lit = async (dimmers: Sun['dimmers'], aside = false) => {
    const sun = new Sun('#fff', 2);
    sun.dimmers = dimmers;
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial());
    if (aside) standAside(mesh);
    return pictures((await written(mesh.material, { light: sun })).fragment);
  };
  const to = new THREE.Vector3(0.1, 0.5, 0.86).normalize();
  const rider = { by: new RiderShadow(to), aside: true };
  const plain = await lit([]);
  expect(await lit([rider])).toBeGreaterThan(plain);
  expect(await lit([rider], true)).toBe(plain);
});

it('bends grass in the wind, each copy where it stands', async () => {
  const { vertex } = await written(new Wind().grass(new THREE.MeshLambertMaterial()), { many: true });
  expect(vertex).toMatch(/-0\.94\b[^]*positionLocal/);
  expect((await written(new THREE.MeshLambertMaterial(), { many: true })).vertex).not.toMatch(/-0\.94\b/);
});

it('draws all of a tree in one go: bent in the wind, with a picture on it only up close', async () => {
  const pen = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
  const { near, far } = new Greens(new Wind(), new THREE.Vector3(0, 1, 0));
  const says = { position: 3, off: 4, facing: 4, axis: 4, shade: 4, spot: 4, turn: 4, tint: 4 };
  const [a, b] = [await written(near, { says }), await written(far, { says })];
  vi.unstubAllGlobals();
  for (const { vertex } of [a, b]) expect(vertex).toMatch(/-0\.94\b/);
  expect(pictures(a.fragment)).toBe(1);
  expect(pictures(b.fragment)).toBe(0);
});

it('blends leaves into the tree far off, but not needles', async () => {
  const pen = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
  const [leaves, needles] = [clad('leaves'), clad('needles')];
  vi.unstubAllGlobals();
  const says = { color: 3 };
  expect((await written(leaves, { says })).fragment).toContain('smoothstep( 10.0, 100.0');
  expect((await written(needles, { says })).fragment).not.toContain('smoothstep( 10.0, 100.0');
});

it('lays the surface of the road by how far along and across it is, and wears its paint', async () => {
  const road = await written(asphalt(new THREE.MeshLambertMaterial(), 3.5, '#998877'), { says: { lay: 2 } });
  expect(road.vertex).toMatch(/\blay : vec2<f32>/);
  expect(pictures(road.fragment)).toBe(1);
  expect(pictures((await written(wornPaint(new THREE.MeshBasicMaterial()))).fragment)).toBe(1);
});

it('slides the pictures on a waterfall', async () => {
  const mat = () => new THREE.MeshLambertMaterial({ map: new THREE.Texture() });
  const by = shared(new THREE.Vector2());
  const [still, slides] = [await written(mat()), await written(sliding(mat(), by))];
  // the numbers shared by the whole picture have one more: how far
  const told = (code: string) => code.match(/struct renderStruct \{[^}]*\}/)?.[0].split('\n').length ?? 0;
  expect(told(slides.vertex)).toBe(told(still.vertex) + 1);
});

it('reflects the sky in water, but not on low graphics', async () => {
  const reflections = new Reflections(LOOK.lake.day, false);
  const drawn = async (r?: Reflections) => (await written(waterMaterial({ dusk: false, clock: { value: 0 }, reflections: r }), { says: { deep: 1 }, light: new Sun('#fff', 2) })).fragment;
  const [shining, plain] = [await drawn(reflections), await drawn()];
  expect(shining).toContain('reflect(');
  expect(shining.length).toBeGreaterThan(plain.length * 1.2);
  // nor once graphics have dropped to low on the way
  reflections.live.on = false;
  expect(await drawn(reflections)).toBe(plain);
});

it('has only a stream flow, and foam only where there is a map of it', async () => {
  const water = { dusk: false, clock: { value: 0 } };
  const drawn = (more: { speed?: number; foam?: FoamMap }) => written(waterMaterial({ ...water, ...more }), { says: { deep: 1, ...(more.speed && { flow: 4 }) } });
  const [still, runs, white] = [await drawn({}), await drawn({ speed: 1.5 }), await drawn({ speed: 1.5, foam: new FoamMap(100, 10) })];
  expect(still.vertex).not.toContain('flow : vec4');
  expect(runs.vertex).toContain('flow : vec4');
  expect(pictures(white.fragment)).toBe(pictures(runs.fragment) + 1);
});

it('says where small and lively things are drawn that they are, for the shade to read', async () => {
  const live = { on: true };
  const make = () => [small(new THREE.MeshLambertMaterial()), lively(new THREE.MeshLambertMaterial()), new THREE.MeshLambertMaterial()];
  const alphas = () =>
    make().map((material) => {
      const object = new THREE.Mesh(new THREE.BufferGeometry(), material);
      tagSmall(object, live);
      traits.update({ material, object });
      return traits.value.w;
    });
  expect(alphas()).toEqual([0, -7, 1]);
  // with the effects off nothing puts it back, and the page would show through
  live.on = false;
  expect(alphas()).toEqual([1, 1, 1]);
  // what isn't plain has it in its shader
  live.on = true;
  const sail = lively(extend(new THREE.MeshLambertMaterial(), 'a sail', { colored: () => {} }));
  tagSmall(new THREE.Mesh(new THREE.BufferGeometry(), sail), live);
  expect((await written(sail)).fragment).toMatch(/, -7\.0 \);/);
});

it('lets no more light out of anything than the glow can take, and nothing that is no number', async () => {
  const haze = new Haze(new THREE.Vector3(0.1, 0.5, 0.86).normalize()).node;
  const road = asphalt(new THREE.MeshLambertMaterial({ vertexColors: true }), 3.5, '#998877', true);
  const waves = waterMaterial({ dusk: false, clock: { value: 0 } });
  for (const [mat, says] of [[road, { lay: 2, joined: 1, color: 4 }], [waves, { deep: 1 }], [new THREE.MeshBasicMaterial(), {}]] as [THREE.Material, Record<string, number>][]) {
    const { fragment } = await written(mat, { says, haze });
    const [, name] = fragment.match(/output\.color = (\w+);/)!;
    const [, last] = fragment.match(new RegExp(`\\b${name} = (.*);`))!;
    expect(last).toMatch(new RegExp(`^vec4<f32>\\( clamp\\( \\w+\\.xyz, vec3<f32>\\( 0\\.0 \\), vec3<f32>\\( ${MOST_LIGHT}\\.0 \\) \\)`));
  }
});

it('never guesses at a color past the edge of a shape, nor at what makes one', async () => {
  const road = asphalt(new THREE.MeshLambertMaterial({ vertexColors: true }), 3.5, '#998877', true);
  const { vertex } = await written(road, { says: { lay: 2, joined: 1, color: 4 } });
  // how far along and across the road it is may lie past the edge, as may where it is
  expect(vertex.match(/@interpolate\( perspective, centroid \)/g)).toHaveLength(2);
});
