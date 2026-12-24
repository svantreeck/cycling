import * as THREE from 'three';
import { AVATAR_TIERS } from '../game/avatarTiers';
import { defaultCosmetics, lookOf } from '../game/look';
import { RiderModel } from './rider';
import { MIDDLE_M, REACH_M, RiderShadow } from './riderShadow';
import type { Shader } from './shaders';

// pictures are painted on a canvas: one that takes any call will do here
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const sun = new THREE.Vector3(0.8, 0.3, 0.5).normalize();

it.each(AVATAR_TIERS.map((t) => t.minLevel))('has room for the whole rider at level %i, wings and all', (level) => {
  const rider = new RiderModel(lookOf({ ...defaultCosmetics(), kitColor: '#c0392b' }, level));
  const shadow = new RiderShadow(sun);
  shadow.cast(rider.group);
  const mid = new THREE.Vector3(0, MIDDLE_M, 0);
  const p = new THREE.Vector3();
  let far = 0;
  for (let i = 0; i < 8; i++) {
    rider.update(0.09, 80, 8);
    rider.group.updateMatrixWorld(true);
    rider.group.traverse((o) => {
      if (!o.layers.test(shadow.camera.layers)) return;
      const at = (o as THREE.Mesh).geometry.getAttribute('position');
      for (let k = 0; k < at.count; k++) far = Math.max(far, p.fromBufferAttribute(at, k).applyMatrix4(o.matrixWorld).distanceTo(mid));
    });
  }
  expect(far).toBeGreaterThan(1);
  expect(far).toBeLessThan(REACH_M);
});

it("falls on what the sun lights, along with the clouds' shadows", () => {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial());
  new RiderShadow(sun).fallOn(mesh);
  const sh = { uniforms: {}, vertexShader: '', fragmentShader: THREE.ShaderLib.lambert.fragmentShader } as Shader;
  mesh.material.onBeforeCompile(sh, null as unknown as THREE.WebGLRenderer);
  expect(sh.fragmentShader).toMatch(/float pastRider[^]*directLight\.color \*= pastRider/);
});

it('draws one shadow each for the rider and the pacer, side by side, and none for a pacer who is not there', () => {
  const shadow = new RiderShadow(sun);
  shadow.cast(new THREE.Group(), new THREE.Group());
  const slots: number[] = [];
  let target: THREE.WebGLRenderTarget | null = null;
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => void (target = t),
    render: () => void slots.push(target!.viewport.x / target!.viewport.width),
  } as unknown as THREE.WebGLRenderer;
  shadow.draw(renderer, [1, 0]);
  expect(slots).toEqual([0]);
  shadow.draw(renderer, [1, 0.5]);
  expect(slots).toEqual([0, 0, 1]);
});
