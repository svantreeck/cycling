import * as THREE from 'three/webgpu';
import { CloudView, cloudNoise } from './clouds';
import { finish } from './steps';

it('has billows of every height, that repeat without a seam', () => {
  const a = finish(cloudNoise());
  const n = Math.round(Math.cbrt(a.length));
  expect(a.length).toBe(n ** 3);
  expect([Math.min(...a.subarray(0, 60000)), Math.max(...a.subarray(0, 60000))].map((v) => v > 20 && v < 235)).toEqual([false, false]);
  const at = (x: number, y: number, z: number) => a[(z * n + y) * n + x];
  // the biggest step from one point to the next, anywhere inside and across each seam
  let [inside, across] = [0, 0];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < n - 1; k++) inside = Math.max(inside, Math.abs(at(k, i, j) - at(k + 1, i, j)));
      across = Math.max(across, Math.abs(at(n - 1, i, j) - at(0, i, j)), Math.abs(at(i, n - 1, j) - at(i, 0, j)), Math.abs(at(i, j, n - 1) - at(i, j, 0)));
    }
  expect(across).toBeLessThanOrEqual(inside * 1.2);
});

describe('the picture of the clouds', () => {
  const camera = new THREE.PerspectiveCamera(64, 1.6, 0.6, 6000);
  const look = (turned: number, x = 0) => {
    camera.position.set(x, 40, 0);
    camera.rotation.set(0.05, turned, 0, 'YXZ');
    camera.updateMatrixWorld();
    return camera;
  };
  const drawn = () => {
    const view = new CloudView();
    view.aim(look(1), 10, 0.08);
    return view;
  };

  it('does for eight frames of riding on', () => {
    const view = drawn();
    const does = Array.from({ length: 8 }, (_, i) => view.does(look(1, i * 0.2), 10 + i / 60));
    expect(does).toEqual([...Array(7).fill(true), false]);
  });

  it('does for a slight turn, but not for one that shows sky beyond it', () => {
    expect(drawn().does(look(1.03), 10)).toBe(true);
    expect(drawn().does(look(1.12), 10)).toBe(false);
    expect(drawn().does(look(1 + Math.PI), 10)).toBe(false);
  });

  it('is drawn again after a jump, a pause, or a change', () => {
    expect(drawn().does(look(1, 50), 10)).toBe(false);
    expect(drawn().does(look(1), 11)).toBe(false);
    const view = drawn();
    view.reset();
    expect(view.does(look(1), 10)).toBe(false);
  });

  it('knows where in it a direction is', () => {
    const view = drawn();
    // the middle of the right edge of the view, as the picture is wider than that
    const p = new THREE.Vector4(1, 0, 1, 1).applyMatrix4(camera.projectionMatrixInverse).setW(0).applyMatrix4(look(1).matrixWorld).applyMatrix4(view.from);
    expect(p.x / p.w).toBeCloseTo(1 / 1.08, 5);
    expect(p.y / p.w).toBeCloseTo(0, 5);
  });
});
