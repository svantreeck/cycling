import { describe, expect, it } from 'vitest';
import { FIRST_ROLLERS } from '../rollers';
import { getRoute, ROUTE_DEFS, routeAt, type Route } from '../routes';
import { RIVER_BRIDGE_D, ROAD_IDS, VALLEY_LINE_M, worldRoads, type RoadId } from './roads';
import { legAt, nextTurn, roadAt, roundFacts, START_IDS, switchTurn, tripRoute, waysAt, type Trip } from './trip';

const { roads, exits } = worldRoads();
const trip = (start: Trip['start'], ...switched: number[]): Trip => ({ start, switched });

/** each place where two roads touch: an open one's start and its end */
const joins = ROAD_IDS.filter((id) => roads[id].into).flatMap((id) => {
  const { route, into } = roads[id];
  const exit = exits.find((e) => e.to === id)!;
  return [
    { name: `${exit.from} → ${id}`, a: routeAt(roads[exit.from].route, exit.d), b: routeAt(route, 0) },
    { name: `${id} → ${into!.road}`, a: routeAt(route, route.lengthM), b: routeAt(roads[into!.road].route, into!.d) },
  ];
});

describe('the roads of the world', () => {
  it.each(joins)('$name: the one carries on from the other, as high, as steep and the same way', ({ a, b }) => {
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.05);
    expect(Math.abs(a.y - b.y)).toBeLessThan(0.02);
    expect(a.dx * b.dx + a.dz * b.dz).toBeGreaterThan(0.9995);
    expect(Math.abs(a.grade - b.grade)).toBeLessThan(0.5);
  });

  it('has both roads as high as each other for as long as they share their pavement', () => {
    for (const id of ROAD_IDS) {
      const { route, into } = roads[id];
      if (!into) continue;
      const exit = exits.find((e) => e.to === id)!;
      for (const [other, d, end] of [[roads[exit.from].route, exit.d, false], [roads[into.road].route, into.d, true]] as const)
        for (let s = 0; s < 260; s += 5) {
          const p = routeAt(route, end ? route.lengthM - s : s);
          let [off, y] = [Infinity, 0];
          for (let on = s - 30; on <= s + 30; on += 0.5) {
            const q = routeAt(other, end ? d - on : d + on);
            const m = Math.hypot(p.x - q.x, p.z - q.z);
            if (m < off) [off, y] = [m, q.y];
          }
          if (off < 10) expect(Math.abs(p.y - y), `${id}, ${s} m from its ${end ? 'end' : 'start'}`).toBeLessThan(0.02);
        }
    }
  });

  it('keeps every road apart from the others, but where they meet', () => {
    const all = ROAD_IDS.map((id) => ({ id, route: roads[id].route }));
    const near: string[] = [];
    for (const [i, a] of all.entries())
      for (const b of all.slice(i + 1))
        for (let d = 0; d <= a.route.lengthM; d += 10) {
          const p = routeAt(a.route, d);
          if (joins.some((j) => Math.hypot(j.a.x - p.x, j.a.z - p.z) < 450)) continue;
          for (let k = 0; k < b.route.xs.length; k += 4) if (Math.hypot(b.route.xs[k] - p.x, b.route.zs[k] - p.z) < 70) near.push(`${a.id} ${d} and ${b.id} ${k * 2.5}`);
        }
    expect(near).toEqual([]);
  });

  it('never has one road cross another near a junction either', () => {
    const near = (r: Route, x: number, z: number) => {
      const out: number[][] = [];
      for (let i = 0; i + 1 < r.xs.length; i++) if (Math.hypot(r.xs[i] - x, r.zs[i] - z) < 340) out.push([r.xs[i], r.zs[i], r.xs[i + 1], r.zs[i + 1]]);
      return out;
    };
    const cut = (a: number[][], b: number[][], x: number, z: number) => {
      const side = (ax: number, az: number, bx: number, bz: number, px: number, pz: number) => (bx - ax) * (pz - az) - (bz - az) * (px - ax);
      return a.some(([ax, az, bx, bz]) => b.some(([cx, cz, dx, dz]) => {
        // clear of the spot where they join, where they touch
        if (Math.hypot(ax - x, az - z) < 12) return false;
        const s = [side(ax, az, bx, bz, cx, cz), side(ax, az, bx, bz, dx, dz), side(cx, cz, dx, dz, ax, az), side(cx, cz, dx, dz, bx, bz)];
        // the two run on top of one another by a junction, as good as exactly
        return s.every((v) => Math.abs(v) > 0.02) && s[0] * s[1] < 0 && s[2] * s[3] < 0;
      }));
    };
    for (const j of joins) {
      const pieces = ROAD_IDS.map((id) => near(roads[id].route, j.a.x, j.a.z));
      for (const [i, a] of ROAD_IDS.entries()) for (const [k, b] of ROAD_IDS.entries()) if (k > i) expect(cut(pieces[i], pieces[k], j.a.x, j.a.z), `${a} and ${b} at ${j.name}`).toBe(false);
    }
  });

  it('has all of the routes in it, as long and as hilly as they are', () => {
    for (const [road, land] of [['lake', 'lake'], ['mountain', 'emberwood'], ['valley', 'valley'], ['hills', 'rolling']] as const) {
      const [mine, own] = [roads[road].route, getRoute(land)];
      expect(Math.abs(mine.lengthM - own.lengthM)).toBeLessThan(5);
      // but for the hills on the way out of Silvermere
      const more = road === 'hills' ? FIRST_ROLLERS.reduce((sum, h) => sum + h.gainM, 0) : 0;
      expect(Math.abs((mine.ascentM - more) / own.ascentM - 1), road).toBeLessThan(0.06);
      expect(mine.segments.map((s) => s.name)).toEqual(own.segments.map((s) => s.name));
    }
  });

  it('rolls from Silvermere on, with level road for the first sprint', () => {
    const { ys, stepM } = roads.hills.route;
    const [sprint] = ROUTE_DEFS.rolling.segments;
    const at = (d: number) => ys[Math.round(d / stepM)];
    for (const { foot, top, dip, gainM } of FIRST_ROLLERS) {
      expect(at(top) - at(foot)).toBeGreaterThan(gainM * 0.8);
      expect(at(top) - at(dip)).toBeGreaterThan(gainM * 0.8);
      expect(dip).toBeLessThanOrEqual(sprint.startM - 40);
    }
    expect(Math.abs(at(sprint.endM) - at(sprint.startM))).toBeLessThan(1);
  });

  it('is gentle between them', () => {
    for (const id of ['lakeToMountain', 'mountainToValley', 'valleyToLake', 'lakeToValley', 'lakeToJade', 'jadeToLake'] as const) for (const g of roads[id].route.grades) expect(Math.abs(g), id).toBeLessThan(4);
  });

  it('goes gently over the bridge at the river, and is the lake’s own road everywhere else', () => {
    const [lake, own] = [roads.lake.route, getRoute('lake')];
    const y = (d: number) => routeAt(lake, d).y;
    const [foot, over, after] = [8260, RIVER_BRIDGE_D, 8520];
    expect(y(over) - y(foot)).toBeGreaterThan(1.5);
    expect(y(over) - y(after)).toBeGreaterThan(2.5);
    for (let d = foot; d < 8840; d += 2.5) {
      expect(Math.abs(routeAt(lake, d).grade), `at ${d} m`).toBeLessThan(3.5);
      // no sudden change under the wheels
      expect(Math.abs(routeAt(lake, d + 2.5).grade - routeAt(lake, d).grade), `at ${d} m`).toBeLessThan(0.4);
    }
    // the way down from the falls is sooner here
    for (let d = 0; d < lake.lengthM; d += 50) if (d < 7100 || d > 8880) expect(Math.abs(y(d) - routeAt(own, d).y), `at ${d} m`).toBeLessThan(0.02);
    for (const s of lake.segments) expect(s.endM < 8200 || s.startM > after, s.name).toBe(true);
  });

  it('has no way off or on in the middle of a climb or a sprint', () => {
    const at: [RoadId, number][] = [...exits.map((e): [RoadId, number] => [e.from, e.d]), ...ROAD_IDS.flatMap((id): [RoadId, number][] => (roads[id].into ? [[roads[id].into!.road, roads[id].into!.d]] : []))];
    for (const [road, d] of at) for (const s of roads[road].route.segments) expect(d < s.startM - 60 || d > s.endM + 60, `${road} ${d}: ${s.name}`).toBe(true);
  });
});

