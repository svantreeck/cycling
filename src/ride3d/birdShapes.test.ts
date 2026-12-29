import * as THREE from 'three/webgpu';
import { birdShape, spanOf, standsAt, type BirdKind } from './birdShapes';

const KINDS: BirdKind[] = ['goose', 'hawk', 'crow', 'swallow', 'gull', 'crane', 'eagle', 'pigeon'];

/** One with its wings held out flat, as triangles. */
function spread(kind: BirdKind) {
  const g = birdShape(kind);
  const [p, w, n] = ['position', 'wing', 'normal'].map((name) => g.getAttribute(name));
  const at = (i: number) => new THREE.Vector3(p.getX(i) + Math.sign(p.getX(i)) * (w.getX(i) + w.getY(i)), p.getY(i), p.getZ(i));
  const idx = Array.from(g.index!.array);
  return Array.from({ length: idx.length / 3 }, (_, i) => {
    const of = idx.slice(i * 3, i * 3 + 3);
    return { corners: of.map(at), ways: of.map((k) => new THREE.Vector3(n.getX(k), n.getY(k), n.getZ(k))), leg: of.some((k) => w.getZ(k) > 0) };
  });
}

it('every face of a bird is seen from outside, and lit from there too', () => {
  for (const kind of KINDS) {
    const wrong = spread(kind).filter(({ corners: [a, b, c], ways, leg }) => {
      const face = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
      return !leg && face.length() > 1e-6 && ways.some((way) => way.dot(face) < 0);
    });
    expect(wrong.length, kind).toBe(0);
  }
});

it('a bird is as wide as it says, the same on both sides, and takes few triangles', () => {
  for (const kind of KINDS) {
    const all = spread(kind);
    const xs = all.flatMap(({ corners }) => corners.map((c) => c.x));
    // the longest finger points a little back or forward
    expect(Math.max(...xs) * 2, kind).toBeGreaterThan(spanOf(kind) * 0.93);
    expect(Math.max(...xs) * 2, kind).toBeLessThan(spanOf(kind) * 1.001);
    expect(Math.max(...xs) + Math.min(...xs), kind).toBeCloseTo(0, 5);
    expect(all.length, kind).toBeLessThan(420);
  }
});

it('those that stand on the ground have their feet on it', () => {
  for (const kind of ['crow', 'gull', 'pigeon'] as const) {
    const g = birdShape(kind);
    const [p, w] = ['position', 'wing'].map((name) => g.getAttribute(name));
    const feet = Math.min(...Array.from({ length: p.count }, (_, i) => p.getY(i) - w.getZ(i)));
    expect(-feet, kind).toBeGreaterThan(standsAt(kind) * 0.8);
    expect(-feet, kind).toBeLessThan(standsAt(kind) * 1.25);
  }
});
