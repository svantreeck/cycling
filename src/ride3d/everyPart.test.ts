import * as THREE from 'three/webgpu';
import { defaultCosmetics, lookOf, SLOTS, type Option, type Slot } from '../game/look';
import { RiderModel } from './rider';
import { MIDDLE_M, REACH_M } from './riderShadow';

// pictures are painted on a canvas: one that takes any call will do here
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const choices = (Object.keys(SLOTS) as Slot[]).flatMap((slot) => (SLOTS[slot].options as Option[]).map((o): [Slot, string] => [slot, o.id]));

// every wheel as a disc too, and in the cobbles bike's wide tires
const wheels = SLOTS.wheels.options.flatMap((o): [Slot, string, object][] => [
  ['wheels', o.id, { rearDisc: 'on', frontDisc: 'on', tanWalls: 'on' }],
  ['wheels', o.id, { frame: 'cobbles', rearDisc: 'on', tanWalls: 'on' }],
]);

it.each<[Slot, string, object?]>([...choices, ...wheels])('builds a rider with %s: %s, whose shapes are sound and fit in the shadow', (slot, id, more: object = {}) => {
  const rider = new RiderModel({ ...lookOf(defaultCosmetics(), 12), ...more, [slot]: id });
  rider.update(0.1, 80, 8);
  rider.group.updateMatrixWorld(true);
  const mid = new THREE.Vector3(0, MIDDLE_M, 0);
  const p = new THREE.Vector3();
  let far = 0;
  rider.group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const { count } = mesh.geometry.getAttribute('position');
    for (let i = 0; i < count; i++) far = Math.max(far, mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).distanceTo(mid));
  });
  expect(far).toBeGreaterThan(0.8);
  expect(far).toBeLessThan(slot === 'sparkles' ? 2 : slot === 'trail' ? 3 : REACH_M);
});
