import { routeAt } from '../game/routes';
import { tripRoute } from '../game/world/trip';
import { landsOf } from './lands';
import { lakeFor } from './lake/land';
import { Near } from './near';
import { Place, type PlaceOpts } from './place';
import { RUN_L, type RoadsidePlan } from './roadsidePlan';
import { finish } from './steps';
import { canopy } from './trees';
import { GRID_HIGH_M } from './world';

// pictures are painted on a canvas: one that takes any call will do here
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

/** the trees along every road of the world, in the order they're planted, and spots all along the fences and hedges beside them */
function plantAll() {
  const { along, grid } = finish(landsOf(tripRoute({ start: 'town', switched: [] }), GRID_HIGH_M));
  const heights = along.find((a) => a.id === 'mountain')!.route;
  const places: Place[] = [];
  for (const a of along) {
    const others = along.filter((o) => o !== a).flatMap((o) => o.plan);
    // what the trees don't look at is left out
    const place = new Place({ ...a, others, grid, heights, low: false, show: () => {} } as unknown as PlaceOpts);
    finish(place.buildTrees(() => places.flatMap((before) => before.trees)));
    places.push(place);
  }
  const fences = places.flatMap((place) =>
    (place as unknown as { alongRoad: RoadsidePlan }).alongRoad.runs.flatMap(({ from, to, side }) =>
      Array.from({ length: Math.floor((to - from) / 0.5) }, (_, i) => {
        const { x, z, dx, dz } = routeAt(place.o.route, from + i * 0.5);
        return { x: x - dz * side * RUN_L, z: z + dx * side * RUN_L };
      }),
    ),
  );
  return { trees: places.flatMap(({ trees }, i) => trees.map((t) => ({ ...t, road: along[i].id!, reach: canopy(t.kind, t.h, t.girth) }))), fences, lakeRoad: along.find((a) => a.id === 'lake')!.route };
}

const planted = plantAll();

/** no two trees' reaches, and the gap between them, are more than this together (m) */
const TOGETHER_M = 16;

it('bamboo and other trees keep clear of each other everywhere, also where two roads meet, and yet the roads to Jadewater have some', () => {
  const { trees, fences } = planted;
  const others = new Near(() => TOGETHER_M, trees.filter((t) => t.kind !== 'bamboo'), 16);
  const bamboo = trees.filter((t) => t.kind === 'bamboo');
  const tooNear = bamboo.flatMap((b) => others.at(b.x, b.z).filter((t) => Math.hypot(t.x - b.x, t.z - b.z) - t.reach - b.reach < 1).map((t) => `${b.road}'s in a ${t.kind} of ${t.road}`));
  expect(tooNear).toEqual([]);
  // nor do its stems come up through a fence or a hedge
  const beside = new Near(() => 3, fences, 8);
  const through = bamboo.filter((b) => beside.at(b.x, b.z).some((f) => Math.hypot(f.x - b.x, f.z - b.z) < b.reach * 0.35 + 0.4));
  expect(through.map((b) => `${b.road} at ${Math.round(b.x)}, ${Math.round(b.z)}`)).toEqual([]);
  for (const road of ['lakeToJade', 'jadeToLake']) {
    const share = bamboo.filter((b) => b.road === road).length / trees.filter((t) => t.road === road).length;
    expect(share, road).toBeGreaterThan(0.12);
    expect(share, road).toBeLessThan(0.25);
  }
  expect([...new Set(bamboo.map((b) => b.road))].sort()).toEqual(['jade', 'jadeToLake', 'lakeToJade']);
});

it('no tree stands in the water park, on its lawn, or before it as you come from the hotels', () => {
  const lake = lakeFor(planted.lakeRoad)!;
  const inside = planted.trees.filter((t) => t.road === 'lake' && lake.isParkside(t.x, t.z, t.reach));
  expect(inside.map((t) => `${t.kind} at ${Math.round(t.x)}, ${Math.round(t.z)}`)).toEqual([]);
});
