import * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SPAN_M } from './coverings';
import { Kit } from './kit';
import { Sweep } from './sweep';

beforeAll(() => {
  const pen: object = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
});

const BRICK = { of: 'brick', color: '#a05040' } as const;
// a line that bends, and climbs
const line = { at: (s: number) => ({ x: Math.sin(s / 40) * 40, y: s * 0.05, z: Math.cos(s / 40) * 40, dx: Math.cos(s / 40), dz: -Math.sin(s / 40) }) };
const mat = () => new THREE.MeshLambertMaterial({ vertexColors: true });

describe('shapes along a line', () => {
  it('builds what is only covered, and nothing from nothing', () => {
    expect(new Sweep(line).build(mat())).toBeNull();
    expect(new Kit().build(mat())).toBeNull();
    const sweep = new Sweep(line);
    sweep.carry(0, 40, [[3, 0], [3, 2]], [BRICK]);
    const { index, attributes } = sweep.build(mat())!.geometry;
    expect([index!.count, attributes.position.count]).toEqual([10 * 6, 10 * 4]);
  });

  it('hangs what is covered from what is plain', () => {
    const sweep = new Sweep(line);
    sweep.carry(0, 8, [[3, 0], [3, 2], [4, 2]], [BRICK, '#ffffff']);
    const mesh = sweep.build(mat())!;
    expect(mesh.geometry.attributes.uv).toBeUndefined();
    expect(mesh.children).toHaveLength(1);
  });

  it('lays a beam between two points on the line', () => {
    const sweep = new Sweep(line);
    const [a, b] = [sweep.point(5, 2, 1), sweep.point(9, 2, 3)];
    sweep.beam(a, b, 0.2, '#ffffff');
    const box = new THREE.Box3().setFromObject(sweep.build(mat())!);
    const ends = new THREE.Box3().setFromPoints([a, b]);
    expect(box.containsBox(ends)).toBe(true);
    expect(ends.expandByScalar(0.2).containsBox(box)).toBe(true);
  });

  it('leans as the line does', () => {
    const sweep = new Sweep({ at: (s) => ({ ...line.at(s), tilt: 0.1 }) });
    expect([-2, 0, 3].map((l) => sweep.point(5, l, 1).y)).toEqual([0.8, 1, 1.3]);
  });

  it('can lay boards across the line, as on a boardwalk', () => {
    const uvOf = (across: boolean) => {
      const sweep = new Sweep(line);
      sweep.carry(0, 40, [[0, 0], [2, 0]], [{ of: 'planks', color: '#ffffff', across }]);
      return sweep.build(mat())!.geometry.attributes.uv;
    };
    const [along, across] = [uvOf(false), uvOf(true)];
    for (let i = 0; i < along.count; i++) {
      expect(across.getX(i)).toBeCloseTo(along.getY(i), 5);
      expect(across.getY(i)).toBeCloseTo(along.getX(i), 5);
    }
  });

  it('lays the stones of a wall level, or going up with the line', () => {
    const rowsOf = (sloping: boolean) => {
      const sweep = new Sweep(line);
      sweep.carry(0, 40, [[3, 0], [3, 2]], [{ ...BRICK, sloping }]);
      const { position, uv } = sweep.build(mat())!.geometry.attributes;
      return Array.from({ length: uv.count }, (_, i) => ({ row: uv.getY(i) * SPAN_M, y: position.getY(i) }));
    };
    for (const { row, y } of rowsOf(false)) expect(row).toBeCloseTo(y, 4);
    // the wall's foot and its top are in the same rows all along it
    const rows = rowsOf(true).map(({ row }) => Math.round(row * 1000) / 1000);
    expect(new Set(rows)).toEqual(new Set([0, 2]));
  });

  it('runs the picture on from face to face, as long as the line and as high as the wall', () => {
    const sweep = new Sweep(line);
    sweep.carry(0, 40, [[0, 0], [0, 2]], [BRICK]);
    const uv = sweep.build(mat())!.geometry.attributes.uv;
    const across = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    expect(across.every(Number.isFinite)).toBe(true);
    expect(Math.max(...across) - Math.min(...across)).toBeCloseTo(40 / SPAN_M, 5);
    // where one face ends the next begins
    expect(uv.getX(1)).toBeCloseTo(uv.getX(6), 5);
  });
});
