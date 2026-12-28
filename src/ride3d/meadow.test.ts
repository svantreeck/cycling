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
  type Kind = 0 | 1 | 2 | 3;
  /** where all there is of a kind stands: grass, flowers, leaves, pebbles */
  const standing = (m: Meadow, kind: Kind) => {
    const mesh = m.group.children[kind] as THREE.InstancedMesh;
    const at = new THREE.Matrix4();
    return Array.from({ length: mesh.count }, (_, i) => (mesh.getMatrixAt(i, at), at.elements.slice())).filter((e) => e[5]).map((e) => ({ x: e[12], z: e[14] }));
  };
  const at = (d: number) => ({ x: 0, z: d });

  it('grows nothing on the road, or where the ground says not to', () => {
    const asked: number[] = [];
    const m = new Meadow({ id: 'valley', lengthM: 1000, at, ground: (d, l) => (asked.push(Math.abs(l)), d < 500 ? new THREE.Vector3(l, 0, d) : null) });
    m.update(0, 500);
    expect(Math.min(...asked)).toBeGreaterThan(4);
    const tufts = standing(m, 0);
    expect(tufts.length).toBeGreaterThan(1000);
    expect(tufts.every((t) => t.z < 500)).toBe(true);
  });

  const long = () => new Meadow({ id: 'rolling', lengthM: 20_000, at, ground: (d, l) => new THREE.Vector3(l, 0, d) });

  it('has grass wherever you can see it, however far you ride, and little anywhere else', () => {
    const m = long();
    m.update(0, 300);
    // 10 m/s, 60 times a second
    for (let z = 300; z < 1500; z += 10 / 60) m.update(0, z);
    // what's still to be planted then is a frame or two's work
    for (let i = 0; i < 400; i++) m.update(0, 1500);
    const zs = standing(m, 0).map((t) => t.z);
    for (let z = 1200; z < 1800; z += 25) expect(zs.filter((t) => Math.abs(t - z) < 25).length).toBeGreaterThan(100);
    expect(Math.min(...zs)).toBeGreaterThan(1500 - 600);
    expect(Math.max(...zs)).toBeLessThan(1500 + 600);
    const low = standing(m, 3).map((t) => t.z);
    expect(Math.max(...low) - Math.min(...low)).toBeLessThan(600);
  });

  it('has it all the way up a zigzag too, where many stretches of the road are near at once', () => {
    // legs of 300 m, 40 m apart
    const zigzag = (d: number) => {
      const [leg, along] = [Math.floor(d / 300), d % 300];
      return { x: leg % 2 ? 300 - along : along, z: leg * 40 + (along / 300) * 40 };
    };
    const m = new Meadow({ id: 'emberwood', lengthM: 6000, at: zigzag, ground: (d, l) => new THREE.Vector3(zigzag(d).x, 0, zigzag(d).z + l) });
    for (let d = 0; d < 6000; d += 2) {
      const { x, z } = zigzag(d);
      m.update(x, z);
      if (d % 100) continue;
      const near = standing(m, 0).filter((t) => Math.hypot(t.x - x, t.z - z) < 40);
      expect(near.length, `${d} m`).toBeGreaterThan(100);
    }
  });

  it('is all there at once when you start, or are put somewhere else, and always the same', () => {
    const [m, other] = [long(), long()];
    m.update(0, 0);
    m.update(0, 9000);
    other.update(0, 9000);
    const sorted = (x: Meadow) => standing(x, 0).map((t) => t.z).sort((a, b) => a - b);
    expect(sorted(m).length).toBeGreaterThan(3000);
    expect(sorted(m)).toEqual(sorted(other));
  });

  it('thins out up an alpine climb, flowers first, with none on the top', () => {
    const m = new Meadow({ id: 'emberwood', lengthM: 1000, at, ground: (d, l) => new THREE.Vector3(l, d / 1000, d), climbed: (y) => y });
    const count = (kind: Kind, i: number) => standing(m, kind).filter((t) => Math.floor(t.z / 100) === i).length;
    m.update(0, 500);
    expect(count(0, 7)).toBeLessThan(count(0, 2) * 0.7);
    expect(count(0, 7)).toBeGreaterThan(20);
    expect(count(0, 9)).toBeLessThan(25);
    expect(count(1, 2)).toBeGreaterThan(50);
    expect(count(1, 7)).toBe(0);
  });
});
