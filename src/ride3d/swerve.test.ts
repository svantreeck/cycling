import { describe, expect, it } from 'vitest';
import { routeAt } from '../game/routes';
import { START_IDS, switchTurn, tripRoute, type Trip, type TripRoute } from '../game/world/trip';
import { Swerve } from './swerve';

const trips = START_IDS.map((start): Trip => ({ start, switched: [] }));
const all = [...new Map(trips.flatMap((trip) => tripRoute(trip).turns.filter((t) => t.at < 30_000).map((turn) => [turn.exit.to, { trip, turn }]))).values()];
const spot = (r: TripRoute, { d, l }: { d: number; l: number }) => {
  const p = routeAt(r, d);
  return { x: p.x - p.dz * l, z: p.z + p.dx * l };
};
const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('choosing the other way at the last moment', () => {
  it.each(all.map((x) => [x.turn.exit.to, x] as const))('takes you over to it as you ride on: %s', (_, { trip, turn }) => {
    const [was, now] = [tripRoute(trip), tripRoute(switchTurn(trip, turn.nth))];
    for (const d of [turn.at - 40, turn.at + 5, turn.parts - 8, turn.parts - 0.5]) {
      const s = new Swerve();
      s.change(was, now, d);
      // you're where you were, and then never jump to one side
      expect(apart(spot(now, s.at(d)), routeAt(was, d))).toBeLessThan(0.05);
      for (let on = d; on < d + 20; on += 0.5) {
        expect(Math.abs(s.at(on + 0.5).l - s.at(on).l)).toBeLessThan(0.23);
        expect(Math.abs(s.at(on + 0.5).d - s.at(on).d - 0.5)).toBeLessThan(0.06);
        expect(s.at(on + 0.25).veer).toBeCloseTo((s.at(on + 0.5).l - s.at(on).l) / 0.5, 1);
      }
      // on the new road before there's grass between the two
      expect(s.at(Math.max(turn.forks, d + 14)).l).toBeCloseTo(0, 5);
    }
  });

  it('can be changed back halfway', () => {
    const { trip, turn } = all.find((x) => x.turn.exit.to === 'lakeToMountain')!;
    const [a, b] = [tripRoute(trip), tripRoute(switchTurn(trip, turn.nth))];
    const s = new Swerve();
    const d = turn.parts - 6;
    s.change(a, b, d);
    const half = spot(b, s.at(d + 5));
    s.change(b, a, d + 5);
    expect(apart(spot(a, s.at(d + 5)), half)).toBeLessThan(0.05);
    expect(Math.abs(s.at(d + 5).l)).toBeGreaterThan(0.3);
  });

  it('leaves you be when the road is only laid out further, or somewhere else altogether', () => {
    const trip = trips[0];
    const s = new Swerve();
    s.change(tripRoute(trip), tripRoute({ ...trip }), 500);
    expect(s.at(501)).toMatchObject({ d: expect.closeTo(501, 6), l: expect.closeTo(0, 6) });
    s.change(tripRoute(trip), tripRoute(trips[1]), 0);
    expect(s.at(1)).toMatchObject({ d: 1, l: 0 });
  });
});
