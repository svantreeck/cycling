import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { crisp, Meadow } from './meadow';
import { written } from './written';

describe('crisp', () => {
  it('gives each triangle one color', async () => {
    const says = { color: 3 };
    expect((await written(crisp(new THREE.MeshLambertMaterial({ vertexColors: true })), { says })).fragment).toContain('@interpolate( flat');
    expect((await written(new THREE.MeshLambertMaterial({ vertexColors: true }), { says })).fragment).not.toContain('@interpolate( flat');
  });
});

describe('meadow', () => {
  const tufts = (m: Meadow) => m.group.children.reduce((n, g) => n + (g.children[0] as THREE.InstancedMesh).count, 0);

  it('grows nothing on the road, or where the ground says not to', () => {
    const asked: number[] = [];
    const m = new Meadow({ id: 'valley', lengthM: 1000, ground: (d, l) => (asked.push(Math.abs(l)), d < 500 ? new THREE.Vector3(l, 0, d) : null) });
    expect(Math.min(...asked)).toBeGreaterThan(4);
    expect(tufts(m)).toBeGreaterThan(1500);
    expect(tufts(m)).toBeLessThan(asked.length * 0.6);
  });

  it('draws only the pieces near the camera', () => {
    const m = new Meadow({ id: 'rolling', lengthM: 5000, ground: (d, l) => new THREE.Vector3(l, 0, d) });
    m.update(0, 2500);
    const shown = m.group.children.filter((g) => g.visible).length;
    expect(shown).toBeGreaterThan(4);
    expect(shown).toBeLessThan(9);
  });

  it('thins out up an alpine climb, flowers first, with none on the top', () => {
    const m = new Meadow({ id: 'emberwood', lengthM: 1000, ground: (d, l) => new THREE.Vector3(l, d / 1000, d), climbed: (y) => y });
    const count = (i: number) => m.group.children.map((g) => (g.children[i] as THREE.InstancedMesh).count);
    const [grass, flowers] = [count(0), count(1)];
    expect(grass[7]).toBeLessThan(grass[2] * 0.7);
    expect(grass[7]).toBeGreaterThan(20);
    expect(grass[9] ?? 0).toBeLessThan(25);
    expect(flowers[2]).toBeGreaterThan(50);
    expect(flowers[7]).toBe(0);
  });
});
