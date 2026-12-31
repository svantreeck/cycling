import { heights } from './ripples';
import { finish } from './steps';

it('repeats without a seam, and lies level', () => {
  const high = finish(heights());
  const px = Math.sqrt(high.length);
  const step = (of: (i: number) => [number, number]) => Array.from({ length: px }, (_, i) => of(i)).reduce((sum, [a, b]) => sum + Math.abs(high[a] - high[b]), 0) / px;
  // from the last pixel to the first is no further than between any two others
  expect(step((i) => [i * px + px - 1, i * px])).toBeLessThan(1.5 * step((i) => [i * px + 100, i * px + 101]));
  expect(step((i) => [(px - 1) * px + i, i])).toBeLessThan(1.5 * step((i) => [100 * px + i, 101 * px + i]));
  const most = high.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
  expect(Math.abs(high.reduce((a, b) => a + b, 0) / high.length)).toBeLessThan(most / 1000);
});
