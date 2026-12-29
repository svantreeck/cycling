import { routeAt, type Route } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { DASH, middleLine, onTop, pointsAlong, warps } from './roadSurface';

const { lake, valley } = worldRoads().roads;

it('takes a long line round every point of the road, and a short one only where that gets steeper', () => {
  // the first corner in town, which is level
  expect(pointsAlong(lake.route, 141, 152)).toEqual([141, 142.5, 145, 147.5, 150, 152]);
  expect(pointsAlong(lake.route, 141, 146, true)).toEqual([141, 146]);
  // no point twice
  expect(pointsAlong(lake.route, 142.5, 147.5)).toEqual([142.5, 145, 147.5]);
});

it('keeps a short line on the road: no more than 4 mm off it anywhere', () => {
  let most = 0;
  for (const { route } of Object.values(worldRoads().roads))
    for (let d = 12; d < route.lengthM - 12; d += 12) {
      const ds = pointsAlong(route, d, d + 5, true);
      for (let i = 1; i < ds.length; i++) {
        const [a, b] = [ds[i - 1], ds[i]].map((at) => routeAt(route, at).y);
        for (const k of [0.25, 0.5, 0.75]) most = Math.max(most, Math.abs(a + (b - a) * k - routeAt(route, ds[i - 1] + (ds[i] - ds[i - 1]) * k).y));
      }
    }
  expect(most).toBeLessThan(0.004);
});

it('takes the line down the middle round a bend in a smooth curve, and straight on where the road is', () => {
  /** its points, in the world */
  const placed = (route: Route, from: number) =>
    middleLine(route, from, from + DASH.long).map(({ d, l }) => {
      const { x, z, dx, dz } = routeAt(route, d);
      return { x: x - dz * l, z: z + dx * l };
    });
  // a hairpin of 14 m, to the right
  const angles = Array.from({ length: 16 }, (_, i) => (i * 2.5) / 14);
  const flat = new Float32Array(16);
  const hairpin = { ...lake.route, open: true, stepM: 2.5, lengthM: 37.5, xs: Float32Array.from(angles, (a) => 14 * Math.sin(a)), zs: Float32Array.from(angles, (a) => 14 - 14 * Math.cos(a)), ys: flat, grades: flat };
  for (const from of [5, 11, 23.4]) for (const { x, z } of placed(hairpin, from)) expect(Math.abs(Math.hypot(x, z - 14) - 14)).toBeLessThan(0.004);
  expect(middleLine(lake.route, 300, 305)).toEqual([{ d: 300, l: 0 }, { d: 305, l: 0 }]);
  // nowhere does it turn by more than five degrees at once
  let most = 0;
  for (const { route } of Object.values(worldRoads().roads))
    for (let d = 12; d < route.lengthM - 12; d += DASH.every) {
      const line = placed(route, d);
      const ways = line.slice(1).map((p, i) => Math.atan2(p.z - line[i].z, p.x - line[i].x));
      for (let i = 1; i < ways.length; i++) most = Math.max(most, Math.abs(Math.sin(ways[i] - ways[i - 1])));
    }
  expect(most).toBeLessThan(0.087);
});

it('is in two halves where it turns uphill, and nowhere on a flat or a straight road', () => {
  const pieces = (from: number, to: number, route = lake.route) => Array.from({ length: Math.round((to - from) / 2.5) }, (_, i) => warps(route, from + i * 2.5, from + (i + 1) * 2.5, 7)).filter(Boolean).length;
  // the turns above the lake
  expect(pieces(5400, 5440)).toBeGreaterThan(8);
  expect(pieces(100, 500)).toBe(0);
  expect(pieces(0, 9990, valley.route)).toBe(0);
});

it('draws paint nearer by a small part of a pixel, or it would show through the trees between you and a road seen edge-on', () => {
  const { polygonOffsetFactor, polygonOffsetUnits } = onTop(3);
  expect(-polygonOffsetFactor).toBeGreaterThan(0);
  expect(-polygonOffsetFactor).toBeLessThan(0.3);
  // WebGPU takes whole numbers only
  expect(Number.isInteger(polygonOffsetUnits)).toBe(true);
});
