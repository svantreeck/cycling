/**
 * What a scene is built from: the ground, and the road or roads on it with what stands beside each. A route has one road.
 * The world (game/world/roads.ts) has a dozen, on ground they all share.
 */
import * as THREE from 'three/webgpu';
import type { Route } from '../game/routes';
import { isTrip, roadAt } from '../game/world/trip';
import { ROAD_IDS, worldRoads, type RoadId } from '../game/world/roads';
import type { SkyTheme } from '../settings';
import { chapter, readyInSteps, type Book } from './book';
import { Coarse, LANDS } from './coarse';
import { emberFor } from './ember/land';
import type { Blend } from './groundCover';
import { jadeFor } from './jade/land';
import { lakeFor } from './lake/land';
import { makeRoom, planInSteps, type Placed } from './landmarkPlan';
import { LOOK, type SceneLook } from './looks';
import { Sheet } from './packed';
import { railFor } from './rail';
import { riverFor } from './river';
import type { Steps } from './steps';
import { FINE, gridInSteps, Terrain, type TerrainGrid } from './terrain';
import { alongRoad, roadsOnMap, WorldTerrain } from './worldTerrain';

/** a road, the ground as it knows it, and its landmarks */
export interface Along {
  /** which of the world's roads it is, if it's one */
  id?: RoadId;
  route: Route;
  terrain: Terrain;
  plan: Placed[];
}
export interface Lands {
  terrain: Terrain;
  along: Along[];
  grid: TerrainGrid;
}

/** the ground of everything seen so far, by route and mesh spacing: the same every time, and slow to work out */
const known = new Map<string, Lands>();

export function* landsOf(route: Route, step: number, book?: Book): Steps<Lands> {
  const key = `${route.id} ${step}`;
  const had = known.get(key);
  if (had) return had;
  const all = yield* chapter(book, 'land', lay(route, step));
  known.set(key, all);
  return all;
}

function* lay(route: Route, step: number): Steps<Lands> {
  const lands = isTrip(route) ? yield* world() : yield* one(route);
  yield;
  const grid = opened(
    yield* readyInSteps('heights', function* () {
      return folded(yield* gridInSteps(lands.terrain, step));
    }),
  );
  lands.terrain.drawn = grid;
  return { ...lands, grid };
}

/** The ground's heights as the book has them: those of the finer cells all in one. */
function folded({ heights, fine, cols, ...rest }: TerrainGrid) {
  const each = (FINE + 1) ** 2;
  const all = new Float32Array(fine.size * each);
  [...fine.values()].forEach((hs, i) => all.set(hs, i * each));
  return { ...rest, cols, heights: new Sheet(cols, heights), cells: [...fine.keys()], fine: new Sheet(FINE + 1, all) };
}
function opened({ heights, cells, fine, ...rest }: ReturnType<typeof folded>): TerrainGrid {
  const each = (FINE + 1) ** 2;
  return { ...rest, heights: heights.all, fine: new Map(cells.map((cell, i) => [cell, fine.all.subarray(i * each, (i + 1) * each)])) };
}

// landmarks are placed before the ground is drawn: ponds dig into it, and trees keep off them all
function* one(route: Route): Steps<Omit<Lands, 'grid'>> {
  const terrain = new Terrain(route, [route], yield* Coarse.of([route]));
  yield;
  const plan = yield* readyInSteps('plan', () => planInSteps(route, terrain));
  makeRoom(terrain, plan);
  return { terrain, along: [{ route, terrain, plan }] };
}

function* world(): Steps<Omit<Lands, 'grid'>> {
  const coarse = yield* Coarse.of(roadsOnMap());
  // each of these is worked out once, and takes a while
  for (const its of [lakeFor, emberFor, jadeFor, railFor, riverFor]) {
    yield;
    roadsOnMap().some((r) => its(r));
  }
  yield;
  const terrain = new WorldTerrain(coarse);
  const along: Along[] = [];
  for (const id of ROAD_IDS) {
    yield;
    const { route } = worldRoads().roads[id];
    const own = alongRoad(terrain, id);
    const plan = yield* readyInSteps('plan', () => planInSteps(route, own, undefined, along.flatMap((a) => a.plan)));
    makeRoom(own, plan);
    along.push({ id, route, terrain: own, plan });
  }
  return { terrain, along };
}

/** The looks of the world's lands, by how much there is of each at a place. */
export class Looks {
  readonly all: SceneLook[];
  /** its colors, each worked out once */
  private known = new Map<string, THREE.Color[]>();

  constructor(theme: SkyTheme) {
    this.all = LANDS.map((l) => LOOK[l][theme]);
  }

  /** a color of theirs, mixed */
  color(key: 'road' | 'line' | 'fog' | 'skyMid' | 'horizon' | 'hemiSky' | 'hemiGround' | 'sun' | 'plain', shares: number[], out = new THREE.Color()) {
    out.setRGB(0, 0, 0);
    let of = this.known.get(key);
    if (!of) this.known.set(key, (of = this.all.map((l) => new THREE.Color(l[key]))));
    for (let i = 0; i < of.length; i++) {
      out.r += of[i].r * shares[i];
      out.g += of[i].g * shares[i];
      out.b += of[i].b * shares[i];
    }
    return out;
  }
  number(key: 'fogNear' | 'fogFar' | 'hemiI' | 'sunI', shares: number[]) {
    return shares.reduce((sum, s, i) => sum + s * this.all[i][key], 0);
  }

  /** For the ground's materials: how the lands lie. */
  blend(terrain: Terrain): Blend {
    const { data, wide, tall, from, size } = terrain.sharesPicture();
    const shares = new THREE.DataTexture(data, wide, tall);
    shares.magFilter = shares.minFilter = THREE.LinearFilter;
    shares.needsUpdate = true;
    const { roads } = worldRoads();
    return { looks: this.all, lowYs: [roads.lake, roads.mountain, roads.valley, roads.hills, roads.jade].map((r) => r.route.minY), shares, from, size };
  }
}

/** How far along one of the roads the nearest point to a spot is, and how far off that (m): near enough to say what's to be moving there. */
export function besideRoad(r: Route, x: number, z: number) {
  const every = Math.round(NEAR_STEP_M / r.stepM);
  let [best, at] = [Infinity, 0];
  for (let i = 0; i < r.xs.length; i += every) {
    const d2 = (r.xs[i] - x) ** 2 + (r.zs[i] - z) ** 2;
    if (d2 < best) [best, at] = [d2, i];
  }
  return { d: at * r.stepM, off: Math.sqrt(best) };
}
const NEAR_STEP_M = 40;

/** Where someone at d on `route` is on the road `a`: on it, or how far off it. */
export function whereOn(a: Along, route: Route, d: number, x: number, z: number): { d: number; off: number; on: boolean } {
  if (!isTrip(route)) return { d, off: 0, on: true };
  const here = roadAt(route, d);
  return here.road === a.id ? { d: here.d, off: 0, on: true } : { ...besideRoad(a.route, x, z), on: false };
}
