import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FarParts, largestFirst, sizeOf } from './farParts';
import { Kit } from './kit';

const box = (side: number) => new THREE.BoxGeometry(side, side, side).toNonIndexed();
const VERTICES = 36;

/** a house of three parts, listed from the smallest */
function house(at = 0, sides = [0.1, 1, 10]) {
  const kit = new Kit();
  for (const side of sides) kit.add(new THREE.BoxGeometry(side, side, side), '#888');
  const mesh = kit.build(new THREE.MeshBasicMaterial())!;
  mesh.position.x = at;
  const scene = new THREE.Group();
  scene.add(mesh);
  const far = new FarParts();
  far.add(scene);
  return { mesh, far, drawn: () => Math.min(mesh.geometry.drawRange.count, 3 * VERTICES) / VERTICES };
}

describe('leaving out what is too small to see', () => {
  it('tells the size of a part from how much of it shows', () => {
    expect(sizeOf(box(1))).toBeCloseTo(Math.sqrt(6 / 4));
    expect(sizeOf(box(3))).toBeCloseTo(3 * sizeOf(box(1)));
  });

  it('puts the largest parts first, and leaves out more the bigger they have to be', () => {
    const [a, b, c] = [box(0.1), box(10), box(1)];
    const { geos, ends } = largestFirst([a, b, c]);
    expect(geos).toEqual([b, c, a]);
    expect(ends[0]).toBe(3 * VERTICES);
    for (let i = 1; i < ends.length; i++) expect(ends[i]).toBeLessThanOrEqual(ends[i - 1]);
  });

  it('draws all of a building up close, and less of it farther off', () => {
    const { far, drawn } = house();
    const pixel = 0.001;
    const seen = [0, 50, 500, 5000].map((away) => {
      far.update(new THREE.Vector3(away, 0, 0), pixel);
      return drawn();
    });
    expect(seen).toEqual([3, 3, 2, 1]);
    // and all of it again on the way back
    far.update(new THREE.Vector3(), pixel);
    expect(drawn()).toBe(3);
  });

  it('never leaves out a part bigger than asked', () => {
    const { far, drawn } = house();
    const small = sizeOf(box(0.1));
    for (let away = 20; away < 3000; away *= 1.1) {
      far.update(new THREE.Vector3(away, 0, 0), 0.001);
      if (small > away * 0.001) expect(drawn()).toBe(3);
    }
  });

  it('goes by where the building stands', () => {
    const { far, drawn } = house(5000);
    far.update(new THREE.Vector3(5000, 0, 0), 0.001);
    expect(drawn()).toBe(3);
    far.update(new THREE.Vector3(), 0.001);
    expect(drawn()).toBe(1);
  });

  it('does not draw a mesh at all once nothing of it is left', () => {
    const { far, mesh } = house(0, [0.1]);
    far.update(new THREE.Vector3(1e4, 0, 0), 0.001);
    expect(mesh.layers.test(new THREE.Layers())).toBe(false);
    far.update(new THREE.Vector3(), 0.001);
    expect(mesh.layers.test(new THREE.Layers())).toBe(true);
  });

  it('has a limit of its own for lights', () => {
    // these are: nothing lights them
    const { far, drawn } = house();
    far.update(new THREE.Vector3(500, 0, 0), 0.01, 0.0001);
    expect(drawn()).toBe(3);
  });

  it('leaves alone what has to stay in order', () => {
    const kit = new Kit();
    kit.add(new THREE.BoxGeometry(1, 1, 1), '#888');
    expect(kit.build(new THREE.MeshBasicMaterial(), { inOrder: true })!.userData.ends).toBeUndefined();
  });

  it('draws the largest parts of what stands near first, just behind themselves, for the main camera alone', () => {
    const kit = new Kit();
    for (const side of [0.1, 1, 10]) kit.add(new THREE.BoxGeometry(side, side, side), '#888');
    const mesh = kit.build(new THREE.MeshLambertMaterial())!;
    const far = new FarParts(true);
    far.add(mesh);
    const first = mesh.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    expect(first.geometry.getAttribute('position')).toBe(mesh.geometry.getAttribute('position'));
    expect(first.material.colorWrite).toBe(false);
    expect(first.material.polygonOffsetFactor).toBeGreaterThan(0);
    expect(first.layers.test(new THREE.PerspectiveCamera().layers)).toBe(false);
    far.update(new THREE.Vector3(60, 0, 0), 0.001);
    expect(first.geometry.drawRange.count).toBe(VERTICES);
    expect(first.visible).toBe(true);
    far.update(new THREE.Vector3(3000, 0, 0), 0.001);
    expect(first.visible).toBe(false);
  });
});
