import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { Kit } from './kit';
import { boulder, monolith } from './rocks';

vi.stubGlobal('document', { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) });

/** the stone, and the moss that hangs from it */
const built = (draw: (k: Kit) => void) => {
  const k = new Kit();
  draw(k);
  const mesh = k.build(new THREE.MeshLambertMaterial())!;
  return [mesh, ...mesh.children] as THREE.Mesh[];
};

describe('rocks', () => {
  it('have no gaps: every edge is shared by two faces', () => {
    for (const draw of [(k: Kit) => boulder(k, '#888888', { x: 3, sx: 2 }), (k: Kit) => boulder(k, '#888888', { x: 4, sx: 2 }, 0, true), (k: Kit) => monolith(k, '#888888', [1, 4, 1], { x: 5 })]) {
      const p = built(draw)[0].geometry.getAttribute('position');
      const at = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map((c) => c.toFixed(3)).join();
      const edges = new Map<string, number>();
      for (let i = 0; i < p.count; i += 3)
        for (let j = 0; j < 3; j++) {
          const key = [at(i + j), at(i + ((j + 1) % 3))].sort().join('|');
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
      expect(new Set(edges.values())).toEqual(new Set([2]));
    }
  });

  it('have moss only on top, and only where asked for', () => {
    expect(built((k) => boulder(k, '#888888', {}))).toHaveLength(1);
    const [, moss] = built((k) => boulder(k, '#888888', { sx: 3, sy: 3, sz: 3 }, 0.3, true));
    const n = moss.geometry.getAttribute('normal');
    const up = Array.from({ length: n.count }, (_, i) => n.getY(i));
    // round at its edge, but never under the stone
    expect(Math.min(...up)).toBeGreaterThan(0);
    expect(up.reduce((a, b) => a + b) / up.length).toBeGreaterThan(0.7);
  });
});
