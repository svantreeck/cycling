import * as THREE from 'three/webgpu';
import { defaultCosmetics, lookOf, type Look } from '../game/look';
import { buildGlasses, buildVisor } from './glasses';
import { headShape } from './head';
import { RiderModel } from './rider';
import { Batch } from './riderParts';

const [black, trim] = [new THREE.MeshLambertMaterial({ color: 'black' }), new THREE.MeshLambertMaterial({ color: 'red' })];
/** what they're made of, on a head whose middle is at 0: the lens, and all the rest */
function made(build: (b: Batch) => void) {
  const b = new Batch();
  build(b);
  const parts = b.build(new THREE.Group()).children as THREE.Mesh<THREE.BufferGeometry>[];
  for (const o of parts) (o.material as THREE.Material).side = THREE.DoubleSide;
  const [frame, [lens]] = [parts.filter((o) => o.material === black || o.material === trim), parts.filter((o) => o.material !== black && o.material !== trim)];
  return { lens, frame };
}
/** how far ahead of the middle of the head something is, straight ahead or so far to a side and up (m) */
const ahead = (o: THREE.Mesh, x: number, y: number) => new THREE.Raycaster(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1)).intersectObject(o)[0]?.point.z;
const head = new THREE.Mesh(headShape(), new THREE.MeshBasicMaterial());

describe.each(['shades', 'mirror', 'amber'] as const)('riding glasses: %s', (pair) => {
  const { lens, frame } = made((b) => buildGlasses(b, pair, new THREE.Vector3(), { black, trim }));

  it('are one lens in front of both eyes, clear of the face', () => {
    for (let x = -0.07; x < 0.071; x += 0.01) {
      const [glass, face] = [ahead(lens, x, 0), ahead(head, x, 0)];
      expect(glass).toBeGreaterThan(face);
      expect(glass).toBeLessThan(face + 0.03);
    }
  });

  it('leave room for the nose', () => {
    expect(ahead(lens, 0, -0.025)).toBeUndefined();
    for (const x of [-0.045, 0.045]) expect(ahead(lens, x, -0.025)).toBeDefined();
  });

  it('reach over both ears', () => {
    const at = new THREE.Box3();
    for (const o of frame) at.union(o.geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(o.geometry.getAttribute('position') as THREE.BufferAttribute));
    expect(at.min.z).toBeLessThan(-0.05);
    expect(at.max.x).toBeCloseTo(-at.min.x, 3);
  });
});

it("a visor covers the eyes without a gap, and no glasses show beneath it", () => {
  const { lens } = made((b) => buildVisor(b, new THREE.Vector3(), black));
  for (let x = -0.07; x < 0.071; x += 0.01) for (const y of [-0.025, 0, 0.03]) expect(ahead(lens, x, y)).toBeGreaterThan(ahead(head, x, y) + 0.003);
  const look: Look = { ...lookOf(defaultCosmetics(), 1), head: 'visor' };
  const corners = (more: Partial<Look>) => {
    let n = 0;
    new RiderModel({ ...look, ...more }).group.traverse((o) => (n += (o as THREE.Mesh<THREE.BufferGeometry>).geometry?.getAttribute('position').count ?? 0));
    return n;
  };
  expect(corners({ glasses: 'shades' })).toBe(corners({ glasses: 'none' }));
  expect(corners({ glasses: 'shades', head: 'aero' })).toBeGreaterThan(corners({ glasses: 'none', head: 'aero' }));
});
