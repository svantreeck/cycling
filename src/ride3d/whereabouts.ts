/**
 * Works out where everything in the scene is, once a frame. three.js would go through all there is in it, but at any time
 * most of what moves is too far off to be shown, and would take as long as what is.
 */
import * as THREE from 'three/webgpu';

const usual = THREE.Object3D.prototype.updateMatrixWorld;

/** Do that for `o` and all in it, but for what's hidden: that's back in its place with the first frame that shows it again. `moved`: has what it's in? */
export function placeShown(o: THREE.Object3D, moved = false) {
  // what sees to that itself, as cameras do, and what sleeps (place.ts)
  if (o.updateMatrixWorld !== usual) return void o.updateMatrixWorld(moved);
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || moved) {
    if (o.matrixWorldAutoUpdate) {
      if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      else o.matrixWorld.copy(o.matrix);
    }
    o.matrixWorldNeedsUpdate = false;
    moved = true;
  }
  for (const c of o.children) if (c.visible) placeShown(c, moved);
}
