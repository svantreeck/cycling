import { getRoute, routeAt, type Route } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { leanAt, MOST_LEAN } from './lean';

const deg = (a: number) => (a * 180) / Math.PI;
const { lake, mountain } = worldRoads().roads;
/** the furthest anyone leans over between two places, at that speed (degrees), as a whole number */
const most = (route: Route, from: number, to: number, mps: number) => Math.round(Math.max(...Array.from({ length: Math.round(to - from) }, (_, i) => Math.abs(deg(leanAt(route, from + i, mps))))));

it('leans into the corners in town, one way and the other, and stands up again between them', () => {
  // a left, and three rights round the square
  expect(deg(leanAt(lake.route, 148, 8))).toBeLessThan(-12);
  for (const d of [192, 288, 382]) expect(deg(leanAt(lake.route, d, 8))).toBeGreaterThan(12);
  for (const d of [90, 240, 330]) expect(Math.abs(deg(leanAt(lake.route, d, 8)))).toBeLessThan(0.5);
});

it('shows in a switchback at the speed of a climb, and is slight in a wide bend', () => {
  const [bend, wide] = [7455, getRoute('valley')];
  expect(most(mountain.route, bend - 10, bend + 10, 4)).toBeGreaterThanOrEqual(9);
  expect(most(mountain.route, bend - 10, bend + 10, 2)).toBeLessThan(9);
  expect(most(wide, 0, wide.lengthM, 9)).toBeLessThan(4);
});

it('never goes over far, stands up when you do, and takes its time to roll over', () => {
  let fastest = 0;
  // through the town, up the turns above the lake, and round the mountain's
  for (const [{ route }, from] of [[lake, 100], [lake, 5150], [mountain, 4080], [mountain, 6920]] as const) {
    for (const mps of [3, 9, 13, 25]) {
      for (let d = from, was = leanAt(route, d, mps); d < from + 420; d += mps / 60) {
        const is = leanAt(route, d + mps / 60, mps);
        expect(Math.abs(is)).toBeLessThan(MOST_LEAN);
        if (mps < 20) fastest = Math.max(fastest, Math.abs(deg(is - was)) * 60);
        was = is;
      }
    }
    expect(leanAt(route, from + 48, 0)).toBeCloseTo(0, 6);
  }
  // degrees a second, at up to 30 mph
  expect(fastest).toBeLessThan(50);
});

it('is worked out from the road, so it is the same however you got there', () => {
  const at = routeAt(lake.route, 192);
  expect(at.dx ** 2 + at.dz ** 2).toBeCloseTo(1, 6);
  expect(leanAt(lake.route, 192, 8)).toBe(leanAt(lake.route, 192, 8));
  // on the next lap too
  expect(leanAt(lake.route, 192 + lake.route.lengthM, 8)).toBeCloseTo(leanAt(lake.route, 192, 8), 6);
});
