import { getRoute, routeAt } from '../game/routes';
import { bareness, evergreen, LEAVES_TO, snowiness, treeHeight, treeShare } from './looks';

describe('up Emberpeak', () => {
  const route = getRoute('emberwood');
  const climb = route.segments.find((s) => s.kind === 'climb')!;
  const up = (d: number) => (routeAt(route, d).y - route.minY) / (route.maxY - route.minY);

  it('starts in plain autumn forest', () => {
    const at = up(climb.startM);
    expect([evergreen(at), bareness(at), snowiness(at)]).toEqual([0, 0, 0]);
    expect([treeShare(at), treeHeight(at)]).toEqual([1, 1]);
    expect(at).toBeLessThan(LEAVES_TO);
  });

  it('turns to evergreens, then bare ground, then snow', () => {
    // how far up each is half way in
    const half = (f: (u: number) => number) => Array.from({ length: 101 }, (_, i) => i / 100).find((u) => f(u) >= 0.5)!;
    expect(half(evergreen)).toBeLessThan(half(bareness));
    expect(half(bareness)).toBeLessThan(half(snowiness));
  });

  it('ends in snow, with a few small trees left', () => {
    const at = up(climb.endM);
    expect(snowiness(at)).toBeGreaterThan(0.9);
    expect(treeShare(at)).toBeGreaterThan(0.2);
    expect(treeShare(at)).toBeLessThan(0.4);
    expect(at).toBeGreaterThan(LEAVES_TO);
  });

  it('is clear of snow all along the rest of the loop', () => {
    // the snow lies near the summit only: on the last of the climb, and past the village on the first of the descent
    for (let d = 0; d < route.lengthM; d += 50) if (snowiness(up(d)) > 0) expect(Math.abs(d - climb.endM), `snow at ${d} m`).toBeLessThan(2200);
  });
});
