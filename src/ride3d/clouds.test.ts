import { cloudNoise } from './clouds';

it('has billows of every height, that repeat without a seam', () => {
  const a = cloudNoise();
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
