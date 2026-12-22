import { getRoute, ROUTE_IDS } from '../game/routes';
import { gatesFor } from './signs';

describe.each(ROUTE_IDS)('%s', (id) => {
  const route = getRoute(id);
  const gates = gatesFor(route);

  it('has a gate at the start line and at both ends of every climb and sprint', () => {
    expect(gates.map((g) => g.d).sort((a, b) => a - b)).toEqual([0, ...route.segments.flatMap((s) => [s.startM, s.endM])].sort((a, b) => a - b));
    expect(gates.filter((g) => g.kind === 'lap').map((g) => g.d)).toEqual([0]);
  });

  it('says what each climb or sprint is called at both ends', () => {
    for (const s of route.segments)
      for (const d of [s.startM, s.endM]) {
        const g = gates.find((x) => x.d === d)!;
        expect(`${g.title} ${g.sub}`).toContain(s.name);
      }
  });
});

it('gives the length and gradient at the foot of a climb, and the height at the top', () => {
  const [foot, top] = gatesFor(getRoute('emberwood')).filter((g) => g.kind === 'climb' || g.kind === 'summit');
  expect(foot).toMatchObject({ title: 'Emberpeak' });
  expect(foot.sub).toMatch(/^3\.5 km at \d\.\d%$/);
  expect(top.sub).toMatch(/^Emberpeak · \d+ m$/);
});
