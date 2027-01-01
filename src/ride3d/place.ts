/**
 * One road and everything along it: its surface and verges, the trees, what stands beside it, and whatever its land is
 * known for. A route's scene has one of these; the world's has one for each of its roads.
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lapPos, routeAt, segmentsOf, type Route, type LandId } from '../game/routes';
import { SEGMENT_KINDS } from '../game/segments';
import type { Beacon } from './beacons';
import { ready, readyInSteps } from './book';
import { WOODS_AT } from './ember/land';
import { BAMBOO_AT, HIDES } from './jade/land';
import { lowSpots } from './airfield/circuit';
import { AirfieldScene } from './airfield/scene';
import { FaireScene } from './faire/scene';
import { FiestaScene } from './fiesta/scene';
import { HengeScene } from './henge/scene';
import { planPatchwork, PLANTS_WITHIN_M, Plots, type Plot } from './patchwork';
import { onPath, type DoorPath } from './pathPlan';
import { buildPaths, pathsFor } from './paths';
import { outlineOf } from './pondShape';
import { Stage, type StageBase } from './stage';
import { EmberScene } from './ember/scene';
import { avenueRows, avenueSpots, blocked, crowdZones, hidesLandmark, POPLAR_R, sceneryOf, within, type LandmarkKind, type Placed } from './landmarkPlan';
import { Landmarks } from './landmarks';
import { BOATHOUSE_R, planBoathouses, type Boathouse } from './lake/boathouses';
import { crosswalksOf, onCrosswalk, stripes } from './crosswalks';
import { LakeScene } from './lake/scene';
import { JadeScene } from './jade/scene';
import { CHARACTER, evergreen, LEAVES_TO, snowiness, treeHeight, treeShare, type SceneLook } from './looks';
import { rng } from './kit';
import { scatteredStones, snowedStones } from './rocks';
import { buildCropland } from './cropland';
import { Farmland, inField, planFields, type Crop, type Field } from './farmland';
import { alike, forksOn, onFork, TUCK, type Fork, type Rib } from './forks';
import { Roadside } from './roadside';
import { FIND_R, planByPaths, planRoadside, RUN_L, type RoadsidePlan, type Run, type Zone } from './roadsidePlan';
import { asphalt, wornPaint } from './asphalt';
import { lushAt, type Cover, type LandPieces } from './ground';
import { Meadow } from './meadow';
import { moves } from './scenery';
import { Near } from './near';
import { inStation, RAIL_OFF_M } from './rail';
import { Railway } from './railway';
import type { Reflections } from './reflections';
import { onRiverside, planRiverside, type Riverside } from './riverside';
import { RiverScene } from './riverScene';
import { DASH, EDGE_LINE, middleLine, onTop, PAINT_M, pointsAlong, ROAD_HALF, ROAD_UP_M, turnsAt, warps } from './roadSurface';
import { gatesFor, Signs } from './signs';
import { forgetful } from './slim';
import { SNOW } from './snowCap';
import type { Steps } from './steps';
import { stretches } from './stretches';
import type { Slope } from './slopes';
import { teeOn, type Tee } from './tee';
import { DIP_FULL_M, gridHeightAt, VERGE_TUCK_M, VERGE_UP_M, type Terrain, type TerrainGrid } from './terrain';
import { asNumber, BAMBOO, canopy, inGroves, isEvergreen, JADE_WOODS, pickWood, STEMS, Thicket, thinOut, topOf, WOODS, type TreeSpec, type Wood } from './trees';
import type { Clock } from './water';
import type { Wind } from './wind';
import type { Smoke } from './smoke';

/** what lies beside the road is a fisherman's this near Silvermere's town, and a walker's this far above its lake (m) */
const HARBOR_M = 450;
const CLIFFS_UP_M = 14;
/** a road between two lands has as many trees as this much of a whole route (m) */
const FULL_M = 12_000;
/** while two roads are nearer than this they're the same (m): neither goes round a bend quite as the other does */
const SAME_M = 0.1;
/** but once they do part, the surface of the one that leaves begins from where its edge is this far off the other's (m) */
const PARTS_M = 0.005;
/** the edge lines of two roads end where they're this near each other, so they meet in a point: that of the road that leaves, and that of the other a little later (m) */
const LINES_MEET_M = [0.014, 0.02];
/** no other road is near this far from a fork (m) */
const FORK_M = 25;
/** a side of a road that's no higher or lower than its middle than this is level (m) */
const FLAT_M = 0.001;
/** how far across the road the pavement beside it is, for its shader (m): past where that has repairs */
const BESIDE_M = 3.7;
/** where that ends in the grass its side is this high (m) */
const SIDE_M = 0.2;
/** the verges of two roads that meet lie over each other by this much (m), and where they do, less gravel spills out on them: by so much, until they're this wide (m) */
const VERGES_LAP_M = 0.1;
const SPILLS = { less: 0.6, wide: 4.5 };
/** they begin this far under the pavement between the two (m) */
const VERGE_UNDER_M = 0.03;
/** the color of a road is worked out every so far (m) */
const COLOR_EVERY_M = 10;
/** a road's walls, and what else there is along it, stand within this of its middle (m) */
const BY_ROAD_M = 11;
/** the dashes down the middle of a road stop where that's this near one it leaves or joins (m) */
const DASH_OFF_M = 3.7;
/** its lines are left out where something this big would be too small to see (m): a kilometer off, where they'd be a small part of a pixel wide */
const LINES_SEEN_AS_M = 0.9;

/** the roadside grass ends here where there's a boardwalk, under it (m from the middle of the road) */
const VERGE_BY_BOARDWALK_M = 8;

export interface PlaceOpts {
  route: Route;
  terrain: Terrain;
  plan: Placed[];
  /** the landmarks near it that belong to other roads */
  others?: Placed[];
  /** the ground as drawn, and how that's cut up */
  grid: TerrainGrid;
  land: LandPieces;
  cover: Cover;
  look: SceneLook;
  /** the color of the road at a spot, or of the lines on it, where that changes from land to land */
  roadColor?: (of: 'road' | 'line', x: number, z: number) => THREE.Color;
  /** the lowest and the highest the road goes: an alpine land's woods and snow are by how far up it is between them */
  heights: { minY: number; maxY: number };
  /** the world's own (water.ts) */
  clock: Clock;
  dusk: boolean;
  low: boolean;
  /** does the light of lamps fall on what's round them (lampLight.ts)? */
  lamplit: boolean;
  wind: Wind;
  smoke?: Smoke;
  reflections?: Reflections;
  /** put things in the scene */
  show: (...things: THREE.Object3D[]) => void;
}

/** What stands on a lot of its own beside the road (lot.ts), and moves there. */
interface LotScene {
  readonly group: THREE.Group;
  /** too small to matter in the water's reflection */
  readonly tiny?: THREE.Object3D[];
  build(): Steps;
  update(dt: number, time: number, d: number, v: number, x: number, z: number): void;
  setLow(): void;
  dispose(): void;
}

/** A stone by the road: where it lies, how it's turned, how large it is, and how white, or whether snow lies on top of it. */
interface Stone {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  size: number;
  snow: number;
  snowed: boolean;
}
/** what's finer than this (m, or whatever it is) would only make the file longer that these are kept in (book.ts) */
const FINE = 1 / 256;
function rounded<T extends object, K extends keyof T>(o: T, keys: K[]): T {
  for (const k of keys) if (o[k] !== undefined) (o as Record<K, number>)[k] = Math.round((o[k] as number) / FINE) * FINE;
  return o;
}

/** no tree's branches reach further than this (m) */
const REACH_M = 14;
/** the most room anything asks for beside a landmark (m) */
const ROOM_M = 12;
/** things that move are drawn from afar if they're this big (m, from the middle) */
const LARGE_M = 6;

/** behind the first so many meters of a large plot there are no single plants any more, or behind fewer if it's further from the road than the second (m), and what's drawn instead begins this far before they end */
const ROWS = { deep: 26, by: 30, fewer: 7, lap: 1.6 };
/** so many times one to three trees stand by each of the long ponds */
const POND_GROVES = 4;
/**
 * What was put where it is only once all the rest had been dealt out: whatever is in its way is taken out after that. Were
 * there no room for it before, everything dealt out after it, all along the road, would stand elsewhere.
 */
const LATER: LandmarkKind[] = ['waterpark', 'airfield', 'faire', 'castle', 'henge', 'fiesta'];
/** no tall crop hides these from the road */
const SEEN_OVER: LandmarkKind[] = ['pond', 'sheep', 'cows', 'horses', 'flowers', 'vineyard'];

/** Is x between two others, whichever of those is the larger? */
const among = (x: number, a: number, b: number) => (x - a) * (x - b) < 0;

/** how thick the woods up on the slopes are: least on Hollowbrook's open downs, and in Jadewater, which has its bamboo */
const WOODED: Record<LandId, number> = { valley: 1, rolling: 0.75, emberwood: 1.1, lake: 1, jade: 0.5 };
/** there's room for one on each side of the road every so far (m), with this much of its patch for each tree (m², of a rectangle half as long and wide) */
const [WOOD_EVERY_M, WOOD_TREE_M2] = [310, 24];

