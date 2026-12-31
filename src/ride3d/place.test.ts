import { routeAt } from '../game/routes';
import { tripRoute } from '../game/world/trip';
import { edgeOf } from './lot';
import { landsOf } from './lands';
import { lakeFor } from './lake/land';
import { Near } from './near';
import type { Plot, Plots } from './patchwork';
import type { DoorPath } from './pathPlan';
import { Place, type PlaceOpts } from './place';
import { RUN_L, type RoadsidePlan } from './roadsidePlan';
import { finish } from './steps';
import { canopy, Thicket, topOf } from './trees';
import { GRID_HIGH_M } from './world';

// pictures are painted on a canvas: one that takes any call will do here
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

/** the trees along every road of the world, in the order they're planted, and spots all along the fences and hedges beside them */
function plantAll() {
  const { along, grid } = finish(landsOf(tripRoute({ start: 'town', switched: [] }), GRID_HIGH_M));
  const heights = along.find((a) => a.id === 'mountain')!.route;
  const places = along.map((a) => {
    const others = along.filter((o) => o !== a).flatMap((o) => o.plan);
    // what the trees don't look at is left out
    return new Place({ ...a, others, grid, heights, low: false, show: () => {} } as unknown as PlaceOpts);
  });
  for (const place of places) finish(place.planBeside());
  const plots = places.find((p) => p.onPlots)?.onPlots;
  const woods = new Thicket();
  for (const place of places) finish(place.buildTrees(woods, plots));
  const fences = places.flatMap((place) =>
    (place as unknown as { alongRoad: RoadsidePlan }).alongRoad.runs.flatMap(({ from, to, side }) =>
      Array.from({ length: Math.floor((to - from) / 0.5) }, (_, i) => {
        const { x, z, dx, dz } = routeAt(place.o.route, from + i * 0.5);
        return { x: x - dz * side * RUN_L, z: z + dx * side * RUN_L };
      }),
    ),
  );
  return { along, places, trees: places.flatMap(({ trees }, i) => trees.map((t) => ({ ...t, road: along[i].id!, reach: canopy(t.kind, t.h, t.girth) }))), fences, lakeRoad: along.find((a) => a.id === 'lake')!.route };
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

it('no two trees stand in nearly the same spot or grow into one of another sort, also where two roads meet', () => {
  const all = planted.trees.map((t, i) => ({ ...t, i, top: topOf(t.kind) }));
  const near = new Near(() => TOGETHER_M, all, 16);
  const [heaps, mixed]: string[][] = [[], []];
  for (const t of all)
    for (const o of near.at(t.x, t.z)) {
      if (o.i <= t.i) continue;
      const [apart, reach] = [Math.hypot(o.x - t.x, o.z - t.z), o.reach + t.reach];
      const which = `${t.road}'s ${t.kind} and ${o.road}'s ${o.kind}, ${apart.toFixed(1)} m apart`;
      // the smaller of two may have made room for the other since
      if (o.top === t.top && apart < reach * 0.25) heaps.push(which);
      if (o.top !== t.top && apart < reach) mixed.push(which);
    }
  expect(heaps).toEqual([]);
  expect(mixed).toEqual([]);
});

it('nothing stands in the way of the ninjas who dash across the road', () => {
  const { along, places, trees, fences } = planted;
  const at = along.findIndex((a) => a.id === 'jade');
  const finds = (places[at] as unknown as { alongRoad: RoadsidePlan }).alongRoad.finds.map(({ d, l }) => {
    const { x, z, dx, dz } = routeAt(along[at].route, d);
    return { x: x - dz * l, z: z + dx * l };
  });
  const stands = [...trees, ...fences, ...finds];
  for (const [a, b] of along[at].terrain.jade!.dashes)
    for (let f = 0; f <= 1; f += 0.02) {
      const [x, z] = [a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f];
      expect(stands.filter((o) => Math.hypot(o.x - x, o.z - z) < 1)).toEqual([]);
    }
});

it('no tree stands in the water park, on its lawn, or before it as you come from the hotels', () => {
  const lake = lakeFor(planted.lakeRoad)!;
  const inside = planted.trees.filter((t) => t.road === 'lake' && lake.isParkside(t.x, t.z, t.reach));
  expect(inside.map((t) => `${t.kind} at ${Math.round(t.x)}, ${Math.round(t.z)}`)).toEqual([]);
});

it("Hollowbrook's plots leave the trees, the landmarks, the paths, the roads, the railway and the water alone", () => {
  const { along, places, trees } = planted;
  const all = places as unknown as { onPlots: Plots; plots: Plot[]; paths: DoorPath[]; o: PlaceOpts }[];
  const { onPlots, plots, o } = all[along.findIndex((a) => a.id === 'hills')];
  expect(plots.length).toBeGreaterThan(250);
  const inOne = (at: { x: number; z: number }[], margin = 0) => at.filter(({ x, z }) => onPlots.has(x, z, margin)).map(({ x, z }) => `${Math.round(x)}, ${Math.round(z)}`);
  expect(inOne(trees)).toEqual([]);
  expect(inOne(all.flatMap((p) => p.paths).flatMap((p) => p.line), 1)).toEqual([]);
  expect(inOne(along.flatMap((a) => Array.from({ length: Math.floor(a.route.lengthM / 5) }, (_, i) => routeAt(a.route, i * 5))), 9)).toEqual([]);
  const { rail } = o.terrain;
  expect(inOne(Array.from({ length: Math.floor(rail!.route.lengthM / 5) }, (_, i) => routeAt(rail!.route, i * 5)), 5)).toEqual([]);
  // to the edge of what each takes up: a pond is a few circles, with a bank round them
  for (const p of along.flatMap((a) => a.plan))
    for (const o of p.water?.rounds.map((c) => ({ ...c, r: c.r + p.water!.bank })) ?? [p])
      expect(inOne(p.outline ? edgeOf(p.outline) : [o, ...Array.from({ length: 12 }, (_, k) => ({ x: o.x + Math.cos(k * 0.52) * o.r * 0.95, z: o.z + Math.sin(k * 0.52) * o.r * 0.95 }))]), p.kind).toEqual([]);
  for (const p of plots) for (const l of [p.near, p.far]) {
    const q = routeAt(o.route, (p.from + p.to) / 2);
    expect(o.terrain.water(q.x - q.dz * l * p.side, q.z + q.dx * l * p.side)?.edge ?? Infinity).toBeGreaterThan(2);
  }
});
