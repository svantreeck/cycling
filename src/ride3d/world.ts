/**
 * The 3D world for one route: a low-poly three.js scene built entirely from the route at load time (no assets).
 *
 * The road is one closed strip, so a lap runs straight into the next with nothing to line up. The ground is a
 * heightfield from terrain.ts, cut into tiles so the GPU skips what's off screen. Background mountains stand outside
 * the modeled ground, so they can never rise through the road.
 */
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { facingAt, lapPos, routeAt, segmentsOf, type Route } from '../game/routes';
import { SEGMENT_KINDS } from '../game/segments';
import type { CameraMode, SkyTheme } from '../settings';
import { shotFor } from './chase';
import { WOODS_AT } from './ember/land';
import { onPath, type DoorPath } from './pathPlan';
import { buildPaths, pathsFor } from './paths';
import { Stage, type StageBase } from './stage';
import { EmberScene } from './ember/scene';
import { canDrawEffects, Effects, lively, small, tagSmall } from './effects';
import { Crowd } from './crowd';
import { FarParts, FIRST_LAYER } from './farParts';
import { avenueSpots, blocked, crowdZones, hidesLandmark, makeRoom, planLandmarks, POPLAR_R, SCENERY, type Placed } from './landmarkPlan';
import { Landmarks } from './landmarks';
import { buildHorizon, FAR_M } from './horizon';
import { BOATHOUSE_R, planBoathouses, type Boathouse } from './lake/boathouses';
import { LakeScene } from './lake/scene';
import { CHARACTER, evergreen, LEAVES_TO, LOOK, snowiness, treeHeight, treeShare, type SceneLook } from './looks';
import { ghostCadence, type GhostState } from './ghost';
import { GhostModel } from './ghostModel';
import { pick, rng } from './kit';
import { scatteredStones } from './rocks';
import { Farmland, inField, planFields, type Field } from './farmland';
import { Roadside } from './roadside';
import { FIND_R, planRoadside, RUN_L, type RoadsidePlan, type Zone } from './roadsidePlan';
import { asphalt, wornPaint } from './asphalt';
import { groundCover, type GroundKind, SANDY } from './groundCover';
import { Meadow, shoreline } from './meadow';
import { asLight, setLights } from './lights';
import { detailFor, type Detail, type Quality } from './quality';
import { RAIL_OFF_M } from './rail';
import { Railway } from './railway';
import { inStation } from './station';
import { Reflections } from './reflections';
import type { Look } from '../game/look';
import { RiderModel } from './rider';
import { PacerModel } from './pacerModel';
import type { PacerState } from './pacerView';
import { RiderShadow } from './riderShadow';
import { disposeTree } from './riderParts';
import { onRiverside, planRiverside, type Riverside } from './riverside';
import { RiverScene } from './riverScene';
import { gatesFor, Signs } from './signs';
import { RoadPaint } from './roadPaint';
import { SunShadow, tellSharp } from './sunShadow';
import { slim } from './slim';
import { Sky, skyDir } from './sky';
import { mountainside, SNOW } from './snowline';
import { depthMaterials, shadowsOf } from './shaders';
import { breathe, inSlices, type Steps } from './steps';
import { DIP_FULL_M, FINE, gridHeightAt, gridInSteps, smooth, Terrain, type TerrainGrid } from './terrain';
import { canopy, Forest, isEvergreen, pickWood, Thicket, WOODS, type TreeSpec } from './trees';
import { Wind } from './wind';
import type { GradeSeg, GuideSeg } from './guide';

/**
 * Nothing closer to the camera than this is drawn. The smaller it is, the worse far-off heights can be told apart: at 0.1
 * the lake flickered with the ground under it.
 */
const NEAR_M = 0.6;
/** how far from the camera shadows reach; they fade in over the last few meters, too far off to notice */
const SHADOW_FAR_M = 200;
/** each of the two shadow maps is this many pixels square */
const SHADOW_MAP_PX = 2048;
/** on ultra a third covers only this far from each camera, sharp enough for the shadows by your wheels: past the rider, and little more */
const SHARP_M: Record<CameraMode, number> = { flow: 18, low: 15, heli: 46 };

export interface WorldOpts {
  theme: SkyTheme;
  camera: CameraMode;
  look: Look;
  quality: Quality;
}

export interface FrameState {
  d: number;
  /** m/s */
  v: number;
  cadence: number;
  /** power as a fraction of FTP; null when there's no ride on */
  powerFrac: number | null;
  /** the power to ride at, likewise, if there is one */
  target: number | null;
  /** what's coming, painted on the road: its gradient, and a workout's steps */
  grades: GradeSeg[];
  guide: GuideSeg[];
  /** the rider setting the pace of your best time, when there is one */
  ghost?: GhostState | null;
  /** the pacer, while there is one */
  pacer?: PacerState | null;
}

/** the ghost rides this far to your right (m) */
const GHOST_L = 1.1;
const ROAD_HALF = 3.5;
/** the finer ground by water: rock where it's this steep (the up part of its normal) */
const STEEP = 0.72;
const CLIFF = ['#8b8377', '#7f786d', '#968d80', '#746e65'];
/** what lies beside the road is a fisherman's this near Silvermere's town, and a walker's this far above its lake (m) */
const HARBOR_M = 450;
const CLIFFS_UP_M = 14;
/** the roadside grass ends here where there's a boardwalk, under it (m from the middle of the road) */
const VERGE_BY_BOARDWALK_M = 8;
/** terrain mesh spacing (m) */
export const GRID_HIGH_M = 16;
export const GRID_LOW_M = 24;

interface Ground {
  terrain: Terrain;
  plan: Placed[];
  grid: TerrainGrid;
}

/** the ground of every route seen so far, by route and mesh spacing: the same every time, and slow to work out */
const grounds = new Map<string, Ground>();

function* groundOf(route: Route, step: number): Steps<Ground> {
  const key = `${route.id} ${step}`;
  const known = grounds.get(key);
  if (known) return known;
  const terrain = new Terrain(route);
  yield;
  // landmarks are placed first: ponds dig into the ground, and trees keep off them all
  const plan = planLandmarks(route, terrain);
  makeRoom(terrain, plan);
  yield;
  const ground = { terrain, plan, grid: yield* gridInSteps(terrain, step) };
  grounds.set(key, ground);
  return ground;
}

/** loading draws the route from places this far apart (m): near enough together to have everything in view from one or another */
const LOOK_EVERY_M = 250;
/** how much of loading is building, rather than drawing it all once */
const BUILD_SHARE = 0.5;

/** the parts of three.js's shader programs that its types leave out */
interface Program {
  isReady(): boolean;
  destroy(): void;
}

/** how far along loading is, 0…1, and what it's doing */
export type Progress = (share: number, doing: string) => void;

/** parts of buildings that look smaller than this are left out (pixels across, farParts.ts) */
const LEAVE_OUT_PX = { low: 1.5, high: 1, ultra: 1 };

