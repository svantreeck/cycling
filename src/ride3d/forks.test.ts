import { describe, expect, it } from 'vitest';
import { routeAt } from '../game/routes';
import { ROAD_IDS, worldRoads } from '../game/world/roads';
import { forks, NOSE_M, onFork, type Arm } from './forks';
import { nearestAlong } from './pathPlan';
import { EDGE_LINE, ROAD_HALF } from './roadSurface';

interface At {
  x: number;
  z: number;
}
const { roads, exits } = worldRoads();
const nameOf = ({ route }: Arm) => ROAD_IDS.find((id) => roads[id].route === route)!;
const apart = (a: At, b: At) => Math.hypot(a.x - b.x, a.z - b.z);
/** how far a spot is from the middle of a road, on the side the other is on */
const outBy = ({ route, sgn, nose }: Arm, { x, z }: At) => nearestAlong(route, x, z, nose).l * sgn;

it('knows every place where a road leaves another or joins one, but round a corner', () => {
  expect(forks()).toHaveLength(exits.filter((e) => !e.corner).length + ROAD_IDS.filter((id) => roads[id].into).length);
});

describe.each(forks().map((f) => ({ f, name: `${nameOf(f.arms[0])} and ${nameOf(f.arms[1])}` })))('$name', ({ f: { arms, ribs, nose, stripes, longM }, f }) => {
  it('are paved from where their edges part up to a round nose of grass', () => {
    const [own, main] = ribs;
    expect(own).toHaveLength(main.length);
    // from a point
    expect(apart(own[0].from, main[0].from)).toBeLessThan(0.2);
    own.forEach((rib, i) => {
      for (const [k, r] of [rib, main[i]].entries()) {
        // from just under the road's own edge
        expect(outBy(arms[k], r.from)).toBeCloseTo(ROAD_HALF - 0.07, 1);
        if (r.atGrass) expect(apart(r.to, nose)).toBeCloseTo(NOSE_M, 5);
        // the two halves meet in the middle
        else expect(outBy(arms[1 - k], r.to)).toBeCloseTo(outBy(arms[k], r.to), 1);
      }
      if (!rib.atGrass) expect(apart(rib.to, main[i].to)).toBeLessThan(0.01);
    });
    // which ends where it touches both roads
    for (const [k, r] of [own.at(-1)!, main.at(-1)!].entries()) expect(outBy(arms[k], r.to)).toBeCloseTo(ROAD_HALF, 1);
  });

  it('have chevrons between their lines, with the point toward whoever comes', () => {
    for (const { sides } of stripes)
      for (const side of sides) {
        const [point, end] = [side[0], side.at(-1)!];
        const { dx, dz } = routeAt(arms[0].route, arms[0].nose);
        expect((end.x - point.x) * dx + (end.z - point.z) * dz).toBeGreaterThan(0);
        for (const p of side) for (const arm of arms) expect(outBy(arm, p)).toBeGreaterThan(EDGE_LINE[1] - 0.05);
      }
  });

  it('have no grass on that pavement', () => {
    const [tip] = ribs[0];
    const at = (m: number) => ({ x: nose.x + ((tip.to.x - nose.x) * m) / longM, z: nose.z + ((tip.to.z - nose.z) * m) / longM });
    for (let m = NOSE_M + 0.1; m < longM - 0.1; m += 0.5) expect(onFork(f, at(m).x, at(m).z)).toBe(true);
    for (const m of [0, NOSE_M - 0.3, longM + 1]) expect(onFork(f, at(m).x, at(m).z)).toBe(false);
  });
});
