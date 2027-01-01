import * as THREE from 'three/webgpu';
import { BOARD, BOARD_Z, buildGate, HEADROOM_M, MIDDLE, outline, POST_M, type GateKind } from './gates';
import { Kit } from './kit';

// a pen that takes any stroke
const pen: object = new Proxy({}, { get: (_t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
beforeAll(() => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) }));
afterAll(() => void vi.unstubAllGlobals());

/** every corner of every triangle of a gate */
function corners(kind: GateKind, snowy: boolean) {
  const k = new Kit();
  buildGate(k, kind, snowy);
  const found: THREE.Vector3[] = [];
  k.build(new THREE.MeshLambertMaterial())!.traverse((o) => {
    const p = (o as THREE.Mesh).geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) found.push(new THREE.Vector3().fromBufferAttribute(p, i));
  });
  return found;
}

describe.each(['lap', 'climb', 'summit', 'sprint', 'finish'] as const)('a gate for a %s', (kind) => {
  it.each([false, true])('leaves the road clear to ride under, with snow on it or without (%s)', (snowy) => {
    const all = corners(kind, snowy);
    expect(all.every((v) => [v.x, v.y, v.z].every(Number.isFinite))).toBe(true);
    // the road, and as much again as the elbows of someone at its edge
    const over = all.filter((v) => Math.abs(v.x) < POST_M - 0.55);
    expect(Math.min(...over.map((v) => v.y))).toBeGreaterThan(HEADROOM_M);
    // and it stands on the ground, or in it
    expect(Math.min(...all.map((v) => v.y))).toBeLessThan(-1);
  });

  it('has nothing in front of what its board says', () => {
    const inside = new THREE.Box2(new THREE.Vector2(-BOARD.half * 0.9, BOARD.y0 + 0.15), new THREE.Vector2(BOARD.half * 0.9, BOARD.ends - 0.15));
    const hiding = corners(kind, true).filter((v) => v.z > BOARD_Z + 0.004 && inside.containsPoint(new THREE.Vector2(v.x, v.y)));
    expect(hiding).toEqual([]);
  });

  it('has a board as high as its kind should be', () => {
    expect(Math.max(...outline(kind).getPoints().map((p) => p.y))).toBeCloseTo(MIDDLE[kind], 2);
  });
});
