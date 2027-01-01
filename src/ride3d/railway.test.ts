import * as THREE from 'three/webgpu';
import { worldRoads } from '../game/world/roads';
import { Railway } from './railway';
import { alongRoad, WorldTerrain } from './worldTerrain';

// its signs are painted on a canvas
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

it('can be let go of at any step of being built', () => {
  const terrain = new WorldTerrain();
  const turf = { mat: new THREE.MeshLambertMaterial(), dress: () => {} };
  const railway = new Railway({ route: worldRoads().roads.valley.route, terrain: alongRoad(terrain, 'valley'), rail: terrain.rail!, turf, boards: [], dusk: true, low: false });
  let steps = 0;
  for (const _ of railway.build()) {
    steps++;
    expect(() => railway.dispose(), `after step ${steps}`).not.toThrow();
  }
  expect(steps).toBeGreaterThan(3);
  railway.dispose();
});