describe('a trip', () => {
  const rounds = (t: Trip, m = 60_000) => tripRoute(t).legs.filter((l) => l.at < m).map((l) => l.road).filter((r, i, all) => r !== all[i - 1]);

  it('goes round and round when nobody chooses anything', () => {
    expect(rounds(trip('town'))).toEqual(['lake']);
    expect(rounds(trip('mountain'))).toEqual(['mountain']);
    expect(rounds(trip('valley'))).toEqual(['valley']);
    expect(rounds(trip('jade'))).toEqual(['jade']);
    expect(rounds(trip('hills'), 22_000)).toEqual(['hills', 'lake', 'hills', 'lake']);
  });

  it('is one road without a gap or a step in it, whichever way it goes', () => {
    for (const start of START_IDS)
      for (const switched of [[], [0], [1], [0, 1], [2], [1, 2, 4], [0, 2, 3, 5], [3]]) {
        const r = tripRoute(trip(start, ...switched));
        for (let i = 1; i < r.xs.length; i++) {
          const gap = Math.hypot(r.xs[i] - r.xs[i - 1], r.zs[i] - r.zs[i - 1]);
          if (gap < 2.3 || gap > 2.55) throw new Error(`${start} ${switched} at ${i * 2.5}: ${gap}`);
          if (Math.abs(r.ys[i] - r.ys[i - 1]) > 0.3) throw new Error(`${start} ${switched}: step at ${i * 2.5}`);
        }
      }
  });

  it('is on the road it says it is on', () => {
    const r = tripRoute(trip('town', 1, 2));
    for (let d = 0; d < r.lengthM; d += 37) {
      const at = roadAt(r, d);
      const [p, q] = [routeAt(r, d), routeAt(roads[at.road].route, at.d)];
      expect(Math.hypot(p.x - q.x, p.z - q.z), `${d}`).toBeLessThan(0.1);
      expect(Math.abs(p.y - q.y)).toBeLessThan(0.05);
    }
    expect(Math.hypot(routeAt(r, -100).x - routeAt(roads.lake.route, -100).x)).toBeLessThan(0.1);
  });

  it('can visit all five lands in one go', () => {
    // stay by the lake at the hills' road, over to Jadewater and back, up to the mountain, down to the valley, back to the lake
    const t = [1, 2, 3, 4, 5].reduce(switchTurn, trip('town'));
    expect(rounds(t).slice(0, 11)).toEqual(['lake', 'lakeToJade', 'jade', 'jadeToLake', 'lake', 'lakeToMountain', 'mountain', 'mountainToValley', 'valley', 'valleyToLake', 'lake']);
    const r = tripRoute(t);
    const town = r.turns.find((x) => x.nth > 5 && x.exit.to === 'hills')!;
    const hills = tripRoute(switchTurn(t, town.nth));
    expect(legAt(hills, town.at + 10)).toMatchObject({ road: 'hills', round: 'hills' });
  });

  it('keeps what was ridden when it goes another way, and forgets choices further on', () => {
    const [a, b] = [trip('town', 1), switchTurn(trip('town', 1, 2), 1)];
    expect(b.switched).toEqual([]);
    const at = tripRoute(a).turns[1].at;
    const [r, q] = [tripRoute(a), tripRoute(b)];
    for (let d = 0; d < at; d += 100) expect(routeAt(r, d).x).toBe(routeAt(q, d).x);
    expect(routeAt(r, at + 300).x).not.toBeCloseTo(routeAt(q, at + 300).x, 0);
  });

  it('counts a lap from a start line round to the same one', () => {
    const lake = tripRoute(trip('town'));
    expect(lake.laps!.slice(0, 2).map((l) => [l.startM, l.endM])).toEqual([[0, roads.lake.route.lengthM], [roads.lake.route.lengthM, roads.lake.route.lengthM * 2]]);
    // round by the hills there are two lines, the station's and the town's, and laps from both
    const hills = tripRoute(trip('hills'));
    const { lengthM } = roundFacts('hills');
    const [first, second, third] = hills.laps!;
    expect(first).toMatchObject({ startM: 0, id: roads.hills.route.lap.id });
    expect(first.endM).toBeCloseTo(lengthM, 0);
    expect(roadAt(hills, second.startM)).toEqual({ road: 'lake', d: 0 });
    expect(second.endM - second.startM).toBeCloseTo(lengthM, 0);
    expect(third.startM).toBe(first.endM);
    expect(hills.lines!.slice(0, 4)).toEqual([first.startM, second.startM, first.endM, second.endM]);
    // the valley's line isn't where its road begins
    const valley = tripRoute(trip('valley'));
    expect(valley.lines!.slice(0, 3)).toEqual([0, 10_000, 20_000]);
    expect(valley.laps!.slice(0, 2).map((l) => [l.startM, l.endM])).toEqual([[0, 10_000], [10_000, 20_000]]);
    expect(roadAt(valley, 10_000)).toEqual({ road: 'valley', d: VALLEY_LINE_M });
    // up the mountain halfway round: no lap of the lake
    const away = tripRoute(trip('town', 2));
    expect(away.laps![0].id).toBe(roads.mountain.route.lap.id);
  });

  it('leaves time between the end of the last sprint, the line, and the way off to the hills', () => {
    const r = tripRoute(trip('town'));
    const sprint = r.segments.filter((s) => s.kind === 'sprint')[1];
    const off = r.turns.find((t) => t.at > sprint.endM)!;
    expect(off.exit.to).toBe('hills');
    // at 45 km/h it's announced 250 m before
    expect(off.at - 250 - sprint.endM).toBeGreaterThan(500);
  });

  it('meets the climb again on every lap, under the same name', () => {
    const climbs = tripRoute(trip('mountain')).segments.filter((s) => s.kind === 'climb');
    expect(climbs.length).toBeGreaterThan(1);
    expect(new Set(climbs.map((s) => s.id)).size).toBe(1);
    expect(climbs[1].startM - climbs[0].startM).toBeCloseTo(roads.mountain.route.lengthM, 3);
    expect(climbs[0].id).not.toBe(getRoute('emberwood').segments[0].id);
  });

  it('goes on however far someone rides', () => {
    const t = trip('valley');
    const [near, far] = [tripRoute(t), tripRoute(t, 95_000)];
    expect(far.lengthM).toBeGreaterThan(115_000);
    expect(routeAt(far, 5000).x).toBe(routeAt(near, 5000).x);
  });

  it('says what the two ways are', () => {
    const r = tripRoute(trip('town'));
    const top = r.turns.find((t) => t.exit.to === 'lakeToMountain')!;
    expect(nextTurn(r, top.at - 10)).toBe(top);
    const { stay, off } = waysAt(r, top);
    expect(stay).toMatchObject({ name: 'Silvermere', side: 0 });
    expect(off).toMatchObject({ name: 'Emberpeak', side: -1 });
    expect(off.climbM).toBeGreaterThan(stay.climbM);
    // going round by the hills you turn off to stay on your way, and go straight on to leave it
    const hills = tripRoute(trip('hills'));
    const town = hills.turns.find((t) => t.usually)!;
    expect(town.takes).toBe(true);
    expect(waysAt(hills, town)).toMatchObject({ stay: { name: 'Hollowbrook', side: -1 }, off: { name: 'Silvermere', side: 0 } });
  });
});
