import * as THREE from 'three/webgpu';
import { AVATAR_TIERS } from '../game/avatarTiers';
import { defaultCosmetics, lookOf } from '../game/look';
import { RiderModel } from './rider';
import { MIDDLE_M, REACH_M, RiderShadow } from './riderShadow';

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
      const mesh = o as THREE.Mesh;
      const { count } = mesh.geometry.getAttribute('position');
      for (let k = 0; k < count; k++) far = Math.max(far, mesh.getVertexPosition(k, p).applyMatrix4(o.matrixWorld).distanceTo(mid));
    });
  }
  expect(far).toBeGreaterThan(1);
  expect(far).toBeLessThan(REACH_M);
});

it('draws one shadow each for the rider and the pacer, on top of each other, and none for a pacer who is not there', () => {
  const shadow = new RiderShadow(sun);
  shadow.cast(new THREE.Group(), new THREE.Group());
  const slots: number[] = [];
  let layer = -1;
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: (_: THREE.RenderTarget | null, at = -1) => void (layer = at),
    render: () => void slots.push(layer),
  } as unknown as THREE.WebGPURenderer;
  shadow.draw(renderer, [1, 0]);
  expect(slots).toEqual([0]);
  shadow.draw(renderer, [1, 0.5]);
  expect(slots).toEqual([0, 0, 1]);
});

it('lets the shadows of signs and houses fall on the riders, whose own shadows stay out of those', () => {
  const rider = new RiderModel(lookOf(defaultCosmetics(), 1));
  new RiderShadow(sun).cast(rider.group);
  const parts: THREE.Mesh[] = [];
  rider.group.traverse((o) => void ((o as THREE.Mesh).isMesh && parts.push(o as THREE.Mesh)));
  const solid = parts.filter((o) => (o.material as THREE.MeshLambertMaterial).isMeshLambertMaterial);
  expect(solid.length).toBeGreaterThan(0);
  expect(solid.every((o) => o.receiveShadow)).toBe(true);
  expect(parts.some((o) => o.castShadow)).toBe(false);
});
