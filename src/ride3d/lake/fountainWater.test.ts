import { fountainWater } from './fountainWater';

describe('the fountain in the town square', () => {
  const { falling, pools } = fountainWater({ value: 0 }, false, false);
  const corners = (mesh: typeof falling) => {
    const at = mesh.geometry.getAttribute('position');
    return Array.from({ length: at.count }, (_, i) => ({ out: Math.hypot(at.getX(i), at.getZ(i)), y: at.getY(i), i }));
  };

  it('has all its water come down in a pool, and none fall outside the basin', () => {
    const heights = [...new Set(corners(pools).map(({ y }) => y.toFixed(2)))];
    expect(heights).toHaveLength(3);
    const basin = Math.min(...heights.map(Number));
    for (const { out, y } of corners(falling)) {
      expect(out).toBeLessThan(8.5);
      expect(y).toBeGreaterThan(basin - 0.15);
    }
  });

  it('has no seam where a sheet meets itself: there its strands have come round a whole number of times', () => {
    const fall = falling.geometry.getAttribute('fall');
    // the first sheet: 49 columns of 11 corners
    const [first, last] = [0, 48 * 11];
    const at = corners(falling);
    expect(Math.abs(at[first].out - at[last].out)).toBeLessThan(0.001);
    expect(fall.getX(last) % 6).toBeCloseTo(0);
    expect(fall.getX(last)).toBeGreaterThan(0);
  });
});
