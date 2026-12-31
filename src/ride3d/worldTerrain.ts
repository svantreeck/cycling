/**
 * The world's ground (game/world/roads.ts): one Terrain with all its roads on it, so the lands run into each other, and
 * for each road a view of it. The view answers for the whole world how high the ground is and how near the nearest road
 * or water, but knows as its own only what belongs to its road: its lake, its railway, its bridges.
 */
import type { Route } from '../game/routes';
import { ROAD_IDS, worldRoads, type RoadId } from '../game/world/roads';
import type { Coarse } from './coarse';
import { inStation } from './rail';
import { Terrain } from './terrain';

/** the loops come before the links between them: where a link lies on a loop's road, it's the loop's */
export const roadsOnMap = (): Route[] => ROAD_IDS.map((id) => worldRoads().roads[id].route);

/** All of it. */
export class WorldTerrain extends Terrain {
  constructor(coarse?: Coarse) {
    super(worldRoads().roads.lake.route, roadsOnMap(), coarse);
  }
  /** how far the nearest of some of its roads is, and how high it is there */
  nearestOf(ids: RoadId[]) {
    const nths = ids.map((id) => ROAD_IDS.indexOf(id));
    const known = new Map<number, Int32Array>();
    return (x: number, z: number) => this.toRoads(x, z, nths, known);
  }
}

/** this far from where one leaves another, or joins it, two roads have nothing to do with each other any more (m) */
export const PARTED_M = 320;
/** other lands keep off the railway by this much, and off the river's bridges and the shore (m) */
const OFF_RAIL_M = 13;
const OFF_BRIDGE_M = 40;
const OFF_TOWN_M = 14;

/** The world's ground, as one of its roads knows it. */
export function alongRoad(world: WorldTerrain, id: RoadId): Terrain {
  const { roads, exits } = worldRoads();
  const { route } = roads[id];
  const nth = ROAD_IDS.indexOf(id);
  const mainsOf = (r: RoadId) => ROAD_IDS.filter((o) => roads[r].into?.road === o || exits.some((e) => e.to === r && e.from === o));
  const others = world.nearestOf(ROAD_IDS.filter((o) => o !== id));
  const branchIds = ROAD_IDS.filter((o) => mainsOf(o).includes(id));
  const branches = world.nearestOf(branchIds);
  const starts = exits.flatMap((e) => (e.from === id ? [e.d] : e.to === id ? [0] : []));
  const ends = ROAD_IDS.flatMap((o) => (roads[o].into?.road === id ? [roads[o].into.d] : o === id && roads[o].into ? [route.lengthM] : []));
  const { lake, ember, jade, rail, river } = world;
  const own = {
    lake: id === 'lake' ? lake : null,
    ember: id === 'mountain' ? ember : null,
    jade: id === 'jade' ? jade : null,
    moraine: id === 'hills' ? world.moraine : null,
    rail: id === 'hills' ? rail : null,
    airfield: id === 'hills' ? world.airfield : null,
    faire: id === 'valley' ? world.faire : null,
    henge: id === 'valley' ? world.henge : null,
    fiesta: id === 'valley' ? world.fiesta : null,
    lots: world.lots.filter((o) => o.route === route),
    river: id === 'valley' ? river : null,
  };
  const spans = world.spans.filter((o) => o.on === route);
  const all = {
    route,
    ...own,
    spans,
    bridges: spans.map((o) => o.span),
    heightAt: (x: number, z: number) => world.heightAt(x, z),
    nearest: (x: number, z: number) => world.nearest(x, z),
    water: (x: number, z: number) => world.water(x, z),
    isZigzag: (x: number, z: number) => world.isZigzag(x, z),
    fineAt: (x: number, z: number, margin: number) => world.fineAt(x, z, margin),
    sharesAt: (x: number, z: number) => world.sharesAt(x, z),
    paved: (x: number, z: number) => world.paved(x, z),
    offOthers: (x: number, z: number) => others(x, z).off,
    mainRoad: world.nearestOf(mainsOf(id)),
    offBranches: (x: number, z: number) => branches(x, z).off,
    linked: world.nearestOf([...mainsOf(id), ...branchIds]),
    meets: [...starts.map((d) => [d, d + PARTED_M]), ...ends.map((d) => [d - PARTED_M, d])],
    mine: (x: number, z: number) => (world.nearest(x, z).road ?? nth) === nth,
    taken(x: number, z: number, margin = 0) {
      if (!own.lake && lake && (lake.noGrass(x, z) || lake.town(x, z) < OFF_TOWN_M + margin || lake.isResort(x, z, margin))) return true;
      if ((!own.ember && ember?.isKept(x, z, margin)) || (!own.jade && jade?.isKept(x, z, margin))) return true;
      if (!own.rail && rail && ((rail.nearest(x, z)?.dist ?? Infinity) < OFF_RAIL_M + margin || inStation(rail, x, z, margin))) return true;
      return !own.river && !!river && river.bridgeDist(x, z) < OFF_BRIDGE_M + margin;
    },
  };
  return Object.assign(Object.create(world) as Terrain, all);
}
