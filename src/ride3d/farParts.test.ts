import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { largestFirst, sizeOf } from './farParts';
import { Kit } from './kit';

const box = (side: number) => new THREE.BoxGeometry(side, side, side).toNonIndexed();
const corners = (side: number) => box(side).getAttribute('position').array;
const VERTICES = 36;

describe('leaving out what is too small to see', () => {
  it('tells the size of a part from how much of it shows', () => {
    expect(sizeOf(corners(1))).toBeCloseTo(Math.sqrt(6 / 4));
    // however its corners are kept
    const { index, attributes } = new THREE.BoxGeometry(1, 1, 1);
    expect(sizeOf(attributes.position.array, index!.array)).toBeCloseTo(Math.sqrt(6 / 4));
    expect(sizeOf(corners(3))).toBeCloseTo(3 * sizeOf(corners(1)));
  });

  it('puts the largest parts first, and leaves out more the bigger they have to be', () => {
    const [a, b, c] = [box(0.1), box(10), box(1)];
    const { geos, ends } = largestFirst([a, b, c]);
    expect(geos).toEqual([b, c, a]);
    expect(ends[0]).toBe(3 * VERTICES);
    for (let i = 1; i < ends.length; i++) expect(ends[i]).toBeLessThanOrEqual(ends[i - 1]);
  });

  it('leaves alone what has to stay in order', () => {
    const kit = new Kit();
    kit.add(new THREE.BoxGeometry(1, 1, 1), '#888');
    expect(kit.build(new THREE.MeshBasicMaterial(), { inOrder: true })!.userData.ends).toBeUndefined();
  });
});