/**
 * One route's scene. Making one only starts the renderer: `load` builds the rest a little at a time, or finish(build())
 * all at once.
 */
export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private far: FarParts;
  readonly camera = new THREE.PerspectiveCamera(60, 1, NEAR_M, FAR_M);
  private crowd = new Crowd(this.camera);
  terrain!: Terrain;
  private rider!: RiderModel;
  private ghost!: GhostModel;
  private pacer!: PacerModel;
  private sun!: SunLight;
  /** the way to it */
  private sunDir!: THREE.Vector3;
  private shadow = new SunShadow();
  private riderShadow!: RiderShadow;
  private paint!: RoadPaint;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInit = false;
  private lastRider = new THREE.Vector3();
  private marker!: THREE.Mesh;
  private sky!: Sky;
  private beacons: THREE.Mesh[] = [];
  plan!: Placed[];
  private crowds: [number, number][];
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
  private emberScene?: EmberScene;
  /** from the road to the doors beside it */
  private pathStage?: Stage<StageBase>;
  private paths: DoorPath[] = [];
  private forest!: Forest;
  private meadow?: Meadow;
  /** the ground as drawn */
  private grid!: TerrainGrid;
  private look: SceneLook;
  /** does the ground change with height, from forest to snow (looks.ts)? */
  private alpine: boolean;
  private time = 0;
  private effects?: Effects;
  /** are small things marked for the effects? */
  private tags = { on: false };
  private wind = new Wind();
  private reflections?: Reflections;
  /** too small to matter in the water's reflection */
  private unreflected: (THREE.Object3D | undefined)[] = [];
  /** never drawn to: it only tells compile() what for */
  private offscreen = new THREE.WebGLRenderTarget(1, 1);
  private depths = depthMaterials();
  detail: Detail;

  constructor(
    canvas: HTMLCanvasElement,
    readonly route: Route,
    public opts: WorldOpts,
  ) {
    const low = opts.quality === 'low';
    // low graphics has little to light
    this.far = new FarParts(!low);
    this.camera.layers.enable(FIRST_LAYER);
    // it's drawn a few times a frame, and once is enough to work out where everything in it is
    this.scene.matrixWorldAutoUpdate = false;
    this.crowds = crowdZones(route);
    this.alpine = CHARACTER[route.id].alpine;
    const t = (this.look = LOOK[route.id][opts.theme]);
    const effects = opts.quality === 'ultra' ? t.effects : undefined;
    // they smooth the edges themselves; the page doing it as well would take several times its memory
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !low && !effects, powerPreference: 'high-performance' });
    // reading back each shader's errors holds up the page, and is only of use while working on them
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    // without effects to draw, ultra is the same as high
    const withEffects = effects && canDrawEffects(this.renderer);
    this.detail = detailFor(opts.quality === 'ultra' && !withEffects ? 'high' : opts.quality);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.detail.maxRatio));
    this.renderer.shadowMap.enabled = !low;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (withEffects) {
      this.effects = new Effects(this.renderer, effects);
      this.tags.on = true;
    }
  }

  /**
   * Build it without holding up the page, and get it all ready to draw. False if `stopped` said to give up (and dispose
   * of it) on the way.
   */
  async load(progress: Progress, stopped: () => boolean): Promise<boolean> {
    // it may not be wanted after all: React makes everything twice while developing, and throws the first away at once
    await breathe();
    if (stopped()) return false;
    await inSlices(this.build((share, doing) => progress(share * BUILD_SHARE, doing)), stopped);
    // the browser compiles them in the background; drawing with one that isn't ready would make everything wait for it
    const { programs } = this;
    while (!stopped() && !programs.every((p) => p.isReady())) await breathe(8);
    await this.lookRound(progress, stopped);
    return !stopped();
  }

  /**
   * Draw the whole lap once, unseen. The first time anything is drawn, its shape goes to the graphics card and its
   * shaders are fitted to how it's drawn, or in Firefox compiled at all, which would hold up the ride wherever new
   * things come into view. No time passes, so everything is where it was afterward.
   */
  private async lookRound(progress: Progress, stopped: () => boolean) {
    const { lengthM } = this.route;
    for (let d = 0; d < lengthM && !stopped(); d += LOOK_EVERY_M) {
      progress(BUILD_SHARE + (1 - BUILD_SHARE) * (d / lengthM), 'Riding a lap ahead of you');
      this.camInit = false;
      this.frame(0, { d, v: 0, cadence: 0, powerFrac: 0, target: null, grades: [], guide: [] });
      await this.drawn(stopped);
    }
    this.camInit = false;
  }

  /** Wait for the graphics card to finish what it's been given, or frames would pile up. */
  private async drawn(stopped: () => boolean) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    do await breathe();
    while (done && !stopped() && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED);
    gl.deleteSync(done);
  }

  /** Everything in the scene, a piece at a time. */
  *build(progress: Progress = () => {}): Steps {
    const { route, opts } = this;
    const low = opts.quality === 'low';
    const t = this.look;
    progress(0, 'Shaping the land');
    if (this.effects) {
      this.compile(this.effects.passes, true, null);
      this.compile([this.effects.last], false, null);
    }
    const g = yield* groundOf(route, low ? GRID_LOW_M : GRID_HIGH_M);
    this.terrain = g.terrain;
    this.plan = g.plan;
    this.grid = g.grid;
    progress(0.3, 'Shaping the land');
    yield;

    this.scene.background = new THREE.Color(t.horizon);
    this.sky = new Sky(t, route.minY, this.detail.quality);
    if (!low) this.reflections = new Reflections(t, this.detail.quality === 'ultra');
    const { reflections } = this;
    this.scene.fog = new THREE.Fog(t.fog, t.fogNear, t.fogFar);
    this.scene.add(new THREE.HemisphereLight(t.hemiSky, t.hemiGround, t.hemiI));
    // two shadow maps fitted to the view, a sharp one up close and a wide one beyond it, fading out at SHADOW_FAR_M
    this.sun = new SunLight(t.sun, t.sunI);
    const sunDir = (this.sunDir = skyDir(t.sunAz, t.sunEl));
    this.sun.position.copy(sunDir);
    this.sun.castShadow = !low;
    this.sun.shadow = this.shadow;
    this.shadow.mapSize.set(SHADOW_MAP_PX, SHADOW_MAP_PX);
    this.shadow.camera.far = SHADOW_FAR_M;
    this.shadow.sharpM = SHARP_M[opts.camera];
    this.shadow.sharp = this.detail.quality === 'ultra';
    this.scene.add(this.sun);
    this.riderShadow = new RiderShadow(sunDir);
    this.compile([new THREE.Mesh(new THREE.PlaneGeometry(), this.riderShadow.material)], true, null);
    // from here on the lights are all there, as the shaders depend on how many there are
    this.show(this.sky.mesh);
    this.compile(this.sky.passes, true, null);
    yield;

    yield* this.buildTerrain();
    this.buildRoad();
    yield;
    progress(0.5, 'Planting the trees');
    yield* this.buildTrees();
    if (!low) this.buildMeadow();
    yield;
    progress(0.7, 'Adding the landmarks');
    yield;
    const { horizon } = CHARACTER[route.id];
    this.show(buildHorizon(horizon, this.terrain, route.def.scenery.hills, t.far, rng(99)));
    this.buildMarkers();
    yield;
    this.landmarks = new Landmarks({ route, terrain: this.terrain, grid: this.grid, plan: this.plan, paths: this.paths, dusk: opts.theme === 'dusk', low, reflections });
    yield* this.landmarks.build();
    this.show(this.landmarks.group);
    yield;
    this.roadside = new Roadside({ route, terrain: this.terrain, plan: this.alongRoad, dusk: opts.theme === 'dusk', low });
    yield* this.roadside.build();
    this.show(this.roadside.group);
    yield;
    this.farmland = new Farmland({ route, fields: this.fields, low, ground: (x, z) => gridHeightAt(this.grid, x, z) });
    yield* this.farmland.build();
    this.show(this.farmland.group);
    yield;
    this.pathStage = new Stage({ route, terrain: this.terrain, dusk: opts.theme === 'dusk', low, ground: (x, z) => gridHeightAt(this.grid, x, z) });
    buildPaths(this.pathStage, this.paths);
    this.show(this.pathStage.group);
    yield;
    const { rail } = this.terrain;
    if (rail) {
      this.railway = new Railway({ route, terrain: this.terrain, rail, turf: this.groundMat(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true })), dusk: opts.theme === 'dusk', low });
      this.show(this.railway.group);
      yield;
    }

    const { river, lake, ember } = this.terrain;
    const ground = (x: number, z: number) => gridHeightAt(this.grid, x, z);
    if (river) {
      this.riverScene = new RiverScene({ route, terrain: this.terrain, river, plan: this.plan, riverside: this.riverside, dusk: opts.theme === 'dusk', low, reflections, ground });
      this.show(this.riverScene.group);
      yield;
    }
    if (lake) {
      this.lakeScene = new LakeScene({ route, terrain: this.terrain, lake, boathouses: this.boathouses, waterPark: this.plan.find((p) => p.kind === 'waterpark'), dusk: opts.theme === 'dusk', low, reflections, ground });
      yield* this.lakeScene.build();
      this.show(this.lakeScene.group);
      yield;
    }
    if (ember) {
      this.emberScene = new EmberScene({ route, terrain: this.terrain, ember, paths: this.paths, dusk: opts.theme === 'dusk', low, reflections, ground });
      yield* this.emberScene.build();
      this.show(this.emberScene.group);
      yield;
    }
    this.crowd.build(!low);
    this.show(this.crowd.group);
    yield;
    progress(0.9, 'Getting the light right');

    this.rider = new RiderModel(opts.look);
    this.ghost = new GhostModel(opts.look);
    this.pacer = new PacerModel(opts.look);
    this.riderShadow.cast(this.rider.group, this.pacer.group);
    this.smallRider();
    this.show(this.rider.group, this.ghost.group, this.pacer.group);

    this.paint = new RoadPaint(route, t.road);
    this.show(this.paint.mesh);
    // "this is you", for the helicopter camera
    const cone = new THREE.ConeGeometry(0.9, 1.6, 4);
    cone.rotateX(Math.PI);
    this.marker = new THREE.Mesh(cone, lively(new THREE.MeshBasicMaterial({ color: '#ffd54f', fog: false })));
    this.show(this.marker);

    this.reflections?.find(this.scene);
    this.unreflected = [this.meadow?.group, this.paint.mesh, this.marker];
  }

  /** Put things in the scene, with all their materials need, and start on their shaders. */
  private show(...things: THREE.Object3D[]) {
    for (const o of things) {
      slim(o);
      this.scene.add(o);
      this.far.add(o);
      this.crowd.take(o);
      this.sky.shadow?.fallOn(o);
      if (![this.rider?.group, this.ghost?.group, this.pacer?.group].includes(o as THREE.Group)) this.riderShadow.fallOn(o);
      if (this.shadow.sharp) tellSharp(o, true);
      if (this.effects) {
        tagSmall(o, this.tags);
        setLights(o, true);
      }
    }
    this.compile(things, !!this.effects);
    if (!this.renderer.shadowMap.enabled) return;
    // no fog lies over the shadows
    const { fog } = this.scene;
    this.scene.fog = null;
    this.compile(things.flatMap((o) => shadowsOf(o, this.depths)), true);
    this.scene.fog = fog;
  }

  /**
   * Have the browser start on what `things` need to be drawn, `offscreen` or straight to the page, and `within` the
   * scene's lights or on their own: the shaders differ.
   */
  private compile(things: THREE.Object3D[], offscreen: boolean, within: THREE.Scene | null = this.scene) {
    const { renderer } = this;
    const was = renderer.getRenderTarget();
    if (offscreen) renderer.setRenderTarget(this.offscreen);
    for (const o of things) renderer.compile(o, this.camera, within);
    renderer.setRenderTarget(was);
  }

  /** world position `l` meters to the right of the road at distance d, `up` above the road surface */
  private side(d: number, l: number, up = 0) {
    const p = routeAt(this.route, d);
    return new THREE.Vector3(p.x - p.dz * l, p.y + up, p.z + p.dx * l);
  }

  // ---------------------------------------------------------------- scenery

  private *buildTerrain(): Steps {
    const tr = this.terrain;
    const { grid } = this;
    const { cols, rows, heights, step: STEP } = grid;
    const mat = this.groundMat(new THREE.MeshLambertMaterial({ flatShading: true }));
    /** the ground's height at a point of the grid, or the nearest to it */
    const high = (i: number, j: number) => heights[Math.max(0, Math.min(rows - 1, j)) * cols + Math.max(0, Math.min(cols - 1, i))];
    const TILE = 48;
    for (let tj = 0; tj < rows - 1; tj += TILE)
      for (let ti = 0; ti < cols - 1; ti += TILE) {
        yield;
        const w = Math.min(TILE, cols - 1 - ti) + 1;
        const h = Math.min(TILE, rows - 1 - tj) + 1;
        const pos = new Float32Array(w * h * 3);
        const steep = this.alpine ? new Float32Array(w * h) : null;
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) {
            pos.set([tr.minX + (ti + i) * STEP, heights[(tj + j) * cols + ti + i], tr.minZ + (tj + j) * STEP], (j * w + i) * 3);
            if (steep) steep[j * w + i] = Math.hypot(high(ti + i + 1, tj + j) - high(ti + i - 1, tj + j), high(ti + i, tj + j + 1) - high(ti + i, tj + j - 1)) / (2 * STEP);
          }
        const idx: number[] = [];
        for (let j = 0; j < h - 1; j++)
          for (let i = 0; i < w - 1; i++) {
            const a = j * w + i;
            if (grid.fine.has((tj + j) * cols + ti + i)) continue;
            idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        if (steep) g.setAttribute('steep', new THREE.BufferAttribute(steep, 1));
        g.setIndex(idx);
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, mat);
        mesh.receiveShadow = this.opts.quality !== 'low';
        this.show(mesh);
      }
    if (grid.fine.size) yield* this.buildBanks();
    // the plain beyond, so the distance never shows a gap
    const plain = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.MeshLambertMaterial({ color: this.look.plain }));
    plain.rotation.x = -Math.PI / 2;
    plain.position.set((tr.minX + tr.maxX) / 2, tr.plainY - 0.5, (tr.minZ + tr.maxZ) / 2);
    this.show(plain);
  }

  /**
   * The finer ground along a river or a lake, or on a mountain's steep places: covered like the rest, but for the lush
   * grass beside the water, bare rock on cliffs, and sand, which have colors of their own. The shore and the bed are
   * colored by height (meadow.ts, shoreline).
   */
  private *buildBanks(): Steps {
    const g = this.grid;
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const mat = this.alpine ? this.groundMat(plain, { of: 'own' }) : groundCover(shoreline(plain), this.look, this.route.minY, { of: 'own', lakeY: this.terrain.lake?.level });
    const cliff = CLIFF.map((h) => new THREE.Color(h));
    const lush = new THREE.Color('#4f9a45');
    const { lake } = this.terrain;
    const [u, v] = [new THREE.Vector3(), new THREE.Vector3()];
    /** how far up a triangle faces: 1 level, 0 sheer */
    const level = ([a, b, c]: number[][]) => Math.abs(u.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(v.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize().y);
    const rand = rng(17);
    const c = new THREE.Color();
    // in lengths the graphics card can skip when out of view
    const lots = new Map<string, { pos: number[]; col: number[]; above: number[]; steep: number[]; own: number[] }>();
    const LOT = 24;
    for (const [cell, hs] of g.fine) {
      yield;
      const [ci, cj] = [cell % g.cols, Math.floor(cell / g.cols)];
      const key = `${Math.floor(ci / LOT)},${Math.floor(cj / LOT)}`;
      let lot = lots.get(key);
      if (!lot) lots.set(key, (lot = { pos: [], col: [], above: [], steep: [], own: [] }));
      const at = (a: number, b: number) => [g.minX + (ci + a / FINE) * g.step, hs[b * (FINE + 1) + a], g.minZ + (cj + b / FINE) * g.step];
      for (let b = 0; b < FINE; b++)
        for (let a = 0; a < FINE; a++)
          for (const tri of [[at(a, b), at(a, b + 1), at(a + 1, b)], [at(a + 1, b), at(a, b + 1), at(a + 1, b + 1)]]) {
            const [x, , z] = [0, 1, 2].map((k) => (tri[0][k] + tri[1][k] + tri[2][k]) / 3);
            const water = this.terrain.water(x, z);
            let own = 1;
            if (lake?.isSand(x, z)) own = SANDY;
            else if (lake && level(tri) < STEEP) c.copy(pick(rand, cliff));
            else if (this.terrain.ember?.isGorge(x, z, 6) && level(tri) < STEEP + 0.08) c.copy(pick(rand, cliff));
            else {
              c.copy(lush);
              own = water && !lake?.isCliff(x, z) ? 0.65 * (1 - smooth((water.edge - 8) / 9)) : 0;
            }
            for (const p of tri) {
              lot.pos.push(...p);
              lot.above.push(water ? p[1] - water.level : 9);
            }
            const flat = this.alpine ? level(tri) : 1;
            for (let k = 0; k < 3; k++) {
              lot.col.push(c.r, c.g, c.b);
              lot.own.push(own);
              if (this.alpine) lot.steep.push(Math.sqrt(1 / Math.max(0.01, flat * flat) - 1));
            }
          }
    }
    for (const { pos, col, above, steep, own } of lots.values()) {
      yield;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setAttribute('own', new THREE.Float32BufferAttribute(own, 1));
      if (this.alpine) geo.setAttribute('steep', new THREE.Float32BufferAttribute(steep, 1));
      else geo.setAttribute('above', new THREE.Float32BufferAttribute(above, 1));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = this.opts.quality !== 'low';
      this.show(mesh);
    }
  }

  /** A strip along the whole loop between two lateral offsets, `lift` above the road; closed, so it has no seam. `lay` is where
   * each point is across the road and along it. */
  private loopStrip(l0: number, l1: number, lift: number, skip?: (d: number) => boolean) {
    const { lengthM, stepM: step } = this.route;
    const n = Math.round(lengthM / step);
    const pos = new Float32Array((n + 1) * 2 * 3);
    const lay = new Float32Array((n + 1) * 2 * 2);
    const idx: number[] = [];
    // the last points are in the same places as the first
    for (let i = 0; i <= n; i++) {
      const a = this.side((i % n) * step, l0, lift);
      const b = this.side((i % n) * step, l1, lift);
      pos.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6);
      lay.set([l0, i * step, l1, i * step], i * 4);
      if (i === n || skip?.(i * step) || skip?.((i + 1) * step)) continue;
      const j = i + 1;
      idx.push(i * 2, i * 2 + 1, j * 2, i * 2 + 1, j * 2 + 1, j * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('lay', new THREE.BufferAttribute(lay, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /** is the road on a bridge at d, give or take `margin` meters? */
  private onBridge(d: number, margin = 0) {
    return this.terrain.bridges.some(([a, b]) => d > a - margin && d < b + margin);
  }

  /** is it a street in a town at d, paved right up to the road? */
  private inTown(d: number) {
    const { x, z } = this.side(d, 0);
    return this.terrain.lake?.town(x, z) === 0;
  }

  /** The route's ground, which on an alpine one turns bare, then snowy, higher up. */
  private groundMat<M extends THREE.Material>(mat: M, kind?: GroundKind) {
    const { minY, maxY } = this.route;
    return groundCover(this.alpine ? mountainside(mat, minY, maxY) : mat, this.look, minY, kind);
  }

  /** how far up a height is between the lowest point of the road (0) and the highest (1); it can go past both */
  private climbed(y: number) {
    return (y - this.route.minY) / (this.route.maxY - this.route.minY);
  }

  private buildRoad() {
    const t = this.look;
    // verges: from the road edge down to the ground, which dips beside the road (terrain.ts), tucked just under it
    const vergeMat = this.groundMat(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true }), { of: 'verge', wide: DIP_FULL_M - ROAD_HALF });
    for (const sgn of [-1, 1]) {
      const g = this.loopStrip(sgn * ROAD_HALF, sgn * DIP_FULL_M, 0.03, (d) => this.onBridge(d) || this.inTown(d));
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 1; i < pos.count; i += 2) pos.setY(i, this.terrain.heightAt(pos.getX(i), pos.getZ(i)) - 0.25);
      const out = Float32Array.from({ length: pos.count }, (_, i) => i % 2);
      const short = (VERGE_BY_BOARDWALK_M - ROAD_HALF) / (DIP_FULL_M - ROAD_HALF);
      const [near, far] = [new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 1; i < pos.count; i += 2) {
        near.fromBufferAttribute(pos, i - 1);
        if (!this.terrain.lake?.byBoardwalk(near.x, near.z)) continue;
        out[i] = short;
        far.fromBufferAttribute(pos, i).lerpVectors(near, far, short).toArray(pos.array, i * 3);
      }
      g.computeVertexNormals();
      g.setAttribute('verge', new THREE.BufferAttribute(out.map((k) => 1 - k), 1));
      if (this.alpine) g.setAttribute('steep', new THREE.BufferAttribute(new Float32Array(pos.count), 1));
      const verge = new THREE.Mesh(g, vergeMat);
      verge.receiveShadow = this.opts.quality !== 'low';
      this.show(verge);
    }
    const road = new THREE.Mesh(this.loopStrip(-ROAD_HALF, ROAD_HALF, 0.05), asphalt(new THREE.MeshLambertMaterial({ color: t.road, side: THREE.DoubleSide }), ROAD_HALF, t.gravel));
    road.receiveShadow = this.opts.quality !== 'low';
    this.show(road);
    const lineMat = wornPaint(new THREE.MeshBasicMaterial({ color: t.line, side: THREE.DoubleSide }));
    this.show(new THREE.Mesh(this.loopStrip(3.1, 3.25, 0.08), lineMat), new THREE.Mesh(this.loopStrip(-3.25, -3.1, 0.08), lineMat));
    // center dashes in one geometry (one draw call)
    const pos: number[] = [];
    const L = this.route.lengthM;
    for (let d = 0; d < L - 6; d += 12) {
      const pts = [this.side(d, -0.07, 0.085), this.side(d, 0.07, 0.085), this.side(d + 5, -0.07, 0.085), this.side(d + 5, 0.07, 0.085)];
      for (const k of [0, 1, 2, 1, 3, 2]) pos.push(pts[k].x, pts[k].y, pts[k].z);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.show(new THREE.Mesh(dg, lineMat));
    if (this.alpine) this.buildLeaves();
  }

  /** Grass and flowers by the road, clear of the crowds, the landmarks and the railway. */
  private buildMeadow() {
    const tr = this.terrain;
    const ground = (d: number, l: number) => {
      const p = this.side(d, l);
      if (!tr.clearOfRoad(p.x, p.z, ROAD_HALF + 0.5) || this.inCrowd(d, l) || inField(this.fields, d, l, 0.4)) return null;
      if (tr.lake?.noGrass(p.x, p.z) || tr.ember?.isKept(p.x, p.z) || onPath(this.paths, p.x, p.z)) return null;
      if (blocked(this.plan, p.x, p.z) || (tr.rail?.nearest(p.x, p.z)?.dist ?? Infinity) < 9) return null;
      if ((tr.water(p.x, p.z)?.edge ?? Infinity) < 2.2) return null;
      // on the shoulder, or the ground where that's higher
      const y = gridHeightAt(this.grid, p.x, p.z);
      const edge = this.side(d, Math.sign(l) * DIP_FULL_M);
      const out = (Math.abs(l) - ROAD_HALF) / (DIP_FULL_M - ROAD_HALF);
      p.y = out < 1 && !this.onBridge(d, 5) ? Math.max(y, p.y + (tr.heightAt(edge.x, edge.z) - 0.25 - p.y) * out) : y;
      return p;
    };
    this.meadow = new Meadow({ id: this.route.id, lengthM: this.route.lengthM, ground, climbed: this.alpine ? (y) => this.climbed(y) : undefined, wind: this.wind });
    this.show(this.meadow.group);
  }

  /** Fallen leaves along both edges of the road, as far up as the autumn trees go. */
  private buildLeaves() {
    const rand = rng(61);
    const N = this.opts.quality === 'low' ? 3500 : 9000;
    const leaves = new THREE.InstancedMesh(new THREE.CircleGeometry(0.13, 4).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), N);
    const tones = ['#c8612f', '#d98c2b', '#a8432c', '#e0a03a'].map((h) => new THREE.Color(h));
    const m = new THREE.Matrix4();
    let n = 0;
    for (let i = 0; i < N; i++) {
      // thickest at the very edge
      const p = this.side(rand() * this.route.lengthM, (rand() < 0.5 ? -1 : 1) * (ROAD_HALF - 0.05 - rand() ** 2 * 1.3), 0.1);
      const [turn, tone] = [rand() * Math.PI * 2, tones[Math.floor(rand() * tones.length)]];
      if (this.climbed(p.y) > LEAVES_TO) continue;
      leaves.setMatrixAt(n, m.makeRotationY(turn).setPosition(p));
      leaves.setColorAt(n++, tone);
    }
    leaves.count = n;
    this.show(leaves);
  }

  /** where the crowds stand (landmarks.ts), which trees and rocks keep clear of */
  private inCrowd(d: number, l: number) {
    if (Math.abs(l) > 9) return false;
    const L = this.route.lengthM;
    return this.crowds.some(([a, b]) => {
      const at = lapPos(this.route, d - a);
      return at < b - a + 3 || at > L - 3;
    });
  }

  /** has the road at d climbed out of the autumn woods, or into the snow? Or is it near the harbor, or up on the cliffs? */
  private zoneAt(d: number): Zone | null {
    const { lake } = this.terrain;
    const { x, y, z } = routeAt(this.route, d);
    if (lake) return lake.town(x, z) < HARBOR_M ? 'harbor' : y - lake.level > CLIFFS_UP_M ? 'cliffs' : null;
    const up = this.alpine ? this.climbed(y) : 0;
    return snowiness(up) > 0.4 ? 'snow' : up > LEAVES_TO ? 'bare' : null;
  }

  /** Is there room beside the road, `l` meters to the right at d, for a wall or whatever else goes there (roadside.ts)? */
  private roomBeside(d: number, l: number, margin: number) {
    const { terrain: tr, route: r } = this;
    const { x, z } = this.side(d, l);
    if (!tr.clearOfRoad(x, z, Math.min(Math.abs(l), 9) - 0.6) || tr.isZigzag(x, z)) return false;
    if (blocked(this.plan, x, z, margin) || this.crowds.some(([a, b]) => lapPos(r, d - a + 12) < b - a + 24)) return false;
    if (SCENERY[r.id].avenues.some(([a, b]) => d > a - 12 && d < b + 12) || gatesFor(r).some((g) => Math.abs(lapPos(r, d - g.d + 40) - 40) < 8)) return false;
    if ((tr.rail?.nearest(x, z)?.dist ?? Infinity) < 12 + margin || (tr.water(x, z)?.edge ?? Infinity) < 2.5 + margin) return false;
    if (tr.river && tr.river.bridgeDist(x, z) < 26) return false;
    if (tr.lake && (tr.lake.noGrass(x, z) || tr.lake.town(x, z) < 14 || tr.lake.isResort(x, z, 10))) return false;
    if (tr.ember?.isKept(x, z, 6 + margin) || onPath(this.paths, x, z, margin) || this.onBridge(d, 14)) return false;
    // not on the edge of a steep bank
    return Math.abs(tr.vergeAt(d, l) - tr.vergeAt(d, l + Math.sign(l) * 2)) < 1.1;
  }

  /** Could crops grow there, `l` meters right of the road at d? Only on level ground, off everything else there is. */
  private roomForField(d: number, l: number) {
    const { terrain: tr, route: r } = this;
    const { x, z } = this.side(d, l);
    // on a loop, or round a bend, it may be nearer another stretch of the road
    if (tr.nearest(x, z).dist < Math.abs(l) - 1.5 || tr.isZigzag(x, z) || (this.alpine && this.zoneAt(d))) return false;
    if (this.boathouses.some((b) => Math.hypot(b.x - x, b.z - z) < BOATHOUSE_R + 3) || onPath(this.paths, x, z, 1)) return false;
    if (blocked(this.plan, x, z, 3) || SCENERY[r.id].avenues.some(([a, b]) => d > a - 20 && d < b + 20)) return false;
    if ((tr.rail?.nearest(x, z)?.dist ?? Infinity) < 13 || (tr.water(x, z)?.edge ?? Infinity) < 6) return false;
    if (tr.river && tr.river.bridgeDist(x, z) < 40) return false;
    if (tr.lake && (tr.lake.noGrass(x, z) || tr.lake.town(x, z) < 20 || tr.lake.isResort(x, z, 14))) return false;
    if (tr.ember?.isKept(x, z, 8) || this.onBridge(d, 20)) return false;
    const [y, out, on] = [tr.heightAt(x, z), this.side(d, l + Math.sign(l) * 5), this.side(d + 5, l)];
    return Math.abs(tr.heightAt(out.x, out.z) - y) < 1.1 && Math.abs(tr.heightAt(on.x, on.z) - y) < 0.9;
  }

  private *buildTrees(): Steps {
    this.boathouses = planBoathouses(this.route, this.terrain, this.plan);
    this.paths = pathsFor(this.route, this.terrain, this.plan, this.boathouses);
    this.alongRoad = planRoadside(this.route.id, this.route.lengthM, (d, l, margin) => this.roomBeside(d, l, margin), (d) => this.zoneAt(d));
    this.fields = planFields(this.route.id, this.route.lengthM, (d, l) => this.roomForField(d, l));
    const r = this.route;
    const tr = this.terrain;
    const rand = rng(42);
    // a long lap needs more
    const N = Math.round((this.opts.quality === 'low' ? 2800 : 6400) * (tr.ember ? 1.35 : 1));
    const woods = WOODS[r.id];
    const evergreens = woods.filter((w) => isEvergreen(w.kind));
    const snow = new THREE.Color(SNOW);
    const trees: TreeSpec[] = [];
    const thicket = new Thicket();
    for (const { d, l } of avenueSpots(r)) {
      const { x, z } = this.side(d, l);
      thicket.add(x, z, POPLAR_R, false);
    }
    const plant = (d: number, l: number, wood = pickWood(woods, rand())) => {
      if (hidesLandmark(r, this.plan, d, l)) return;
      const { x, z } = this.side(d, l);
      if ((tr.lake ?? tr.ember)?.noTrees(x, z, rand())) return;
      const y = tr.heightAt(x, z);
      const up = this.alpine ? this.climbed(y) : 0;
      if (this.alpine) {
        if (rand() > treeShare(up)) return;
        if (!evergreens.includes(wood) && rand() < evergreen(up)) wood = pickWood(evergreens, rand());
      }
      const line = tr.rail?.nearest(x, z);
      if (line) {
        // off the railway, and few between it and the road, so the train can be seen
        const between = tr.nearest(x, z).dist + line.dist < RAIL_OFF_M + 6;
        if (line.dist < 14 || (between && rand() < 0.75)) return;
      }
      const water = tr.water(x, z);
      if (water) {
        // none in the river, and few between it and the road, so the water can be seen
        const road = tr.nearest(x, z).dist;
        if (water.edge < 5 || (road + water.edge < 115 && road < 105 && rand() < 0.88)) return;
        if (tr.river && tr.river.bridgeDist(x, z) < 45) return;
      }
      let h = (5 + rand() * 9) * treeHeight(up);
      const girth = 0.9 + rand() * 0.25;
      const pointed = isEvergreen(wood.kind);
      // smaller beside a tree of the other sort, or not here at all
      h *= thicket.fit(x, z, canopy(wood.kind, h, girth), pointed);
      if (!h) return;
      const w = canopy(wood.kind, h, girth);
      // keep the whole canopy off the road (and on a loop, off every stretch of it, not just the one it was placed by)
      if (!tr.clearOfRoad(x, z, ROAD_HALF + 1 + w)) return;
      if (blocked(this.plan, x, z, w + 2) || this.inCrowd(d, l - Math.sign(l) * w)) return;
      const color = new THREE.Color(wood.colors[Math.floor(rand() ** 1.4 * wood.colors.length)]);
      color.lerp(snow, snowiness(up) * 0.7);
      thicket.add(x, z, w, pointed);
      trees.push({ kind: wood.kind, x, y, z, h, girth, rot: rand() * Math.PI * 2, color });
    };
    if (tr.ember) {
      const n = N * 0.36;
      for (let tries = 0; trees.length < n && tries < n * 4; tries++) {
        if (tries % 100 === 0) yield;
        const [a, b] = WOODS_AT[rand() < 0.5 ? 0 : 1];
        plant(a + rand() * (b - a), (rand() < 0.5 ? -1 : 1) * (9 + rand() ** 1.5 * 75));
      }
    }
    // half stand anywhere, thinning out away from the road; the rest grow in groves near it, between the landmarks
    for (let tries = 0; trees.length < N * (tr.ember ? 0.68 : 0.5) && tries < N * 2; tries++) {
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
      const main = pickWood(woods, rand());
      for (let n = 4 + Math.floor(rand() * 9); n > 0 && trees.length < N; n--) {
        const a = rand() * Math.PI * 2;
        const out = Math.sqrt(rand()) * size;
        plant(d + Math.cos(a) * out, side * Math.max(9, Math.abs(l + Math.sin(a) * out)), rand() < 0.65 ? main : undefined);
      }
    }
    if (tr.river) this.riverside = planRiverside(tr.river);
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
    const inWay = (t: TreeSpec) => {
      const w = isEvergreen(t.kind) ? canopy(t.kind, t.h, t.girth) * 0.8 : 0.7;
      if (this.boathouses.some((b) => Math.hypot(b.x - t.x, b.z - t.z) < BOATHOUSE_R + w) || onPath(this.paths, t.x, t.z, w)) return true;
      if (tr.rail && inStation(tr.rail, t.x, t.z, canopy(t.kind, t.h, t.girth))) return true;
      if (tr.river && onRiverside(tr.river, this.riverside, t.x, t.z, canopy(t.kind, t.h, t.girth))) return true;
      const out = tr.nearest(t.x, t.z).dist;
      if (out < 70 && crops.some((o) => (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < (3 + w) ** 2)) return true;
      return out < 18 && kept.some((o) => (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < (o.r + w) ** 2);
    };
    this.forest = new Forest(trees.filter((t) => !inWay(t)), this.opts.quality === 'low', { sun: this.sunDir, ground: (x, z) => tr.heightAt(x, z) }, this.opts.quality === 'low' ? undefined : this.wind);
    this.show(this.forest.group);
    yield;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const R = 520;
    const rocks = scatteredStones(R, this.opts.quality === 'low');
    const [stone, c] = [new THREE.Color('#8d877c'), new THREE.Color()];
    let nr = 0;
    for (let tries = 0; nr < R && tries < R * 3; tries++) {
      const d = rand() * r.lengthM;
      const l = (rand() < 0.5 ? -1 : 1) * (7 + rand() * 120);
      const p = this.side(d, l);
      const s = 0.4 + rand() ** 2 * 3;
      if (!tr.clearOfRoad(p.x, p.z, 5 + s)) continue;
      if (blocked(this.plan, p.x, p.z, s + 1) || this.inCrowd(d, l - Math.sign(l) * s)) continue;
      q.setFromEuler(new THREE.Euler(rand() * 3, rand() * 3, rand() * 3));
      if ((tr.rail?.nearest(p.x, p.z)?.dist ?? Infinity) < 11 + s) continue;
      if ((tr.water(p.x, p.z)?.edge ?? Infinity) < s) continue;
      if (tr.ember?.isKept(p.x, p.z, s) || onPath(this.paths, p.x, p.z, s) || inField(this.fields, d, l, s)) continue;
      if (tr.lake && (tr.lake.town(p.x, p.z) < 6 || tr.lake.isResort(p.x, p.z, 6))) continue;
      const y = tr.heightAt(p.x, p.z);
      m.compose(new THREE.Vector3(p.x, y, p.z), q, new THREE.Vector3(s, s * 0.7, s));
      rocks.setColorAt(nr, c.copy(stone).lerp(snow, this.alpine ? snowiness(this.climbed(y)) * 0.6 : 0));
      rocks.setMatrixAt(nr++, m);
    }
    rocks.count = nr;
    rocks.castShadow = this.opts.quality !== 'low';
    this.show(rocks);
  }

  /** A sprint on the road: a green start line, green edge lines through it, and a checkered finish line. */
  private buildSprintPaint() {
    const pos: number[] = [];
    const col: number[] = [];
    const c = new THREE.Color();
    const quad = (d0: number, d1: number, l0: number, l1: number, color: string) => {
      c.set(color);
      const p = [this.side(d0, l0, 0.09), this.side(d0, l1, 0.09), this.side(d1, l0, 0.09), this.side(d1, l1, 0.09)];
      for (const k of [0, 1, 2, 1, 3, 2]) {
        pos.push(p[k].x, p[k].y, p[k].z);
        col.push(c.r, c.g, c.b);
      }
    };
    for (const s of segmentsOf(this.route, 'sprint')) {
      quad(s.startM - 0.4, s.startM + 0.4, -ROAD_HALF, ROAD_HALF, '#2ecc71');
      for (let d = s.startM; d < s.endM; d += 5) for (const sg of [-1, 1]) quad(d, Math.min(s.endM, d + 5), sg * 3.1, sg * 3.25, '#2ecc71');
      // two rows of squares across the road
      const n = 10;
      const w = (2 * ROAD_HALF) / n;
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < n; i++) quad(s.endM - 0.7 + row * 0.7, s.endM + row * 0.7, -ROAD_HALF + i * w, -ROAD_HALF + (i + 1) * w, (i + row) % 2 ? '#f5f5f0' : '#151515');
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.show(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }

  /** A column of light beside the road: the waystones. */
  private beacon(d: number, color: string, h: number) {
    const p = this.side(d, 6.5);
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 1.1, h, 12, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    m.position.set(p.x, p.y + h / 2, p.z);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), asLight(new THREE.MeshBasicMaterial({ color, fog: false })));
    gem.position.y = -h / 2 + 2.2;
    m.add(gem);
    this.show(m);
    this.beacons.push(gem);
  }

  private buildMarkers() {
    const r = this.route;
    for (const s of r.segments) if (SEGMENT_KINDS[s.kind].uphill) this.beacon(s.endM, SEGMENT_KINDS[s.kind].color, 60);
    this.buildSprintPaint();
    for (const w of r.waystones) this.beacon(w, '#ffd54f', 16);
    this.signs = new Signs({ route: r, terrain: this.terrain, dusk: this.opts.theme === 'dusk', low: this.opts.quality === 'low', snowy: (y) => this.alpine && snowiness(this.climbed(y)) > 0.5 });
    this.show(this.signs.group);
  }

  // ---------------------------------------------------------------- per frame

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /** Change what the rider has on (a level-up mid-ride), without rebuilding the world. */
  setRider(look: Look) {
    if (JSON.stringify(look) === JSON.stringify(this.opts.look)) return;
    this.opts = { ...this.opts, look };
    const old = this.rider.group;
    this.rider = new RiderModel(look);
    this.rider.group.position.copy(old.position);
    this.rider.group.quaternion.copy(old.quaternion);
    const oldGhost = this.ghost.group;
    this.ghost = new GhostModel(look);
    const oldPacer = this.pacer.group;
    this.pacer = new PacerModel(look);
    for (const g of [old, oldGhost, oldPacer]) {
      this.scene.remove(g);
      disposeTree(g);
    }
    this.riderShadow.cast(this.rider.group, this.pacer.group);
    this.smallRider();
    this.show(this.rider.group, this.ghost.group, this.pacer.group);
  }

  private smallRider() {
    if (this.detail.quality === 'low') this.rider.calm();
    this.rider.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) small(m);
    });
  }

  setCamera(mode: CameraMode) {
    this.opts.camera = mode;
    this.shadow.sharpM = SHARP_M[mode];
    this.camInit = false;
  }

  /** Drop to cheaper rendering (Auto graphics on a slow device). Only its size can go up again: what's left out is never built. */
  setDetail(detail: Detail) {
    const was = this.detail;
    const q = detail.quality;
    this.detail = detail;
    if (q !== 'ultra' && this.effects?.on) {
      this.effects.stop();
      this.tags.on = false;
      setLights(this.scene, false);
    }
    if (q !== 'ultra') this.reflections?.stopMirror();
    if (this.effects) this.effects.share = detail.share;
    if (detail.maxRatio !== was.maxRatio) this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, detail.maxRatio));
    if (q === was.quality) return;
    if (this.shadow.sharp && q !== 'ultra') {
      this.shadow.sharp = false;
      tellSharp(this.scene, false);
    }
    this.sky.setQuality(q);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    if (q === 'low') {
      this.rider.calm();
      for (const x of [this.wind, this.reflections, this.sky.shadow]) if (x) x.live.on = false;
      this.forest.setLow();
      this.landmarks.setLow();
      this.pathStage?.setLow();
      this.lakeScene?.setLow();
      this.emberScene?.setLow();
    }
    if (this.meadow) this.meadow.group.visible = q !== 'low';
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => (x.needsUpdate = true));
    });
  }

  frame(dt: number, s: FrameState) {
    this.time += dt;
    const p = routeAt(this.route, s.d);
    this.rider.group.position.set(p.x, p.y + 0.05, p.z);
    this.face(this.rider.group, s.d);
    this.rider.update(dt, s.cadence, s.v);

    this.paint.update(dt, { ...s, camera: this.opts.camera }, !!this.effects?.on);
    for (const b of this.beacons) b.rotation.y += dt * 1.2;
    this.marker.visible = this.opts.camera === 'heli';
    this.marker.position.set(p.x, p.y + 4.2 + Math.sin(this.time * 3) * 0.3, p.z);
    this.marker.rotation.y += dt * 2;
    this.landmarks.update(dt, this.time, s.d);
    this.railway?.update(dt, s.d, s.v);
    this.riverScene?.update(this.time, p.x, p.z);
    this.roadside.update(p.x, p.z);
    this.farmland.update(p.x, p.z);
    this.lakeScene?.update(this.time, p.x, p.z);
    this.emberScene?.update(this.time, p.x, p.z);

    const tgt = shotFor(this.opts.camera, this.route, (x, z) => this.terrain.heightAt(x, z), s.d);
    const k = this.camInit ? 1 - Math.exp(-dt * 5) : 1;
    // carry the camera along with the rider first, so smoothing never turns into lag at speed
    const riderPos = this.rider.group.position;
    if (this.camInit) {
      const moved = new THREE.Vector3().subVectors(riderPos, this.lastRider);
      this.camPos.add(moved);
      this.camLook.add(moved);
    }
    this.lastRider.copy(riderPos);
    this.camPos.lerp(tgt.pos, k);
    this.camLook.lerp(tgt.look, k);
    this.camInit = true;
    this.camera.position.copy(this.camPos);
    this.meadow?.update(this.camPos.x, this.camPos.z);
    this.camera.lookAt(this.camLook);
    if (this.camera.fov !== tgt.fov) {
      this.camera.fov += (tgt.fov - this.camera.fov) * Math.min(1, k * 2);
      this.camera.updateProjectionMatrix();
    }
    // the river falls along its course, so its mirror lies as high as the water by the rider
    const level = this.terrain.lake?.level ?? this.terrain.water(p.x, p.z)?.level ?? null;
    this.forest.update(this.camera, this.reflections?.mirrored ? level : null);
    // how big something 1 m away has to be to cover a pixel
    const pixelOf = (tall: number) => (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / tall;
    const pixel = pixelOf(this.renderer.domElement.height * this.detail.share);
    const leaveOut = (size: number) => this.far.update(this.camera.position, size * LEAVE_OUT_PX[this.detail.quality], pixel * LEAVE_OUT_PX[this.detail.quality]);
    this.crowd.update(pixel);
    this.ghostUpdate(dt, s);
    const pacing = this.pacerUpdate(dt, s);
    this.wind.update(this.time);
    // everything is in its place now
    this.scene.updateMatrixWorld();
    this.sky.shadow?.draw(this.renderer, this.camera, this.time);
    this.riderShadow.draw(this.renderer, [1, pacing]);
    this.reflections?.draw(this.renderer, this.scene, this.camera, { sky: this.sky, time: this.time, level, hide: this.unreflected, coarser: (tall) => leaveOut(pixelOf(tall)) });
    leaveOut(pixel);
    this.sky.draw(this.renderer, this.camera, this.time);
    if (this.effects) this.effects.draw(this.scene, this.camera, dt, riderPos);
    else this.renderer.render(this.scene, this.camera);
  }

  /** Turn someone riding at distance d the way the road goes. */
  private face(rider: THREE.Object3D, d: number) {
    const to = facingAt(this.route, d);
    rider.lookAt(rider.position.x + to.x, rider.position.y + to.y, rider.position.z + to.z);
  }

  private ghostUpdate(dt: number, s: FrameState) {
    const g = s.ghost;
    const d = g?.d ?? s.d;
    const at = this.side(d, GHOST_L, 0.05);
    this.ghost.group.position.copy(at);
    this.face(this.ghost.group, d);
    if (g) this.ghost.update(dt, ghostCadence(g.v), g.v);
    this.ghost.setOpacity((g?.opacity ?? 0) * this.clearOf(at));
  }

  /** How much of someone at `at` to show: once you've dropped them, they thin out before the camera passes through them. */
  private clearOf(at: THREE.Vector3) {
    return Math.min(1, Math.max(0, (this.camera.position.distanceTo(at) - 2.5) / 2.5));
  }

  /** Put the pacer where they are now. Returns how much they're there, 0…1. */
  private pacerUpdate(dt: number, { d, pacer: p }: FrameState) {
    const at = this.side(p?.d ?? d, p?.l ?? 0, 0.05);
    this.pacer.group.position.copy(at);
    this.face(this.pacer.group, p?.d ?? d);
    if (p) this.pacer.update(dt, ghostCadence(p.v), p.v);
    const there = p ? p.there * this.clearOf(at) : 0;
    this.pacer.setThere(there);
    return there;
  }

  private get programs() {
    return this.renderer.info.programs as unknown as Program[];
  }

  /** Shaders deleted while the browser is still compiling them make it complain, so those go once they're done. */
  private finishCompiling() {
    const late = this.programs.filter((p) => !p.isReady());
    if (!late.length) return;
    const done = (async () => {
      while (!late.every((p) => p.isReady())) await breathe(50);
    })();
    for (const p of late) {
      const destroy = p.destroy.bind(p);
      p.destroy = () => void done.then(destroy);
    }
  }

  /** It may be only half built. */
  dispose() {
    this.finishCompiling();
    this.effects?.dispose();
    this.far.dispose();
    this.crowd.dispose();
    this.sky?.dispose();
    this.reflections?.dispose();
    this.forest?.dispose();
    this.signs?.dispose();
    for (const m of this.depths) m.dispose();
    this.sun?.dispose();
    this.riderShadow?.dispose();
    this.railway?.dispose();
    this.riverScene?.dispose();
    this.pathStage?.dispose();
    this.lakeScene?.dispose();
    this.emberScene?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      // where each copy stands, and its color, aren't part of the shape
      if (o instanceof THREE.InstancedMesh) o.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    // the next world uses the same canvas, and three.js expects to find it with nothing set
    this.renderer.resetState();
    this.renderer.dispose();
  }
}
