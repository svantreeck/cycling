import * as THREE from 'three/webgpu';
import { shareCard, sharedCard, takeBack, whenShared } from './card';
import { disposeTree } from './riderParts';

it('lends out the connection of the ride that is on, and says when that changes', () => {
  const [first, second] = [{}, {}] as GPUDevice[];
  const seen: unknown[] = [];
  whenShared(() => seen.push(sharedCard()));
  shareCard(first);
  shareCard(second);
  // the first ride's is only now found to be gone
  takeBack(first);
  expect(sharedCard()).toBe(second);
  takeBack(second);
  expect(sharedCard()).toBeUndefined();
  expect(seen).toEqual([first, second, undefined]);
});

it('lets go of the rest when one thing breaks off, as it never got to the graphics card', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const [bad, good] = [0, 1].map(() => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()));
  bad.geometry.addEventListener('dispose', () => {
    throw new TypeError('no buffer');
  });
  const gone = vi.fn();
  good.geometry.addEventListener('dispose', gone);
  bad.material.addEventListener('dispose', gone);
  disposeTree(new THREE.Group().add(bad, good));
  expect(gone).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});
