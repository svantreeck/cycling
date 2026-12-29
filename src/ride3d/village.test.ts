import { frontDoor } from './houses';
import { LOCALS } from './locals';
import { rounded, type Point } from './pathPlan';
import { GARDEN, homesOf, LAMPS, lanesOf, WELL, type Home } from './village';

/** the street from the road, and some of the villages there could be, with gardens and with porches */
const STREET: Point[] = Array.from({ length: 60 }, (_, i) => ({ x: 0, z: 40 - i * 0.5 }));
const VILLAGES = Array.from({ length: 40 }, (_, i) => ({ seed: 1000 + i * 7919, gardens: i % 2 === 0 }));
const LANE_HALF = 0.8;
const BEND = 1.5;
const DOORSTEP = 0.9;
const PORCH = 1.9;

/** where a spot is as seen from a home: to its right, and out from its middle toward its front */
const from = ({ x, z, ry }: Home, p: Point) => ({ l: (p.x - x) * Math.cos(ry) - (p.z - z) * Math.sin(ry), out: (p.x - x) * Math.sin(ry) + (p.z - z) * Math.cos(ry) });
/** how far a spot is outside a home and its garden, less than 0 in it */
const outside = (home: Home, p: Point, front: number) => {
  const { l, out } = from(home, p);
  const [dl, dout] = [Math.abs(l) - home.w / 2 - 0.4, Math.max(-home.d / 2 - out, out - home.d / 2 - front)];
  return Math.max(dl, dout) < 0 ? Math.max(dl, dout) : Math.hypot(Math.max(dl, 0), Math.max(dout, 0));
};
/** spots along the edge of a home and its garden */
const edge = ({ x, z, ry, w, d }: Home) =>
  Array.from({ length: 80 }, (_, i): Point => {
    const [side, t] = [i % 4, (Math.floor(i / 4) / 19) * 2 - 1];
    const [half, back, front] = [w / 2 + 0.4, -d / 2 - 0.4, d / 2 + GARDEN];
    const [l, out] = side < 2 ? [t * half, side ? back : front] : [side === 2 ? half : -half, back + ((t + 1) / 2) * (front - back)];
    return { x: x + l * Math.cos(ry) + out * Math.sin(ry), z: z - l * Math.sin(ry) + out * Math.cos(ry) };
  });

describe("a village's homes", () => {
  it('look at the green more than at the road, all but one, and no two alike', () => {
    for (const { seed } of VILLAGES) {
      const homes = homesOf(seed);
      const atRoad = homes.filter((home) => Math.cos(home.ry) > Math.cos(Math.atan2(WELL.x - home.x, WELL.z - home.z) - home.ry));
      expect(atRoad.filter(({ z }) => z > 0)).toHaveLength(1);
      expect(new Set(homes.map(({ ry }) => Math.abs(ry).toFixed(3))).size).toBe(homes.length);
    }
  });

  it('and their gardens leave room for each other, the church, the lamps and the people', () => {
    const people = LOCALS.village!.flatMap(({ x, z, to = [x, z] }) => [0, 0.25, 0.5, 0.75, 1].map((t): Point => ({ x: x + (to[0] - x) * t, z: z + (to[1] - z) * t })));
    for (const { seed } of VILLAGES) {
      const homes = homesOf(seed);
      for (const home of homes) {
        for (const p of edge(home)) {
          for (const other of homes) if (other !== home) expect(outside(other, p, GARDEN)).toBeGreaterThan(1.5);
          expect(Math.abs(p.x) < 5 && p.z < 1.5).toBe(false);
        }
        for (const [x, z] of LAMPS) expect(outside(home, { x, z }, GARDEN)).toBeGreaterThan(0.4);
        for (const p of people) expect(outside(home, p, GARDEN)).toBeGreaterThan(0.6);
      }
    }
  });
});

describe("a village's lanes", () => {
  it('lead to the doorstep or the porch of every home, and straight in through the gate', () => {
    for (const { seed, gardens } of VILLAGES) {
      const homes = homesOf(seed);
      const lanes = lanesOf(homes, STREET, gardens).map(({ corners }) => rounded(corners, BEND).line);
      for (const home of homes) {
        const [door, step] = [frontDoor(home.w), home.d / 2 + (gardens ? DOORSTEP : PORCH)];
        const to = lanes.filter((line) => {
          const { l, out } = from(home, line[line.length - 1]);
          return Math.abs(l - door) < 0.01 && out < step && out > step - 0.1;
        });
        expect(to).toHaveLength(1);
        for (const p of to[0]) if (outside(home, p, gardens ? GARDEN : PORCH) < 0) expect(Math.abs(from(home, p).l - door)).toBeLessThan(0.05);
      }
    }
  });

  it('go through no home, garden, church, well or lamp post, but in at the gate', () => {
    for (const { seed, gardens } of VILLAGES) {
      const homes = homesOf(seed);
      for (const p of lanesOf(homes, STREET, gardens).flatMap(({ corners }) => rounded(corners, BEND).line)) {
        for (const home of homes) if (Math.abs(from(home, p).l - frontDoor(home.w)) > 0.05) expect(outside(home, p, gardens ? GARDEN : PORCH)).toBeGreaterThan(0.4);
        expect(Math.hypot(p.x - WELL.x, p.z - WELL.z)).toBeGreaterThan(WELL.round);
        expect(Math.abs(p.x) < 4.6 + LANE_HALF && p.z < 1).toBe(false);
        for (const [x, z] of LAMPS) expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(LANE_HALF);
      }
    }
  });

  it('come from the well, from the street, or from another lane', () => {
    const lanes = lanesOf(homesOf(1000), STREET, true).map(({ corners }) => corners);
    const off = (p: Point) => Math.min(Math.hypot(p.x - WELL.x, p.z - WELL.z) - WELL.round, Math.abs(p.x), ...lanes.flatMap((o) => (o[0] === p ? [] : rounded(o, BEND).line.map((q) => Math.hypot(q.x - p.x, q.z - p.z)))));
    for (const [start] of lanes) expect(off(start)).toBeLessThan(1.2);
  });
});