function shaped(pos: Float32Array, lay: Float32Array, idx: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('lay', new THREE.BufferAttribute(lay, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class Place {
  /** the columns of light beside its road, at the tops of climbs and hills */
  readonly beacons: Beacon[] = [];
  /** the small things that move here, and those of them put away while nobody's near */
  private movers: THREE.Object3D[] = [];
  private away: THREE.Object3D[] = [];
  private crowds: [number, number][];
  /** all the landmarks anywhere near, but for those that came later (offLater) */
  private standing: Near<Placed>;
  /** how much of whatever is strewn along a road it gets: less on a short one */
  private share: number;
  private landmarks!: Landmarks;
  private signs!: Signs;
  private railway?: Railway;
  private riverScene?: RiverScene;
  private riverside: Riverside[] = [];
  private boathouses: Boathouse[] = [];
  private lakeScene?: LakeScene;
  private roadside!: Roadside;
  private alongRoad!: RoadsidePlan;
  private fields: Field[] = [];
  private farmland!: Farmland;
  /** Hollowbrook's large plots, whose first rows are among the fields */
  private plots: Plot[] = [];
  /** the same, to look a spot up in; every road knows them, since none of their trees may stand there */
  onPlots?: Plots;
  private emberScene?: EmberScene;
  private jadeScene?: JadeScene;
  /** the airfield, the castle's faire and the stone circle */
  private lotScenes: LotScene[] = [];
  /** from the road to the doors beside it */
  private pathStage?: Stage<StageBase>;
  private paths: DoorPath[] = [];
  /** the trees by the road: the world draws all there are together (trees.ts) */
  trees: TreeSpec[] = [];
  private meadow?: Meadow;
  /** does the land change with height, from forest to snow (looks.ts)? */
  private alpine: boolean;
  /** where other roads leave it or join it, and it others */
  private forks: ReturnType<typeof forksOn>;
  /** and where, in town, a street leaves another in a T: this is one of the two */
  private tee?: Tee;

  constructor(readonly o: PlaceOpts) {
    this.crowds = crowdZones(o.route);
    this.standing = new Near((p) => p.r + ROOM_M, [...this.kept, ...(o.others ?? [])]);
    this.share = o.route.link ? o.route.lengthM / FULL_M : 1;
    this.alpine = CHARACTER[o.route.land].alpine;
    this.forks = o.roadColor ? forksOn(o.route) : [];
    this.tee = o.roadColor ? teeOn(o.route) : undefined;
  }

  /** does it move: are you near enough? It's asked once, wherever you are, to put away what's too far off to be seen */
  lively = true;

  /** What stands along the road, once there's the road itself and its trees. */
  *buildSights(): Steps {
    const { route, terrain, plan, grid, land, cover, clock, dusk, low, reflections, show } = this.o;
    yield* this.buildMarkers();
    yield;
    this.landmarks = new Landmarks({ route, terrain, grid, plan, paths: this.paths, clock, dusk, low, reflections, snowy: this.snowy });
    yield* this.landmarks.build();
    show(this.landmarks.group);
    yield;
    this.roadside = new Roadside({ route, terrain, plan: this.alongRoad, dusk, low });
    yield* this.roadside.build();
    show(this.roadside.group);
    yield;
    this.farmland = new Farmland({ route, fields: this.fields, low, ground: (x, z) => gridHeightAt(grid, x, z) });
    yield* this.farmland.build();
    show(this.farmland.group);
    yield;
    this.pathStage = new Stage({ route, terrain, clock, dusk, low, ground: (x, z) => gridHeightAt(grid, x, z) });
    const { rail } = terrain;
    const turf = rail ? { mat: cover.laid(), dress: (g: THREE.BufferGeometry) => cover.dress(g, grid) } : undefined;
    yield* buildPaths(this.pathStage, this.paths, turf);
    yield;
    const rows = new Map(this.fields.map((f) => [f.seed, f.far - ROWS.lap]));
    if (this.plots.length) yield* buildCropland(this.pathStage, { plots: this.plots, grid, land, from: (p) => rows.get(p.seed) ?? p.near });
    yield;
    show(this.pathStage.group);
    yield;
    if (rail && turf) {
      this.railway = new Railway({ route, terrain, rail, turf, boards: this.paths.flatMap((p) => (p.over ? [p.over.s] : [])), dusk, low, smoke: this.o.smoke });
      yield* this.railway.build();
      show(this.railway.group);
      yield;
    }

    const { river, lake, ember, jade, airfield, faire, henge, fiesta } = terrain;
    const ground = (x: number, z: number) => gridHeightAt(grid, x, z);
    if (river) {
      this.riverScene = new RiverScene({ route, terrain, river, plan, riverside: this.riverside, clock, dusk, low, reflections, ground });
      yield* this.riverScene.build();
      show(this.riverScene.group);
      yield;
    }
    if (lake) {
      this.lakeScene = new LakeScene({ route, terrain, lake, boathouses: this.boathouses, waterPark: plan.find((p) => p.kind === 'waterpark'), clock, dusk, low, reflections, ground });
      yield* this.lakeScene.build();
      show(this.lakeScene.group);
      yield;
    }
    if (ember) {
      this.emberScene = new EmberScene({ route, terrain, ember, paths: this.paths, snowy: this.snowy, clock, dusk, low, reflections, ground });
      yield* this.emberScene.build();
      show(this.emberScene.group);
      yield;
    }
    if (jade) {
      this.jadeScene = new JadeScene({ route, terrain, jade, clock, dusk, low, lamplit: this.o.lamplit, reflections, ground });
      yield* this.jadeScene.build();
      show(this.jadeScene.group);
      yield;
    }
    const lot = { route, terrain, grid, clock, dusk, low, lamplit: this.o.lamplit, reflections, ground };
    if (airfield) this.lotScenes.push(new AirfieldScene({ ...lot, airfield, land, cover }));
    if (faire) this.lotScenes.push(new FaireScene({ ...lot, faire, paddock: plan.find((p) => p.kind === 'paddock') }));
    if (henge) this.lotScenes.push(new HengeScene({ ...lot, henge }));
    if (fiesta) this.lotScenes.push(new FiestaScene({ ...lot, fiesta }));
    for (const s of this.lotScenes) {
      yield* s.build();
      show(s.group);
      yield;
    }
  }

  /** too small to matter in the water's reflection */
  get tiny(): (THREE.Object3D | undefined)[] {
    return [this.meadow?.group, ...this.lotScenes.flatMap((s) => s.tiny ?? [])];
  }

  /** all that stands along the road */
  private get groups() {
    return [this.landmarks, this.roadside, this.farmland, this.pathStage, this.railway, this.riverScene, this.lakeScene, this.emberScene, this.jadeScene, ...this.lotScenes].flatMap((o) => (o ? [o.group] : []));
  }

  /** Once what keeps still has been taken out of the scene (scenery.ts): what's left moves. */
  settle() {
    this.movers = [];
    const ball = new THREE.Sphere();
    for (const g of this.groups)
      g.traverse((x) => {
        const m = x as THREE.Mesh;
        if (!m.isMesh || m.children.length || m.material instanceof THREE.Material === false || (m.material as THREE.Material).userData.water) return;
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        if (ball.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld).radius < LARGE_M) this.movers.push(m);
      });
  }

  /** Is anybody near? While not, the small things that move aren't drawn: they'd be too small to see, and each takes time. */
  wake(near: boolean) {
    if (near === this.lively) return;
    this.lively = near;
    if (near) {
      for (const o of this.away) o.visible = true;
      this.away = [];
    } else {
      this.away = this.movers.filter((o) => o.visible);
      for (const o of this.away) o.visible = false;
    }
    // nothing moves until somebody's near again, so nor does three.js have to work out where it all is
    for (const g of this.groups) {
      delete (g as Partial<THREE.Group>).updateMatrixWorld;
      if (near) continue;
      g.updateMatrixWorld();
      g.updateMatrixWorld = () => {};
    }
  }

  /** Move everything on, with the rider at d along the road, going at `v`, and at (x, z). */
  update(dt: number, time: number, d: number, v: number, x: number, z: number) {
    this.landmarks.update(dt, time, d);
    this.railway?.update(dt, d, v);
    this.riverScene?.update(time, x, z);
    this.roadside.update(time, x, z);
    this.lakeScene?.update(time, x, z);
    this.emberScene?.update(time, x, z);
    this.jadeScene?.update(time, x, z);
    for (const s of this.lotScenes) s.update(dt, time, d, v, x, z);
  }

  /** What depends on where the camera is. */
  *see(camera: THREE.PerspectiveCamera): Steps {
    const { x, z } = camera.position;
    if (this.meadow) yield* this.meadow.update(x, z);
    this.farmland.see(x, z);
    this.signs.see(x, z);
  }

  setLow() {
    this.landmarks.setLow();
    this.roadside.setLow();
    this.pathStage?.setLow();
    this.lakeScene?.setLow();
    this.emberScene?.setLow();
    this.jadeScene?.setLow();
    for (const s of this.lotScenes) s.setLow();
  }
  showMeadow(on: boolean) {
    if (this.meadow) this.meadow.group.visible = on;
  }

  /** It may be only half built. */
  dispose() {
    this.signs?.dispose();
    this.railway?.dispose();
    this.riverScene?.dispose();
    this.pathStage?.dispose();
    this.lakeScene?.dispose();
    this.emberScene?.dispose();
    this.jadeScene?.dispose();
    for (const s of this.lotScenes) s.dispose();
  }

  /** world position `l` meters to the right of the road at distance d, `up` above the road surface */
  private side(d: number, l: number, up = 0) {
    const p = routeAt(this.o.route, d);
    return new THREE.Vector3(p.x - p.dz * l, p.y + up, p.z + p.dx * l);
  }

  /**
   * A strip along the whole road between two lateral offsets, `lift` above it; on a loop it's closed, so it has no seam. `lay` is where
   * each point is across the road and along it. It's left out where `skip` says so at either end of a piece, and just
   * where `cut` does. It has points at `also` too. `level`: its middle is as high as the road, wherever that `warps`.
   */
  private loopStrip(l0: number, l1: number, lift: number, { skip, cut, also = [], level }: { skip?: (d: number) => boolean; cut?: (d: number) => boolean; also?: number[]; level?: boolean } = {}) {
    const { lengthM, stepM: step, open } = this.o.route;
    const n = Math.round(lengthM / step);
    const ds: number[] = [];
    for (let i = 0; i <= n; i++) {
      const [from, to] = [i * step, (i + 1) * step];
      ds.push(from);
      if (i === n) break;
      // where it stops or starts in between
      const turns = cut && cut(from) !== cut(to) ? [turnsAt(cut, from, to)] : [];
      ds.push(...[...turns, ...also.filter((d) => d > from && d < to)].sort((a, b) => a - b));
    }
    const [pos, lay, idx]: number[][] = [[], [], []];
    const point = (i: number, l: number) => {
      // the last points are in the same places as the first
      const { x, y, z } = this.side(i === ds.length - 1 && !open ? 0 : ds[i], l, lift);
      pos.push(x, y + this.tilt(ds[i], l), z);
      lay.push(l, ds[i]);
      return pos.length / 3 - 1;
    };
    // two at each of them, and after those the ones in the middle
    for (const i of ds.keys()) for (const l of [l0, l1]) point(i, l);
    const middles = new Map<number, number>();
    const middle = (i: number) => {
      if (!middles.has(i)) middles.set(i, point(i, (l0 + l1) / 2));
      return middles.get(i)!;
    };
    ds.forEach((at, i) => {
      const j = i + 1;
      if (j === ds.length || skip?.(at) || skip?.(ds[j]) || cut?.((at + ds[j]) / 2)) return;
      const two = level && warps(this.o.route, at, ds[j], l1 - l0);
      const [near, far] = [i, j].map((k) => (two ? [k * 2, middle(k), k * 2 + 1] : [k * 2, k * 2 + 1]));
      for (let k = 1; k < near.length; k++) idx.push(near[k - 1], near[k], far[k - 1], near[k], far[k], far[k - 1]);
    });
    return shaped(Float32Array.from(pos), Float32Array.from(lay), idx);
  }

  /** Is another road so near at d that this one's surface and lines have to do with it? */
  private atFork(d: number) {
    return this.forks.some(({ arm: { start, end } }) => (start < end ? d > start - FORK_M && d < end + FORK_M : d > end - FORK_M && d < start + FORK_M));
  }

  /** Where two roads meet they're one piece of pavement. Is one side of this one (-1 left, 1 right) on another at d? */
  private joins(d: number, sgn: number): boolean {
    if (!this.atFork(d)) return false;
    const key = d * sgn + (sgn > 0 ? 0 : -0.5);
    let is = this.joined.get(key);
    if (is === undefined) this.joined.set(key, (is = this.joining(d, sgn)));
    return is;
  }
  private joined = new Map<number, boolean>();

  private joining(d: number, sgn: number) {
    const { terrain } = this.o;
    const [edge, mid] = [this.side(d, sgn * ROAD_HALF), this.side(d, 0)];
    // where they're the same road, its edges are those of the one the other leaves or joins
    return terrain.mainRoad(edge.x, edge.z).off < ROAD_HALF + SAME_M || (terrain.offBranches(edge.x, edge.z) < ROAD_HALF && terrain.offBranches(mid.x, mid.z) > SAME_M);
  }

  /** Is there more pavement beyond that side of it? It's on another road, or there's no grass between the two yet. */
  private pavedOn(d: number, sgn: number) {
    return this.joins(d, sgn) || this.forks.some(({ arm }) => arm.sgn === sgn && among(d, arm.tip, arm.nose));
  }

  /**
   * How much higher than its middle the road is `l` meters to the right of that at d. It lies level, but for where it leaves
   * another road or joins one: on a slope their sides aren't quite as high there. It's as high as the other where it lies on
   * that, and comes to its own height beside it.
   */
  private tilt(d: number, l: number): number {
    if (!this.o.route.open || !l || !this.atFork(d)) return 0;
    const { x, y, z } = this.side(d, l);
    const { off, y: other } = this.o.terrain.mainRoad(x, z);
    if (off > ROAD_HALF && Math.abs(l) < ROAD_HALF) return (this.tilt(d, Math.sign(l) * ROAD_HALF) * Math.abs(l)) / ROAD_HALF;
    return off === Infinity ? 0 : (other - y) * alike(off - ROAD_HALF);
  }

  /** Is the mouth of a street there, on that side of it? */
  private opens(d: number, sgn: number) {
    return this.tee?.main === this.o.route && sgn === this.tee.sgn && among(d, this.tee.from, this.tee.to);
  }

  /** Has it no grass along that side, for grit to gather by, nor a curb? */
  private clean(d: number, sgn: number) {
    return this.opens(d, sgn) || this.forks.some(({ arm, k }) => arm.sgn === sgn && (k ? this.joins(d, sgn) || among(d, arm.tip, arm.end) : arm.end > arm.tip ? d < arm.end : d > arm.end));
  }

  /** Is it still the way round the corner there, over what's paved between two streets (tee.ts)? */
  private rounds(d: number) {
    return this.tee?.side === this.o.route && d < this.tee.own;
  }

  /**
   * The surface of a road that leaves another, or joins one: only what isn't the other's already, for two that lie on each
   * other flicker.
   */
  private besideMain(lift: number) {
    const { route, terrain } = this.o;
    const { lengthM, stepM: step } = route;
    const offAt = (d: number, l: number) => {
      const { x, z } = this.side(d, l);
      return terrain.mainRoad(x, z).off;
    };
    // it begins and ends as thin as a hair, where one of its edges comes out from under the other road
    const outBy = (d: number) => Math.max(offAt(d, -ROAD_HALF), offAt(d, ROAD_HALF)) - ROAD_HALF;
    const [from, to] = [0, lengthM].map((end) => {
      if (this.rounds(end)) return this.tee!.own;
      const way = end ? -0.5 : 0.5;
      let d = end;
      while (outBy(d) < SAME_M) d += way;
      while (d !== end && outBy(d) > PARTS_M) d -= way;
      return d;
    });
    /** at both its ends: where the edge on the side of the other road comes out from under that, or goes back under it */
    const tips = this.forks.filter(({ k }) => k === 0).map(({ arm }) => ({ ...arm, starts: arm.nose > arm.tip }));
    const under = (d: number, sgn: number) => tips.some((t) => t.sgn === sgn && (t.starts ? d < t.tip : d > t.tip));
    /** where the way across from l0, which is on the other road, to l1 crosses that road's edge */
    const meets = (d: number, l0: number, l1: number) => {
      const off = (l: number) => offAt(d, l) > ROAD_HALF - TUCK.in;
      // while the two are almost one, l0 is at that road's other edge
      const on = offAt(d, l0) < offAt(d, 0) ? l0 : 0;
      const l = off(on) ? on : turnsAt(off, on, l1);
      const p = this.side(d, l);
      return { p: p.setY(terrain.mainRoad(p.x, p.z).y + lift - TUCK.down), l };
    };
    const pos: number[] = [];
    const lay: number[] = [];
    const idx: number[] = [];
    const point = ({ p, l }: { p: THREE.Vector3; l: number }, d: number) => {
      pos.push(p.x, p.y, p.z);
      lay.push(l, d);
      return pos.length / 3 - 1;
    };
    /** the corners across the road at a point of it, from left to right */
    const across = (d: number) => {
      const ends = [-1, 1].map((sgn) => {
        const l = sgn * ROAD_HALF;
        if (under(d, sgn)) return { ...meets(d, l, -l), met: true };
        const tilt = this.tilt(d, l);
        return { p: this.side(d, l, lift + tilt), l, met: Math.abs(tilt) > FLAT_M };
      });
      const [a, b] = ends.map((c) => point(c, d));
      // where it has its own middle, that's as high as the road, whatever the other's height
      let mid: number | undefined;
      const all = () => (ends[0].l < 0 && ends[1].l > 0 ? [a, (mid ??= point({ p: this.side(d, 0, lift), l: 0 }, d)), b] : [a, b]);
      return { d, a, b, all, met: ends.some((c) => c.met) };
    };
    const face = (a: number, b: number, c: number) => a !== b && b !== c && a !== c && idx.push(a, b, c);
    /** a piece from i to j on the left and on the right */
    const piece = (a: number, b: number, a1: number, b1: number) => (face(a, b, a1), face(b, b1, a1));
    // closer together where the other road is near, which may turn off sharply
    const steps = Array.from({ length: Math.round(lengthM / step) * 2 }, (_, i) => (i * step) / 2).filter((d, i) => d > from && d < to && (i % 2 === 0 || offAt(d, 0) < ROAD_HALF * 3));
    const [first, ...rest] = [from, ...steps, ...tips.map((t) => t.tip), to].sort((a, b) => a - b);
    let was = across(first);
    for (const d of rest) {
      const now = across(d);
      if (was.met || now.met || warps(route, was.d, now.d, 2 * ROAD_HALF)) {
        const [near, far] = [was.all(), now.all()];
        // one of them may be without a middle
        const [m, n] = [near.length > 2 ? near[1] : near[0], far.length > 2 ? far[1] : far[0]];
        if (near.length > 2 || far.length > 2) piece(was.a, m, now.a, n);
        piece(m, was.b, n, now.b);
      } else piece(was.a, was.b, now.a, now.b);
      was = now;
    }
    return shaped(Float32Array.from(pos), Float32Array.from(lay), idx);
  }

  /** What's paved between this road and the one it leaves or joins, up to the grass (forks.ts), with grit along that. */
  private between({ arms, ribs }: Fork, lift: number) {
    const [pos, normal, lay, joined, idx]: number[][] = [[], [], [], [], []];
    const flat = new THREE.Vector3();
    ribs.forEach((own, k) => {
      const { route, sgn, tip, nose } = arms[k];
      const right = sgn * (nose - tip) > 0;
      const point = (rib: Rib, i: number, end: 'from' | 'to', down = 0) => {
        const { x, y, z } = rib[end];
        const p = routeAt(route, rib.d);
        pos.push(x, y + lift - down, z);
        normal.push(...flat.set((-p.dx * p.grade) / 100, 1, (-p.dz * p.grade) / 100).normalize().toArray());
        // along this road, and beside it
        lay.push(BESIDE_M * sgn, ribs[0][i].d);
        joined.push(1 - rib.grit[end === 'from' ? 0 : 1]);
        return lay.length / 2 - 1;
      };
      /** a piece between two ribs, or of its side */
      const piece = (a: number, b: number, a1: number, b1: number) => idx.push(...(right ? [a, b, a1, b, b1, a1] : [a, a1, b, b, a1, b1]));
      own.forEach((rib, i) => {
        const was = own[i - 1];
        if (!was) return;
        piece(point(was, i - 1, 'from'), point(was, i - 1, 'to'), point(rib, i, 'from'), point(rib, i, 'to'));
        if (was.atGrass) piece(point(was, i - 1, 'to'), point(was, i - 1, 'to', SIDE_M), point(rib, i, 'to'), point(rib, i, 'to', SIDE_M));
      });
    });
    const g = shaped(Float32Array.from(pos), Float32Array.from(lay), idx);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('joined', new THREE.Float32BufferAttribute(joined, 1));
    return g;
  }

  /** What's paved between this street and the one it leaves in a T, with grit by the curbs. */
  private mouth({ rows, sgn }: Tee, lift: number) {
    const [pos, lay, joined, idx]: number[][] = [[], [], [], []];
    const n = rows[0].length;
    rows.flat().forEach(({ x, y, z, d, l, dusty }, at) => {
      pos.push(x, y + lift, z);
      lay.push(Math.min(BESIDE_M, Math.max(-BESIDE_M, l)), d);
      joined.push(dusty ? 0 : 1);
      if (at < n || at % n === 0) return;
      const [a, b, a1] = [at - n - 1, at - n, at - 1];
      idx.push(...(sgn < 0 ? [a, b, a1, b, at, a1] : [a, a1, b, b, a1, at]));
    });
    const g = shaped(Float32Array.from(pos), Float32Array.from(lay), idx);
    g.setAttribute('joined', new THREE.Float32BufferAttribute(joined, 1));
    return g;
  }

  /** is the road on a bridge at d, give or take `margin` meters? */
  private onBridge(d: number, margin = 0) {
    return this.o.terrain.bridges.some(([a, b]) => d > a - margin && d < b + margin);
  }

  /** is it a street in a town at d, paved right up to the road? */
  private inTown(d: number) {
    const { x, z } = this.side(d, 0);
    return this.o.terrain.paved(x, z);
  }

  /** how far up a height is between the lowest point of the road (0) and the highest (1); it can go past both */
  private climbed(y: number) {
    return (y - this.o.heights.minY) / (this.o.heights.maxY - this.o.heights.minY);
  }

  /** is there snow at height y? */
  private snowy = (y: number) => this.alpine && snowiness(this.climbed(y)) > 0.5;

  /** Color part of the road by where along it each corner is. That changes slowly, so that where two roads meet they're alike. */
  private colored(strip: THREE.BufferGeometry, of: 'road' | 'line') {
    const lay = strip.getAttribute('lay');
    const known = new Map<number, THREE.Color>();
    const colors = new THREE.BufferAttribute(new Float32Array(lay.count * 3), 3);
    for (let i = 0; i < lay.count; i++) {
      const at = Math.round(lay.getY(i) / COLOR_EVERY_M);
      if (!known.has(at)) {
        const { x, z } = this.side(at * COLOR_EVERY_M, 0);
        known.set(at, this.o.roadColor!(of, x, z));
      }
      const { r, g, b } = known.get(at)!;
      colors.setXYZ(i, r, g, b);
    }
    return strip.setAttribute('color', colors);
  }

  /** Put part of the road in the scene, in stretches. `seen`: it's left out where something this big would be too small to see (m). */
  private lay(what: string, strip: () => THREE.BufferGeometry, mat: THREE.Material, { shaded = false, seen }: { shaded?: boolean; seen?: number }) {
    const all = ready(what, () => stretches(strip(), this.o.route.lengthM).map((g) => (seen ? g.deleteAttribute('normal').deleteAttribute('lay') : g)));
    for (const g of all) {
      forgetful(g);
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = shaded && !this.o.low;
      mesh.userData.each = seen;
      this.o.show(mesh);
    }
  }

  /** The verge on one side of the road (-1 left, 1 right): from its edge down to the ground, which dips beside the road (terrain.ts), and just in under it. */
  private verge(sgn: number) {
    const { terrain, grid, cover } = this.o;
    const meets = this.forks.flatMap(({ arm }) => (arm.sgn === sgn ? [arm] : []));
    const strip = this.loopStrip(sgn * ROAD_HALF, sgn * DIP_FULL_M, VERGE_UP_M, { skip: (d) => this.inTown(d), cut: (d) => this.onBridge(d) || this.pavedOn(d, sgn), also: meets.map((arm) => arm.end) });
    const ds = Array.from(strip.getAttribute('lay').array).filter((_, i) => i % 4 === 1);
    const idx = Array.from(strip.index!.array);
    const [pos, lay, says]: number[][] = [[], [], []];
    const most = DIP_FULL_M - ROAD_HALF;
    /** a corner `out` meters from the road's edge, how much it has the look of a roadside, and how high: that's `top`, but under the ground where that `buries` it. Gravel gets as far as if it were `more` meters further out */
    const corner = (d: number, out: number, roadside: number, top: number, { buries = false, more = 0 } = {}) => {
      const l = sgn * (ROAD_HALF + out);
      const { x, z } = this.side(d, l);
      pos.push(x, buries ? Math.min(top, gridHeightAt(grid, x, z) - VERGE_TUCK_M) : top, z);
      lay.push(l, d);
      says.push(...[lushAt(terrain, x, z), Math.min(1, (out + more) / most), roadside, 0].map((k) => Math.round(k * 255)));
      return lay.length / 2 - 1;
    };
    /** those halfway between two roads, where it goes neither up nor down but along them */
    const level = new Map<number, Slope>();
    /** from the edge to where it ends */
    const across = ds.map((d) => {
      const { x, y, z } = this.side(d, sgn * ROAD_HALF, VERGE_UP_M + this.tilt(d, sgn * ROAD_HALF));
      const end = terrain.vergeEnd(d, sgn);
      const full = end.l - ROAD_HALF;
      const at = (l: number) => y + ((end.y - y) * l) / full;
      if (end.between) {
        const more = SPILLS.less * Math.max(0, 1 - full / SPILLS.wide);
        corner(d, 0, 1, meets.some((arm) => among(d, arm.tip, arm.end)) ? y - VERGE_UNDER_M : y, { more });
        const { dx, dz, grade } = routeAt(this.o.route, d);
        level.set(corner(d, full + VERGES_LAP_M, 1 - full / most, end.y, { more }), { x: (dx * grade) / 100, z: (dz * grade) / 100 });
        return { out: full, at };
      }
      // a boardwalk cuts it short
      const out = terrain.lake?.byBoardwalk(x, z) ? Math.min(full, VERGE_BY_BOARDWALK_M - ROAD_HALF) : full;
      corner(d, 0, 1, y);
      corner(d, out, 1 - out / full, at(out));
      return { out, at };
    });
    // where a bridge begins or ends it's closed off, down to the bank below
    for (const [end, k] of terrain.bridges.flatMap(([a, b]) => [[a, 0], [b, 1]])) {
      const i = ds.findIndex((d) => Math.abs(d - end) < 0.02);
      if (i < 0) continue;
      const { out, at } = across[i];
      const [near, mid] = [0, out / 2].map((l) => corner(ds[i], l, 0, at(l), { buries: true }));
      const faces = [[i * 2, mid, near], [i * 2, i * 2 + 1, mid]];
      for (const [a, b, c] of faces) idx.push(...(k ? [a, c, b] : [a, b, c]));
    }
    const g = shaped(Float32Array.from(pos), Float32Array.from(lay), idx);
    g.setAttribute('verge', new THREE.BufferAttribute(Uint8Array.from(says), 4, true));
    cover.dress(g, grid, level);
    return g;
  }

  *buildRoad(): Steps {
    const t = this.o.look;
    const { roadColor } = this.o;
    this.lay('verges', () => mergeGeometries([-1, 1].map((sgn) => this.verge(sgn))), this.o.cover.laid(DIP_FULL_M - ROAD_HALF), { shaded: true });
    yield;
    const paved = asphalt(new THREE.MeshLambertMaterial({ color: roadColor ? '#ffffff' : t.road, vertexColors: !!roadColor, side: THREE.DoubleSide }), ROAD_HALF, t.gravel, !!roadColor);
    this.lay('road', () => this.surface(), paved, { shaded: true });
    yield;
    const lineMat = wornPaint(new THREE.MeshBasicMaterial({ color: roadColor ? '#ffffff' : t.line, vertexColors: !!roadColor, side: THREE.DoubleSide, ...onTop(1) }));
    this.lay('lines', () => this.lines(), lineMat, { seen: LINES_SEEN_AS_M });
    yield;
    if (this.alpine) this.buildLeaves();
  }

  /** the forks where it's this road that leaves or joins the other */
  private get leaves() {
    return this.forks.filter(({ k }) => k === 0).map(({ fork }) => fork);
  }
  /** and where it's this street that leaves another */
  private get ownMouth() {
    return this.tee?.side === this.o.route ? this.tee : undefined;
  }

  /** What you ride on, with all that's paved between it and other roads. */
  private surface() {
    const { route, roadColor } = this.o;
    const surface = route.open && roadColor ? this.besideMain(ROAD_UP_M) : this.loopStrip(-ROAD_HALF, ROAD_HALF, ROAD_UP_M, { level: true });
    // in the world roads change color from land to land, and meet
    if (!roadColor) return surface;
    const lay = surface.getAttribute('lay');
    // no dust gathers but along the edges
    const joined = (l: number, d: number): number => (l ? (Math.abs(l) !== ROAD_HALF || this.clean(d, Math.sign(l)) ? 1 : 0) : (joined(-ROAD_HALF, d) + joined(ROAD_HALF, d)) / 2);
    surface.setAttribute('joined', new THREE.BufferAttribute(Float32Array.from({ length: lay.count }, (_, i) => joined(lay.getX(i), lay.getY(i))), 1));
    const mouth = this.ownMouth;
    return this.colored(mergeGeometries([surface, ...this.leaves.map((fork) => this.between(fork, ROAD_UP_M)), ...(mouth ? [this.mouth(mouth, ROAD_UP_M)] : [])]), 'road');
  }

  /** What's painted on it. */
  private lines() {
    const { route, terrain, roadColor } = this.o;
    // where two roads meet, the lines along their edges run into each other
    const [inner, outer] = EDGE_LINE;
    const mid = (inner + outer) / 2;
    const over = (d: number, sgn: number) => {
      if (this.opens(d, sgn) || this.rounds(d)) return true;
      if (!this.atFork(d)) return false;
      const { x, z } = this.side(d, sgn * mid);
      return terrain.mainRoad(x, z).off < mid + LINES_MEET_M[0] || terrain.offBranches(x, z) < mid - LINES_MEET_M[1];
    };
    const edges = [-1, 1].map((sgn) => this.loopStrip(sgn * (sgn > 0 ? inner : outer), sgn * (sgn > 0 ? outer : inner), ROAD_UP_M + PAINT_M.edge, { cut: (d) => over(d, sgn) }));
    const onMain = (d: number) => {
      const { x, z } = this.side(d, 0);
      return this.rounds(d) || terrain.mainRoad(x, z).off < DASH_OFF_M;
    };
    const [pos, lay, idx]: number[][] = [[], [], []];
    const L = route.lengthM;
    /** a patch of paint along a line on the road, from `left` to `right` of it */
    const patch = (line: { d: number; l: number }[], left: number, right: number) => {
      line.forEach(({ d, l: mid }, i) => {
        const n = pos.length / 3;
        for (const l of [mid + left, mid + right]) {
          const { x, y, z } = this.side(d, l, ROAD_UP_M + PAINT_M.middle);
          pos.push(x, y, z);
          lay.push(l, d);
        }
        if (i) idx.push(n - 2, n - 1, n, n - 1, n + 1, n);
      });
    };
    // center dashes, which bend with the road, and crosswalks, which don't
    for (let d = 0; d < L - DASH.long - 1; d += DASH.every) if (!onMain(d) && !onMain(d + DASH.long)) patch(middleLine(route, d, d + DASH.long), -DASH.half, DASH.half);
    for (const c of crosswalksOf(route)) for (const { from, to, left, right } of stripes(c)) patch(pointsAlong(route, from, to, true).map((d) => ({ d, l: 0 })), left, right);
    // and chevrons between this road and another, or what's painted on the mouth of a street
    for (const { d, sides: [near, far] } of [...this.leaves.flatMap((fork) => fork.stripes), ...(this.ownMouth?.paint ?? [])])
      near.forEach((_, i) => {
        const n = pos.length / 3;
        for (const { x, y, z } of [near[i], far[i]]) {
          pos.push(x, y + ROAD_UP_M + PAINT_M.middle, z);
          lay.push(0, d);
        }
        if (i) idx.push(n - 2, n - 1, n, n - 1, n + 1, n);
      });
    const lines = mergeGeometries([...edges, ...(idx.length ? [shaped(Float32Array.from(pos), Float32Array.from(lay), idx)] : [])]);
    return roadColor ? this.colored(lines, 'line') : lines;
  }

  /** Grass and flowers by the road, clear of the crowds, the landmarks and the railway. */
  buildMeadow() {
    const tr = this.o.terrain;
    const ground = (d: number, l: number) => {
      const p = this.side(d, l);
      if (!tr.clearOfRoad(p.x, p.z, ROAD_HALF + 0.5) || this.inCrowd(d, l) || inField(this.fields, d, l, 0.4) || this.onPlots?.has(p.x, p.z, 0.4)) return null;
      if (Math.abs(l) < 6 && onCrosswalk(this.o.route, d, 0.4)) return null;
      // another road has grass of its own, and there's none on the pavement between the two
      if (!tr.mine(p.x, p.z) || this.forks.some(({ fork }) => onFork(fork, p.x, p.z, 0.4))) return null;
      if (tr.lake?.noGrass(p.x, p.z) || tr.lake?.isParkside(p.x, p.z) || tr.lots.some((o) => o.isMown(p.x, p.z)) || tr.ember?.isKept(p.x, p.z) || tr.jade?.isKept(p.x, p.z) || tr.taken(p.x, p.z) || onPath(this.paths, p.x, p.z)) return null;
      if (blocked(this.standing.at(p.x, p.z), p.x, p.z) || (tr.rail?.nearest(p.x, p.z)?.dist ?? Infinity) < 9) return null;
      if ((tr.water(p.x, p.z)?.edge ?? Infinity) < 2.2) return null;
      // on the shoulder, or the ground where that's higher
      const y = gridHeightAt(this.o.grid, p.x, p.z);
      p.y = Math.abs(l) < DIP_FULL_M && !this.onBridge(d, 5) ? tr.vergeAt(d, l) : y;
      return p;
    };
    this.meadow = new Meadow({ id: this.o.route.land, lengthM: this.o.route.lengthM, at: (d) => routeAt(this.o.route, d), ground, climbed: this.alpine ? (y) => this.climbed(y) : undefined, wind: this.o.wind });
    this.o.show(moves(this.meadow.group));
  }

  /** Fallen leaves along both edges of the road, as far up as the autumn trees go. */
  private buildLeaves() {
    const rand = rng(61);
    const N = Math.round((this.o.low ? 3500 : 9000) * this.share);
    const leaves = new THREE.InstancedMesh(new THREE.CircleGeometry(0.13, 4).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), N);
    const tones = ['#c8612f', '#d98c2b', '#a8432c', '#e0a03a'].map((h) => new THREE.Color(h));
    const m = new THREE.Matrix4();
    let n = 0;
    for (let i = 0; i < N; i++) {
      // thickest at the very edge
      const p = this.side(rand() * this.o.route.lengthM, (rand() < 0.5 ? -1 : 1) * (ROAD_HALF - 0.05 - rand() ** 2 * 1.3), 0.1);
      const [turn, tone] = [rand() * Math.PI * 2, tones[Math.floor(rand() * tones.length)]];
      if (this.climbed(p.y) > LEAVES_TO) continue;
      leaves.setMatrixAt(n, m.makeRotationY(turn).setPosition(p));
      leaves.setColorAt(n++, tone);
    }
    leaves.count = n;
    this.o.show(leaves);
  }

  /** the landmarks that what's planted keeps off as it's dealt out */
  private get kept() {
    return this.o.plan.filter((p) => !LATER.includes(p.kind));
  }

  /** Is a spot on the ground of the water park, the airfield, the castle's faire or the stone circle, or within `margin` of it? (LATER) */
  private onLater(x: number, z: number, margin: number) {
    const { lake, lots } = this.o.terrain;
    return !!lake?.isParkside(x, z, margin) || lots.some((o) => o.keeps(x, z, margin));
  }
  /** Is it off all of those from `from` to `to` along the road? */
  private offLater(l: number, from: number, to = from, margin = 0) {
    const { lake, lots } = this.o.terrain;
    if (!lake && !lots.length) return true;
    for (let d = from; d <= to; d += 4) {
      const { x, z } = this.side(d, l);
      if (this.onLater(x, z, margin)) return false;
    }
    return true;
  }

  /** where the crowds stand (landmarks.ts), which trees and rocks keep clear of */
  private inCrowd(d: number, l: number) {
    if (Math.abs(l) > 9) return false;
    return this.crowds.some(([a, b]) => within(this.o.route, d, a - 3, b + 3));
  }

  /** has the road at d climbed out of the autumn woods, or into the snow? Or is it near the harbor, or up on the cliffs? */
  private zoneAt(d: number): Zone | null {
    const { lake } = this.o.terrain;
    const { x, y, z } = routeAt(this.o.route, d);
    if (lake) return lake.town(x, z) < HARBOR_M ? 'harbor' : y - lake.level > CLIFFS_UP_M ? 'cliffs' : null;
    const up = this.alpine ? this.climbed(y) : 0;
    return snowiness(up) > 0.4 ? 'snow' : up > LEAVES_TO ? 'bare' : null;
  }

  /**
   * Is there room beside the road, `l` meters to the right at d, for a wall or whatever else goes there (roadside.ts)?
   * It stays `off` meters from what's kept clear round the huts and such.
   */
  private roomBeside(d: number, l: number, margin: number, off = 6) {
    const { terrain: tr, route: r } = this.o;
    const { x, z } = this.side(d, l);
    if (!tr.clearOfRoad(x, z, Math.min(Math.abs(l), 9) - 0.6) || tr.isZigzag(x, z)) return false;
    // beside the road it leaves or joins, there's what that one has
    if (tr.mainRoad(x, z).off < BY_ROAD_M + margin) return false;
    if (blocked(this.standing.at(x, z), x, z, margin) || tr.taken(x, z, margin) || this.crowds.some(([a, b]) => within(r, d, a - 12, b + 12))) return false;
    if (sceneryOf(r).avenues.some(([a, b]) => d > a - 12 && d < b + 12) || gatesFor(r).some((g) => Math.abs(lapPos(r, d - g.d + 40) - 40) < 8)) return false;
    if ((tr.rail?.nearest(x, z)?.dist ?? Infinity) < 12 + margin || (tr.water(x, z)?.edge ?? Infinity) < 2.5 + margin) return false;
    if (tr.river && tr.river.bridgeDist(x, z) < 26) return false;
    if (tr.lake && (tr.lake.noGrass(x, z) || tr.lake.town(x, z) < 14 || tr.lake.isResort(x, z, 10))) return false;
    if ((tr.ember ?? tr.jade)?.isKept(x, z, off + margin) || onPath(this.paths, x, z, margin) || this.onBridge(d, 14)) return false;
    // not on the edge of a steep bank
    return Math.abs(tr.vergeAt(d, l) - tr.vergeAt(d, l + Math.sign(l) * 2)) < 1.1;
  }

  /** Could crops grow there, `l` meters right of the road at d? Only on level ground, off everything else there is. */
  private roomForField(d: number, l: number) {
    const { terrain: tr, route: r } = this.o;
    const { x, z } = this.side(d, l);
    // on a loop, or round a bend, it may be nearer another stretch of the road
    if ((tr.jade && !tr.jade.isFarmed(d)) || tr.nearest(x, z).dist < Math.abs(l) - 1.5 || tr.isZigzag(x, z) || (this.alpine && this.zoneAt(d))) return false;
    if (this.boathouses.some((b) => Math.hypot(b.x - x, b.z - z) < BOATHOUSE_R + 3) || onPath(this.paths, x, z, 1)) return false;
    if (blocked(this.standing.at(x, z), x, z, 3) || tr.taken(x, z, 4) || sceneryOf(r).avenues.some(([a, b]) => d > a - 20 && d < b + 20)) return false;
    if ((tr.rail?.nearest(x, z)?.dist ?? Infinity) < 13 || (tr.water(x, z)?.edge ?? Infinity) < 6) return false;
    if (tr.river && tr.river.bridgeDist(x, z) < 40) return false;
    if (tr.lake && (tr.lake.noGrass(x, z) || tr.lake.town(x, z) < 20 || tr.lake.isResort(x, z, 14))) return false;
    if ((tr.ember ?? tr.jade)?.isKept(x, z, 8) || this.onBridge(d, 20)) return false;
    const [y, out, on] = [tr.heightAt(x, z), this.side(d, l + Math.sign(l) * 5), this.side(d + 5, l)];
    return Math.abs(tr.heightAt(out.x, out.z) - y) < 1.1 && Math.abs(tr.heightAt(on.x, on.z) - y) < 0.9;
  }

  /** Hollowbrook's patchwork, and the rows of plants at the front of whatever is right by the road. */
  private planPlots() {
    const { route: r, terrain: tr, grid, plan } = this.o;
    // whatever lies low, or has a crop of its own
    const low = plan.filter((p) => SEEN_OVER.includes(p.kind)).map((p) => {
      const at = routeAt(r, p.d);
      return { d: p.d, side: Math.sign((p.z - at.z) * at.dx - (p.x - at.x) * at.dz) };
    });
    this.plots = planPatchwork({
      lengthM: r.lengthM,
      high: (d, l) => {
        const { x, y, z } = this.side(d, l);
        return gridHeightAt(grid, x, z) - y;
      },
      low: (side, from, to) => low.some((p) => p.side === side && p.d > from - 40 && p.d < to + 160),
      room: (d, l) => {
        const { x, z } = this.side(d, l);
        if (tr.nearest(x, z).dist < Math.abs(l) - 1.5) return false;
        if (blocked(this.standing.at(x, z), x, z, 8) || tr.taken(x, z, 7) || onPath(this.paths, x, z, 6)) return false;
        return (tr.rail?.nearest(x, z)?.dist ?? Infinity) > 16 && (tr.water(x, z)?.edge ?? Infinity) > 12;
      },
    }).filter((p) => Array.from({ length: Math.ceil((p.far - p.near) / 8) + 1 }, (_, i) => Math.min(p.far, p.near + i * 8)).every((l) => this.offLater(p.side * l, p.from, p.to, 8)));
    this.fields = this.plots.flatMap((p) => (p.along || p.near > PLANTS_WITHIN_M || p.crop === 'hay' || p.crop === 'plowed' ? [] : [{ ...p, crop: p.crop as Crop, far: Math.min(p.far, p.near + (p.near < ROWS.by ? ROWS.deep : ROWS.fewer)) }]));
  }

  /** A few trees by the long ponds, at the far shore and the ends, where they don't hide the water from the road. */
  private treesByPonds(woods: Wood[]): TreeSpec[] {
    const { terrain: tr, plan } = this.o;
    const leafy = woods.filter((w) => !isEvergreen(w.kind));
    return plan.flatMap(({ x, z, seed, water }) => {
      if (!water || water.rounds.length < 2) return [];
      const rand = rng(seed + 9);
      const { rim, longM } = outlineOf(water.rounds, 0);
      const out: TreeSpec[] = [];
      for (let tries = 0, groups = 0; tries < 20 && groups < POND_GROVES; tries++) {
        const [at, n, wood] = [rand(), 1 + Math.floor(rand() * 3), pickWood(leafy, rand())];
        if (tr.nearest(x + rim(at).x, z + rim(at).z).dist < tr.nearest(x, z).dist + 6) continue;
        groups++;
        for (let i = 0; i < n; i++) {
          const edge = rim((at + (i * 7) / longM) % 1);
          const far = 1 + (5 + rand() * 9) / Math.hypot(edge.x, edge.z);
          const [tx, tz] = [x + edge.x * far, z + edge.z * far];
          const [h, girth] = [6 + rand() * 6, 0.9 + rand() * 0.25];
          if (out.some((o) => Math.hypot(o.x - tx, o.z - tz) < canopy(o.kind, o.h, o.girth) + canopy(wood.kind, h, girth))) continue;
          out.push({ kind: wood.kind, x: tx, y: tr.heightAt(tx, tz), z: tz, h, girth, rot: rand() * Math.PI * 2, color: new THREE.Color(wood.colors[Math.floor(rand() * wood.colors.length)]) });
        }
      }
      return out;
    });
  }

  /**
   * Woods up on the slopes, in long belts a little way off the road, so that you ride through open land with forest over it.
   * `share`: how thick they are.
   */
  private *plantWoods(share: number, plant: (d: number, l: number, main: Wood) => void, pick: (d: number) => Wood, rand: () => number): Steps {
    const { route, terrain } = this.o;
    const steps = Math.ceil(route.lengthM / WOOD_EVERY_M) * 2;
    for (let i = 0; i < steps; i++) {
      yield;
      // some open slopes stay
      if (rand() < 0.2) continue;
      const [d, side] = [((i >> 1) + rand()) * WOOD_EVERY_M, i % 2 ? 1 : -1];
      const road = routeAt(route, d).y;
      // of a few spots, the one that stands highest over the road, as you see it
      let [l, best] = [0, -Infinity];
      for (let tries = 0; tries < 5; tries++) {
        const out = 58 + rand() * 80;
        const at = this.side(d, side * out);
        const steep = (terrain.heightAt(at.x, at.z) - road) / out;
        if (steep > best) [l, best] = [out, steep];
      }
      // on the level only well away from the road, where they close off the view rather than block it
      if (best < 0.06) l = Math.max(l, 130);
      const [wide, deep] = [70 + rand() * 70, 20 + rand() * 20];
      const main = pick(d);
      for (let left = Math.round(((wide * deep) / WOOD_TREE_M2) * share); left > 0; left--) {
        const [a, out] = [rand() * Math.PI * 2, Math.sqrt(rand())];
        plant(d + Math.cos(a) * out * wide, side * Math.max(38, l + Math.sin(a) * out * deep), main);
      }
    }
  }

  /** The paths, walls and fields along the road, which come before anything is planted, on this road or any other. */
  *planBeside(): Steps {
    ({ boathouses: this.boathouses, paths: this.paths, alongRoad: this.alongRoad, fields: this.fields, plots: this.plots } = yield* readyInSteps('beside', () => this.beside()));
    if (this.o.route.land === 'rolling') this.onPlots = new Plots(this.o.route, this.plots);
  }

  private *beside() {
    this.boathouses = planBoathouses(this.o.route, this.o.terrain, this.o.plan);
    this.paths = yield* pathsFor(this.o.route, this.o.terrain, this.o.plan, this.boathouses);
    const hides = this.o.terrain.jade ? HIDES.map((o): Run => ({ ...o, kind: 'bambooFence', seed: 0 })) : [];
    const { runs, finds } = planRoadside(this.o.route.land, this.o.route.lengthM, (d, l, margin) => this.roomBeside(d, l, margin), (d) => this.zoneAt(d), hides);
    finds.push(...planByPaths(this.o.route, this.paths, (d, l, margin) => this.roomBeside(d, l, margin, -4)));
    this.alongRoad = { runs: runs.filter((o) => this.offLater(o.side * RUN_L, o.from, o.to)), finds: finds.filter((o) => this.offLater(o.l, o.d, o.d, FIND_R)) };
    const { land, lengthM } = this.o.route;
    if (land === 'rolling') this.planPlots();
    else this.fields = planFields(land, lengthM, (d, l) => this.roomForField(d, l)).filter((f) => this.offLater(f.side * f.near, f.from, f.to, 6));
    const { boathouses, paths, alongRoad, fields, plots } = this;
    return { boathouses, paths, alongRoad, fields, plots };
  }

  /**
   * `others`: the trees along the roads before it, which these keep clear of, and then join.
   * `plots`: Hollowbrook's, which other roads' trees keep off as well.
   */
  *buildTrees(others: Thicket, plots?: Plots): Steps {
    this.onPlots = plots;
    const { river } = this.o.terrain;
    if (river) this.riverside = planRiverside(river);
    const { trees, stones } = yield* readyInSteps('trees', () => this.plant(others));
    for (const t of trees) others.plant(t);
    this.trees = trees;
    yield;
    this.strew(stones);
  }

  /** Where the trees and stones are, and what each is like. */
  private *plant(others: Thicket): Steps<{ trees: TreeSpec[]; stones: Stone[] }> {
    const r = this.o.route;
    const tr = this.o.terrain;
    const [rand, swap] = [rng(42), rng(87)];
    // a long lap needs more
    const N = Math.round((this.o.low ? 2800 : 6400) * (tr.ember ? 1.35 : tr.jade ? 1.2 : 1) * this.share);
    const woods = WOODS[r.land];
    const woodsAt = (d: number) => (tr.jade ? JADE_WOODS[tr.jade.part(d)] : woods);
    const evergreens = woods.filter((w) => isEvergreen(w.kind));
    const stems = STEMS.map((c) => asNumber(new THREE.Color(c)));
    const trees: TreeSpec[] = [];
    const thicket = new Thicket();
    const landmarks = this.kept;
    for (const { d, l } of avenueSpots(r)) {
      const { x, z } = this.side(d, l);
      thicket.add(x, z, POPLAR_R, 'round');
    }
    // what they're planted by; the woods further off have dice of their own, so that they leave everything else where it was
    let luck = rand;
    const plant = (d: number, l: number, wood = pickWood(woodsAt(d), luck())) => {
      if (hidesLandmark(r, landmarks, d, l)) return;
      const { x, z } = this.side(d, l);
      if ((tr.lake ?? tr.ember ?? tr.jade)?.noTrees(x, z, luck())) return;
      if (!tr.mine(x, z) || tr.taken(x, z, 6)) return;
      const y = tr.heightAt(x, z);
      const up = this.alpine ? this.climbed(y) : 0;
      if (this.alpine) {
        if (luck() > treeShare(up)) return;
        if (!evergreens.includes(wood) && luck() < evergreen(up)) wood = pickWood(evergreens, luck());
      }
      const line = tr.rail?.nearest(x, z);
      if (line) {
        // off the railway, and few between it and the road, so the train can be seen
        const between = tr.nearest(x, z).dist + line.dist < RAIL_OFF_M + 6;
        if (line.dist < 14 || (between && luck() < 0.75)) return;
      }
      const water = tr.water(x, z);
      if (water) {
        // none in the river, and few between it and the road, so the water can be seen
        const road = tr.nearest(x, z).dist;
        if (water.edge < 5 || (road + water.edge < 115 && road < 105 && luck() < 0.88)) return;
        if (tr.river && tr.river.bridgeDist(x, z) < 45) return;
      }
      if (r.land === 'jade') wood = inGroves(wood, woodsAt(d), x, z, swap());
      let h = (wood.kind === 'bamboo' ? 8.5 + luck() * 6 : 5 + luck() * 9) * treeHeight(up);
      const girth = 0.9 + luck() * 0.25;
      const top = topOf(wood.kind);
      // smaller beside a tree of another sort, or not here at all
      const reach = canopy(wood.kind, h, girth);
      // on Jadewater's roads those of the others count too: bamboo with no room there grows elsewhere
      h *= Math.min(thicket.fit(x, z, reach, top), r.land === 'jade' ? others.fit(x, z, reach, top) : 1);
      if (!h) return;
      const w = canopy(wood.kind, h, girth);
      // keep the whole canopy off the road (and on a loop, off every stretch of it, not just the one it was placed by)
      if (!tr.clearOfRoad(x, z, ROAD_HALF + 1 + w)) return;
      if (blocked(this.standing.at(x, z), x, z, w + 2) || this.inCrowd(d, l - Math.sign(l) * w)) return;
      const color = new THREE.Color(wood.colors[Math.floor(luck() ** 1.4 * wood.colors.length)]);
      thicket.add(x, z, w, top);
      trees.push({ kind: wood.kind, x, y, z, h, girth, rot: luck() * Math.PI * 2, color, snow: snowiness(up) * 0.8, second: stems[trees.length % stems.length] });
    };
    if (tr.ember) {
      const n = N * 0.36;
      for (let tries = 0; trees.length < n && tries < n * 4; tries++) {
        if (tries % 100 === 0) yield;
        const [a, b] = WOODS_AT[rand() < 0.5 ? 0 : 1];
        plant(a + rand() * (b - a), (rand() < 0.5 ? -1 : 1) * (9 + rand() ** 1.5 * 75));
      }
    }
    // the bamboo stands close, right up to the road, and comes first: other trees only stand where it leaves room
    if (tr.jade) {
      const n = N * 0.24;
      for (let tries = 0; trees.length < n && tries < n * 4; tries++) {
        if (tries % 100 === 0) yield;
        plant(BAMBOO_AT[0] + rand() * (BAMBOO_AT[1] - BAMBOO_AT[0]), (rand() < 0.5 ? -1 : 1) * (6 + rand() ** 1.5 * 70), BAMBOO);
      }
    }
    // half stand anywhere, thinning out away from the road; the rest grow in groves near it, between the landmarks
    for (let tries = 0; trees.length < N * (tr.ember ? 0.68 : tr.jade ? 0.62 : 0.5) && tries < N * 2; tries++) {
      if (tries % 100 === 0) yield;
      plant(rand() * r.lengthM, (rand() < 0.5 ? -1 : 1) * (9 + rand() ** 1.6 * 320));
    }
    for (let tries = 0; trees.length < N && tries < N; tries++) {
      if (tries % 20 === 0) yield;
      const d = rand() * r.lengthM;
      const side = rand() < 0.5 ? -1 : 1;
      const l = side * (16 + rand() ** 1.4 * 110);
      const size = 8 + rand() * 18;
      // mostly one kind of tree to a grove
      const main = pickWood(woodsAt(d), rand());
      for (let n = 4 + Math.floor(rand() * 9); n > 0 && trees.length < N; n--) {
        const a = rand() * Math.PI * 2;
        const out = Math.sqrt(rand()) * size;
        plant(d + Math.cos(a) * out, side * Math.max(9, Math.abs(l + Math.sin(a) * out)), rand() < 0.65 ? main : undefined);
      }
    }
    yield* this.plantWoods(WOODED[r.land] * (this.o.low ? 0.45 : 1), (d, l, main) => plant(d, l, luck() < 0.7 ? main : undefined), (d) => pickWood(woodsAt(d), luck()), (luck = rng(77)));
    trees.push(...this.treesByPonds(woods));
    // none in a wall, or in front of what's by the road
    const crops = this.fields.flatMap((f) => {
      // a spot every few meters, close enough together that no trunk fits between
      const spots: { x: number; z: number }[] = [];
      for (let d = f.from; d <= f.to; d += 4) for (let l = f.near; l <= f.far; l += 4) spots.push(this.side(d, f.side * l));
      return spots;
    });
    const kept = [
      ...this.alongRoad.runs.flatMap((o) => Array.from({ length: Math.ceil((o.to - o.from) / 1.5) + 1 }, (_, i) => ({ ...this.side(Math.min(o.to, o.from + i * 1.5), o.side * RUN_L), r: 0.6 }))),
      ...this.alongRoad.finds.map((o) => ({ ...this.side(o.d, o.l), r: FIND_R })),
    ];
    const rows = new Near(() => REACH_M + POPLAR_R, avenueRows(r).map(({ d, l }) => this.side(d, l)), 16);
    const [cropsBy, keptBy] = [new Near(() => 3 + REACH_M, crops, 16), new Near((o: { x: number; z: number; r: number }) => o.r + REACH_M, kept, 16)];
    const flown = tr.airfield && new Near((o: { r: number }) => o.r + REACH_M, lowSpots(tr.airfield), 16);
    const inWay = (t: TreeSpec) => {
      const wide = canopy(t.kind, t.h, t.girth);
      if (this.onLater(t.x, t.z, wide + 2)) return true;
      if (flown?.at(t.x, t.z).some((o) => t.y + t.h > o.top && (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < (o.r + wide) ** 2)) return true;
      // how wide it is low down: its branches, the stems of a clump, or a trunk
      const w = isEvergreen(t.kind) ? wide * 0.8 : t.kind === 'bamboo' ? wide * 0.5 : 0.7;
      if (this.boathouses.some((b) => Math.hypot(b.x - t.x, b.z - t.z) < BOATHOUSE_R + w) || onPath(this.paths, t.x, t.z, w) || this.onPlots?.has(t.x, t.z, 1 + w)) return true;
      if (tr.rail && inStation(tr.rail, t.x, t.z, wide)) return true;
      if (tr.river && onRiverside(tr.river, this.riverside, t.x, t.z, wide)) return true;
      const out = tr.nearest(t.x, t.z).dist;
      const reach = wide + POPLAR_R + 0.4;
      if (out < 9 + reach && rows.at(t.x, t.z).some((o) => (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < reach ** 2)) return true;
      if (out < 70 && cropsBy.at(t.x, t.z).some((o) => (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < (3 + w) ** 2)) return true;
      return out < 30 && keptBy.at(t.x, t.z).some((o) => (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < (o.r + w) ** 2);
    };
    const left = thinOut(trees.filter((t) => !inWay(t)), others).map((t) => rounded(t, ['x', 'y', 'z', 'h', 'girth', 'rot', 'snow']));
    yield;

    const R = Math.ceil(520 * this.share);
    const stones: Stone[] = [];
    for (let tries = 0; stones.length < R && tries < R * 3; tries++) {
      const d = rand() * r.lengthM;
      const l = (rand() < 0.5 ? -1 : 1) * (7 + rand() * 120);
      const p = this.side(d, l);
      const s = 0.4 + rand() ** 2 * 3;
      if (!tr.clearOfRoad(p.x, p.z, 5 + s)) continue;
      if (!tr.mine(p.x, p.z) || tr.taken(p.x, p.z, s) || blocked(this.standing.at(p.x, p.z), p.x, p.z, s + 1) || this.inCrowd(d, l - Math.sign(l) * s)) continue;
      const [rx, ry, rz] = [rand() * 3, rand() * 3, rand() * 3];
      if ((tr.rail?.nearest(p.x, p.z)?.dist ?? Infinity) < 11 + s) continue;
      if ((tr.water(p.x, p.z)?.edge ?? Infinity) < s) continue;
      if ((tr.ember ?? tr.jade)?.isKept(p.x, p.z, s) || onPath(this.paths, p.x, p.z, s) || inField(this.fields, d, l, s) || this.onPlots?.has(p.x, p.z, s)) continue;
      if (tr.lake && (tr.lake.town(p.x, p.z) < 6 || tr.lake.isResort(p.x, p.z, 6))) continue;
      if (this.onLater(p.x, p.z, s + 1) || keptBy.at(p.x, p.z).some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + s)) continue;
      const y = tr.heightAt(p.x, p.z);
      const snowed = this.snowy(y);
      stones.push(rounded({ x: p.x, y, z: p.z, size: s, snowed, ...(snowed ? { rx: 0, ry: ry * 2, rz: 0, snow: 0 } : { rx, ry, rz, snow: this.alpine ? snowiness(this.climbed(y)) * 0.6 : 0 }) }, ['x', 'y', 'z', 'size', 'rx', 'ry', 'rz', 'snow']));
    }
    return { trees: left, stones };
  }

  /** The stones that lie there. */
  private strew(stones: Stone[]) {
    const [stone, snow, c] = [new THREE.Color('#8d877c'), new THREE.Color(SNOW), new THREE.Color()];
    const [m, q] = [new THREE.Matrix4(), new THREE.Quaternion()];
    const [bare, snowed] = [false, true].map((is) => stones.filter((s) => s.snowed === is));
    const put = (mesh: THREE.InstancedMesh, all: Stone[], colored: boolean) => {
      all.forEach(({ x, y, z, rx, ry, rz, size, snow: white }, i) => {
        mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(size, size * 0.7, size)));
        if (colored) mesh.setColorAt(i, c.copy(stone).lerp(snow, white));
      });
      mesh.castShadow = !this.o.low;
      this.o.show(mesh);
    };
    if (bare.length) put(scatteredStones(bare.length, this.o.low), bare, true);
    if (snowed.length) snowedStones(snowed.length).forEach((mesh, i) => put(mesh, snowed, !i));
  }

  /** A sprint on the road: a green start line, green edge lines through it, and a checkered finish line. */
  private buildSprintPaint() {
    const pos: number[] = [];
    const col: number[] = [];
    const c = new THREE.Color();
    const patch = (from: number, to: number, l0: number, l1: number, color: string) => {
      c.set(color);
      const ds = pointsAlong(this.o.route, from, to, to - from < 1);
      for (let i = 1; i < ds.length; i++) {
        const p = [ds[i - 1], ds[i]].flatMap((d) => [l0, l1].map((l) => this.side(d, l, ROAD_UP_M + PAINT_M.sprint)));
        for (const k of [0, 1, 2, 1, 3, 2]) {
          pos.push(p[k].x, p[k].y, p[k].z);
          col.push(c.r, c.g, c.b);
        }
      }
    };
    for (const s of segmentsOf(this.o.route, 'sprint')) {
      patch(s.startM - 0.4, s.startM + 0.4, -ROAD_HALF, ROAD_HALF, '#2ecc71');
      for (const sg of [-1, 1]) patch(s.startM, s.endM, sg * 3.1, sg * 3.25, '#2ecc71');
      // two rows of squares across the road
      const n = 10;
      const w = (2 * ROAD_HALF) / n;
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < n; i++) patch(s.endM - 0.7 + row * 0.7, s.endM + row * 0.7, -ROAD_HALF + i * w, -ROAD_HALF + (i + 1) * w, (i + row) % 2 ? '#f5f5f0' : '#151515');
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.o.show(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, ...onTop(2) })));
  }

  /** A column of light beside the road. */
  private beacon(d: number, color: string, h: number) {
    // on the right, unless another road goes off there
    const right = this.side(d, 6.5);
    const p = this.o.terrain.offOthers(right.x, right.z) < 6 ? this.side(d, -6.5) : right;
    this.beacons.push({ at: p, color, h });
  }

  private *buildMarkers(): Steps {
    const r = this.o.route;
    for (const s of r.segments) if (SEGMENT_KINDS[s.kind].uphill) this.beacon(s.endM, SEGMENT_KINDS[s.kind].color, 60);
    this.buildSprintPaint();
    yield;
    this.signs = new Signs({ route: r, terrain: this.o.terrain, dusk: this.o.dusk, low: this.o.low, snowy: this.snowy });
    yield* this.signs.build();
    this.o.show(this.signs.group);
  }
}
