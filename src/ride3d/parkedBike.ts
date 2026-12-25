/** A bike standing on its wheels at y, its length along x before turning by ry. */
import * as THREE from 'three/webgpu';
import { BOX, WHEEL, type Col, type Kit } from './kit';

export function parkedBike(k: Kit, x: number, y: number, z: number, ry: number, color: Col) {
  k.push(x, y, z, ry);
  const v = (a: number, b: number) => new THREE.Vector3(a, b, 0);
  for (const wx of [-0.52, 0.52]) k.add(WHEEL, '#2b2e36', { x: wx, y: 0.34 });
  const [R, F, B, S, H] = [v(-0.52, 0.34), v(0.52, 0.34), v(-0.05, 0.3), v(-0.2, 0.86), v(0.38, 0.86)];
  for (const [a, b] of [
    [R, S],
    [R, B],
    [B, S],
    [B, H],
    [S, H],
    [H, F],
  ])
    k.tube(BOX, color, a, b, 0.05);
  k.add(BOX, '#2b2e36', { x: -0.22, y: 0.88, sx: 0.26, sy: 0.06, sz: 0.11 });
  k.add(BOX, '#2b2e36', { x: 0.36, y: 0.95, sx: 0.06, sy: 0.05, sz: 0.46 });
  k.pop();
}
