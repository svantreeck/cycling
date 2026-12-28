import { RoadPoints, ROUND_M } from './roadPoints';

const STEP = 2.5;
/** a road that winds about, one that runs beside it for a while, and one that begins in the middle of the first */
const winding = Array.from({ length: 900 }, (_, i) => i * 0.012).map((a) => [Math.cos(a) * 260 + Math.cos(a * 7) * 30, Math.sin(a) * 200]);
const roads = [winding, winding.slice(100, 300).map(([x, z]) => [x + 9, z + 4]), [winding[450], ...Array.from({ length: 150 }, (_, i) => [winding[450][0] - i * STEP, winding[450][1] + i * 0.4])]];
const all = roads.flat();
const starts = [0, roads[0].length, roads[0].length + roads[1].length, all.length];
const [xs, zs] = [0, 1].map((c) => Float32Array.from(all, (p) => p[c]));
const apart = Math.max(...roads.flatMap((r) => r.slice(1).map((p, i) => Math.hypot(p[0] - r[i][0], p[1] - r[i][1])))) + 0.01;
const make = () => new RoadPoints(xs, zs, starts, apart);
const spots = Array.from({ length: 3000 }, (_, i) => [((i * 131) % 997) - 500, ((i * 457) % 991) - 495]);
const off = (k: number, [x, z]: number[]) => (xs[k] - x) ** 2 + (zs[k] - z) ** 2;

it('has all the points near a spot, each road in stretches of its own', () => {
  const points = make();
  for (const s of spots.filter((_, i) => i % 30 === 0)) {
    const round = points.round(s[0], s[1]);
    const has = new Set<number>();
    for (let i = 0; i < round.length; i += 2) {
      expect(starts.slice(1).findIndex((n) => round[i] < n)).toBe(starts.slice(1).findIndex((n) => round[i + 1] - 1 < n));
      for (let k = round[i]; k < round[i + 1]; k++) has.add(k);
    }
    for (let k = 0; k < xs.length; k++) if (off(k, s) < ROUND_M ** 2) expect(has.has(k)).toBe(true);
  }
});

it('finds the nearest point, the first of those as near, whatever was asked before', () => {
  const nearest = (s: number[]) => all.reduce((best, _, k) => (off(k, s) < off(best, s) ? k : best), 0);
  const [there, back] = [make(), make()];
  const found = spots.map(([x, z]) => there.nearest(x, z));
  const again = [...spots].reverse().map(([x, z]) => back.nearest(x, z)).reverse();
  let near = 0;
  spots.forEach((s, i) => {
    const k = nearest(s);
    if (off(k, s) >= ROUND_M ** 2) return;
    near++;
    expect([found[i], again[i]]).toEqual([k, k]);
  });
  expect(near).toBeGreaterThan(1000);
  // where one road begins on another it's the first one's
  expect(there.nearest(winding[450][0], winding[450][1])).toBe(450);
});

it('has nothing where there is no road', () => {
  const points = make();
  expect(points.nearest(5000, 0)).toBe(-1);
  expect(points.round(-5000, 9000)).toHaveLength(0);
});
