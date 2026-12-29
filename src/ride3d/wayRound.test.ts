import { getRoute, routeAt } from '../game/routes';
import { nearestAlong } from './pathPlan';
import { finish } from './steps';
import { planTracks, type Country, type Remote } from './wayRound';

const route = getRoute('valley');
const D = 3000;
const tracksTo = (remotes: Remote[], land: Country) => finish(planTracks(route, remotes, land));
/** the spot `l` meters right of the road at d */
const beside = (d: number, l: number) => {
  const p = routeAt(route, d);
  return { x: p.x - p.dz * l, z: p.z + p.dx * l, dx: p.dz, dz: -p.dx };
};
const farmAt = (d: number, l: number): Remote => {
  const { x, z, dx, dz } = beside(d, l);
  return { x, z, r: 20, d, door: { x: x + dx * 10, z: z + dz * 10, dx, dz, paving: 'track' } };
};
/** level land with a river that runs 40 m right of the road as far as `until`, and what's in the way besides */
const country = (until: number, more: Partial<Country> = {}): Country => ({
  open: (x, z) => {
    const { d, l } = nearestAlong(route, x, z, D);
    return d > until || Math.abs(l - 40) > 10;
  },
  comesOut: () => true,
  offRoad: (x, z) => Math.abs(nearestAlong(route, x, z, D).l),
  heightAt: () => 0,
  ...more,
});

describe('a track round what is in the way', () => {
  it('leaves the road past the end of it, and comes in by the door', () => {
    const farm = farmAt(D, 90);
    const land = country(D + 200);
    const [track, ...rest] = tracksTo([farm], land);
    expect(rest).toEqual([]);
    expect(track.paving).toBe('track');
    expect(track.d).toBeGreaterThan(D + 200);
    expect(track.d).toBeLessThan(D + 230);
    const { line } = track;
    for (const p of line) expect(land.open(p.x, p.z, farm)).toBe(true);
    const [start, end] = [line[0], line[line.length - 1]];
    expect(nearestAlong(route, start.x, start.z, track.d).l).toBeCloseTo(3.9, 0);
    expect(Math.hypot(end.x - farm.door.x, end.z - farm.door.z)).toBeLessThan(0.1);
    expect(end.dx * farm.door.dx + end.dz * farm.door.dz).toBeLessThan(-0.95);
  });

  it('is there only if there is a way that is not too long', () => {
    expect(tracksTo([farmAt(D, 90)], country(D + 1500))).toEqual([]);
    expect(tracksTo([farmAt(D, 90)], country(D + 200, { comesOut: () => false }))).toEqual([]);
    // one that's only there to be looked at from afar
    expect(tracksTo([farmAt(D, 400)], country(0))).toEqual([]);
  });

  it('goes up no steep slope', () => {
    // a bank across the way, that comes down to nothing further from the road
    const bank = (x: number, z: number) => {
      const { d, l } = nearestAlong(route, x, z, D);
      return Math.max(0, 12 - Math.abs(d - D - 100)) * Math.min(1, Math.max(0, (170 - l) / 40));
    };
    const [track] = tracksTo([farmAt(D, 90)], country(D + 200, { heightAt: bank }));
    for (let i = 8; i < track.line.length; i++) {
      const [a, b] = [track.line[i - 8], track.line[i]];
      expect(Math.abs(bank(b.x, b.z) - bank(a.x, a.z)) / (8 * track.stepM)).toBeLessThan(0.3);
    }
    expect(Math.max(...track.line.map((p) => nearestAlong(route, p.x, p.z, D).l))).toBeGreaterThan(140);
  });

  it("joins another's on the way", () => {
    const tracks = tracksTo([farmAt(D - 250, 90), farmAt(D, 90)], country(D + 200));
    expect(tracks.map((t) => !!t.inner)).toEqual([false, true]);
    const [{ line: first }, { line: joined }] = tracks;
    expect(Math.min(...first.map((p) => Math.hypot(p.x - joined[0].x, p.z - joined[0].z)))).toBeLessThan(0.1);
  });

  it("changes into the door's own paving by it", () => {
    const farm = farmAt(D, 90);
    const mill = { ...farm, door: { ...farm.door, paving: 'cobbles' as const, x: farm.x + farm.door.dx * 5, z: farm.z + farm.door.dz * 5 } };
    const [track, cobbles] = tracksTo([mill], country(D + 200));
    expect([track.paving, cobbles.paving]).toEqual(['track', 'cobbles']);
    const [end, start] = [track.line[track.line.length - 1], cobbles.line[0]];
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(0.1);
  });
});
