/**
 * The 3D world for one route: a low-poly three.js scene built entirely from the route at load time (no assets).
 *
 * The road is one closed strip, so a lap runs straight into the next with nothing to line up. The ground is a
 * heightfield from terrain.ts, cut into tiles so the GPU skips what's off screen. Background mountains stand outside
 * the modeled ground, so they can never rise through the road.
 */
import * as THREE from 'three/webgpu';
import { facingAt, LAND_DEFS, routeAt, type LandId, type Route } from '../game/routes';
import { isTrip, roadAt } from '../game/world/trip';
import { worldRoads } from '../game/world/roads';
import { isIOS } from '../device';
import type { SkyTheme } from '../settings';
import { Beacons } from './beacons';
import { chapter, type Book } from './book';
import { carvingLive, sunColor, sunFrom } from './carved';
import { drop } from './card';
import { between, shotFor, startShot, type Shot } from './chase';
import { billows } from './clouds';
import { LANDS } from './coarse';
import { carvedInSteps, foliage } from './coverings';
import { Effects, small, tagSmall } from './effects';
import { Birds } from './birds';
import { Crowd, type Seer } from './crowd';
import { flocksBy, type Flock } from './flocks';
import { Flames } from './fire';
import { Flurries, snowClouds } from './flurries';
import { Forest } from './forest';
import { allForks } from './forks';
import type { Placed } from './landmarkPlan';
import { landsOf, Looks, whereOn, type Along } from './lands';
import { hillsLive } from './hillside';
import { buildHorizon, FAR_M } from './horizon';
import { CHARACTER, LOOK, type SceneLook } from './looks';
import { ghostCadence, type GhostState } from './ghost';
import { GhostModel } from './ghostModel';
import { rng } from './kit';
import { Lamps } from './lampLight';
import { leanAt } from './lean';
import { setLights } from './lights';
import { detailFor, type Detail, type Quality } from './quality';
import { Reflections } from './reflections';
import { ripplePicture } from './ripples';
import { forgetDrawn, gather, Later, makeRenderer, start } from './renderer';
import type { Look } from '../game/look';
import { RiderModel } from './rider';
import { PacerModel } from './pacerModel';
import type { PacerState } from './pacerView';
import { RiderShadow } from './riderShadow';
import { disposeTree, letGo } from './riderParts';
import { ROAD_UP_M } from './roadSurface';
import type { Frame, Room } from './screen';
import { PAINT_AHEAD_M } from './signs';
import { ShadowTurns, Sun, SunShadow, tellSharp } from './sunShadow';
import { shinesUnder } from './metal';
import { Moments } from './moments';
import { slim } from './slim';
import { Swerve } from './swerve';
import { Smoke } from './smoke';
import { ChangingSky, Sky, skyDir } from './sky';
import type { Handover } from './handover';
import { Haze } from './haze';
import { Hidden } from './hidden';
import { Heap, LONG_LISTS } from './heap';
import { moves, Scenery } from './scenery';
import { standAside } from './shaders';
import { breathe, finish, inSlices, waitFor, type Steps } from './steps';
import { gridHeightAt, type Terrain, type TerrainGrid } from './terrain';
import { buildLand, Cover } from './ground';
import { coverPicture } from './groundCover';
import { Place } from './place';
import { Pulse } from './pulse';
import { quiet } from './quiet';
import { Thicket } from './trees';
import { WarmUp } from './warmUp';
import { Wind } from './wind';
import { NO_WAY, type Way } from './way';
import { WayPaint } from './wayPaint';
import { placeShown } from './whereabouts';

/**
 * Nothing closer to the camera than this is drawn. The smaller it is, the worse far-off heights can be told apart: at 0.1
 * the lake flickered with the ground under it.
 */
const NEAR_M = 0.6;
/** how far from the camera shadows reach; they fade in over the last few meters, too far off to notice */
const SHADOW_FAR_M = 200;
/** the first picture waits no longer than this for the graphics card to be ready for it (ms) */
const SHADERS_MS = 15_000;
/** signs this near are painted before you set off, or given to the graphics card, so many a frame, and the others on the way, one in so many frames (m) */
const PAINT_FIRST_M = 250;
const PAINT_FIRST = 8;
const PAINT_EVERY = 10;
/** each of the two shadow maps is this many pixels square */
const SHADOW_MAP_PX = 2048;
/** on ultra a third covers only this far from the camera, sharp enough for the shadows by your wheels: past the rider, and little more */
const SHARP_M = 16;

/** the camera is through an arch by the time the rider is this far past it (m) */
const THROUGH_M = 10;

export interface WorldOpts {
  theme: SkyTheme;
  look: Look;
  quality: Quality;
  /** is nobody waiting for it yet? Then all else that the page has to do goes first (quiet.ts) */
  gently?: () => boolean;
  /** what has been worked out beforehand, for this sky and quality */
  book?: Book;
  /** the graphics card is getting on with all it will be asked: this is once it's done */
  shaders?: Promise<unknown>;
}

export interface FrameState {
  d: number;
  /** m/s */
  v: number;
  cadence: number;
  /** what's painted on the road */
  way?: Way;
  /** where the picture of the start is on the screen, for a ride that begins as one sees it there, and whether it's still to begin */
  start?: { at: Frame; waits: boolean } | null;
  /** the rider has stopped in the middle of a ride */
  standing?: boolean;
  /** they'd rather have less motion: the camera stays where it is, and nothing unrolls */
  still?: boolean;
  /** what the numbers on the screen leave for the rider */
  room?: Room;
  /** the rider setting the pace of your best time, when there is one */
  ghost?: GhostState | null;
  /** the pacer, while there is one */
  pacer?: PacerState | null;
}

/** the ghost rides this far to your right (m) */
const GHOST_L = 1.1;
/** a rider's helmet ends this far over the road (m) */
const HEAD_M = 1.85;
/** a pacer is still beside you up to this far behind (m) */
const BESIDE_M = 0.8;
/** terrain mesh spacing (m) */
export const GRID_HIGH_M = 16;
export const GRID_LOW_M = 24;

/** a rider who moves further than this from one frame to the next has gone somewhere else (m) */
const JUMP_M = 80;
/** the world is seen from one end to the other, so further than a route (m) */
const WORLD_FAR_M = 21_000;
/** things move along its other roads when they're this near (m) */
const LIVELY_M = 2500;
/** a pond this near shows what's round it, if no other water is nearer (m) */
const POND_M = 350;
/** the light of one land gives way to the next's this quickly (s), but at once when you've been put somewhere else this far off (m) */
const LIGHT_SEC = 5;
const ELSEWHERE_M = 300;

/** which of the lands has the mountain */
const MOUNTAIN = LANDS.indexOf('emberwood');

/** the shaders of this many kinds of things are asked for at once, while the world is being built */
const TOGETHER = 16;
/** and while nobody is waiting for it, when none of it may take long */
const GENTLY = 1;

/** pictures that shaders can't do without, painted once: every world has the same ones */
const PAINTED = [coverPicture, billows, ripplePicture, foliage];

/** One after the other. */
function* eachOf(all: Steps[]): Steps {
  for (const steps of all) yield* steps;
}

/** how far along loading is, 0…1, and what it's doing */
export type Progress = (share: number, doing: string) => void;

/** parts of buildings that look smaller than this are left out (pixels across, scenery.ts) */
const LEAVE_OUT_PX = { low: 1.5, medium: 1, ultra: 1 };

/** and those smaller than this in a picture of the sun's shadows cast none there (its pixels, sunShadow.ts) */
const SHADE_PX = 1.5;

/** How high the land is, and what color a road or its lines are. The world goes on asking for as long as it's there, so these aren't made in one of its steps (`build`). */
const heightsOn = (grid: TerrainGrid) => (x: number, z: number) => gridHeightAt(grid, x, z);
const roadColorsOf = (looks: Looks, land: { sharesAt(x: number, z: number): number[] }) => (of: 'road' | 'line', x: number, z: number) => looks.color(of, land.sharesAt(x, z));

/**
 * One route's scene, or the whole world's. Making one only starts the renderer: `load` builds the rest a little at a time, or finish(build())
 * all at once.
 */
export class World {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, NEAR_M, FAR_M);
  terrain!: Terrain;
  private rider!: RiderModel;
  private ghost!: GhostModel;
  private pacer!: PacerModel;
  private sun!: Sun;
  private shadow = new SunShadow();
  /** Who's looking through this camera? */
  private seer = (camera: THREE.Camera): Seer => (camera === this.camera ? 'view' : (this.shadow.shadeOf(camera) ?? 'mirror'));
  private crowd = new Crowd(this.camera, this.seer);
  private shadowTurns = new ShadowTurns();
  private riderShadow!: RiderShadow;
  private paint!: WayPaint;
  private moments = new Moments();
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private aside = new THREE.Vector2();
  private camInit = false;
  private lastRider = new THREE.Vector3();
  /** over to a road chosen at the last moment: you and the pacer, and how far along the last frame had each */
  private swerves = { rider: { by: new Swerve(), d: 0 }, pacer: { by: new Swerve(), d: 0 } };
  /** the way that's up for the rider, who may be leaning over */
  private up = new THREE.Vector3();
  private sky!: Sky;
  plan!: Placed[];
  private ponds: { ball: THREE.Sphere; level: number }[] = [];
  /** the road, and all that's along it; the world has several */
  private places: { along: Along; place: Place }[] = [];
  private look: SceneLook;
  /** in the world the light changes on the way from land to land */
  private haze!: Haze;
  private changing?: { looks: Looks; sky: ChangingSky; hemi: THREE.HemisphereLight; shares: number[] };
  private time = 0;
  /** the same, for shaders */
  private clock = { value: 0 };
  private effects?: Effects;
  /** are small things marked for the effects? */
  private tags = { on: false };
  private wind = new Wind();
  private flurries?: Flurries;
  private smoke!: Smoke;
  private flames!: Flames;
  private birds!: Birds;
  /** those that light things up, after dark */
  private lamps?: Lamps;
  private reflections?: Reflections;
  private forest!: Forest;
  private beacons!: Beacons;
  /** too small to matter in the water's reflection */
  private unreflected: (THREE.Object3D | undefined)[] = [];
  readonly scenery = new Scenery();
  /** is it still being drawn? */
  readonly pulse = new Pulse();
  readonly hidden = new Hidden(this.scenery.blocks, (same, movedM) => this.pulse.answered(same, movedM));
  private later?: Later;
  private handover?: Handover;
  /** disposed of */
  private gone = false;
  private warmUp = new WarmUp(this.scenery);
  /** has one of each kind of thing still to come been put up to be drawn ahead of time (scenery.ts)? */
  private paints = 0;
  private rehearsed = false;
  /** has it been, once: until then nobody is looking */
  private prepared = false;
  /** has there been a frame yet? */
  private begun = false;
  detail: Detail;
  /** are edges smoothed? */
  private smooth: boolean;

  constructor(
    canvas: HTMLCanvasElement,
    public route: Route,
    public opts: WorldOpts,
  ) {
    const low = opts.quality === 'low';
    // it's drawn a few times a frame, and once is enough to work out where everything in it is (whereabouts.ts)
    this.scene.matrixWorldAutoUpdate = false;
    const t = (this.look = LOOK[this.home][opts.theme]);
    const effects = opts.quality === 'ultra' ? t.effects : undefined;
    // the pixels of an iPad or iPhone are too small to need it, and on an iPad it takes about 150 MB
    this.smooth = !low && !isIOS();
    // effects smooth the edges themselves; the page doing it as well would take several times its memory
    this.renderer = makeRenderer({ canvas, antialias: this.smooth && !effects, depth: !effects, powerPreference: 'high-performance' });
    const withEffects = effects;
    this.detail = detailFor(opts.quality === 'ultra' && !withEffects ? 'medium' : opts.quality);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.detail.maxRatio));
    this.renderer.shadowMap.enabled = !low;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (opts.theme === 'dusk' && !low) this.lamps = new Lamps();
    if (withEffects) {
      this.effects = new Effects(this.renderer, effects, this.smooth ? 4 : 0, this.lamps);
      this.tags.on = true;
    }
  }

  private get gently() {
    return !!this.opts.gently?.();
  }

  /** Whose sun and mountains there are: the world has the lake's, and the looks of all its lands (lands.ts). */
  private get home(): LandId {
    return isTrip(this.route) ? 'lake' : this.route.land;
  }

  /**
   * Build it without holding up the page. False if `stopped` said to give up (and dispose of it) on the way.
   */
  async load(progress: Progress, stopped: () => boolean): Promise<boolean> {
    // it may not be wanted after all: React makes everything twice while developing, and throws the first away at once
    await breathe();
    if (stopped()) return false;
    await this.start();
    if (stopped()) return false;
    await inSlices(this.build(progress), stopped, () => (this.gently ? quiet(() => !this.gently) : breathe()));
    // the first picture asks for some of it on the spot, and the page would stand still until each is there
    if (this.opts.shaders) await waitFor(this.opts.shaders, () => SHADERS_MS, () => this.gently);
    return !stopped();
  }

  /** Get hold of the graphics card, before anything else. */
  async start() {
    const { renderer } = this;
    await start(renderer);
    // it wasn't there yet to be let go of
    if (this.gone) return letGo(renderer);
    this.later = new Later(renderer);
    this.handover = gather(renderer);
    this.scenery.heap = new Heap(this.handover.card, { long: LONG_LISTS[this.opts.quality] });
    // If a browser can't do one of the shaders, only what it's on should be missing. three.js leaves that out once it
    // knows, but by then it's part of the picture, and one bad thing in there leaves all of it black
    let tries = 20;
    const say = renderer.onError;
    renderer.onError = (e) => {
      say.call(renderer, e);
      // three.js's types say it's a text
      const { type, message } = e as unknown as { type: string; message: string };
      this.pulse.complained(`${type}: ${message}`, performance.now());
      // one bad picture would take the whole frame with it
      if (this.handover) this.handover.on = false;
      if (tries-- > 0) this.scenery.again();
    };
    // three.js would do it when it first draws, but the picture in the water is worked out before then
    this.camera.coordinateSystem = this.renderer.coordinateSystem;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Everything in the scene, a piece at a time. No function that's still of use after that is made in here: with it, Safari
   * would keep all that was ever in hand here, and in every step on the way, and go through that whenever it tidies up.
   */
  *build(progress: Progress = () => {}): Steps {
    const { route, opts } = this;
    const { book } = opts;
    const low = opts.quality === 'low';
    const t = this.look;
    progress(0, 'Shaping the land');
    for (const p of PAINTED) yield* p.inSteps();
    if (this.detail.quality === 'ultra') yield* carvedInSteps();
    const { terrain, along, grid } = yield* landsOf(route, low ? GRID_LOW_M : GRID_HIGH_M, book);
    this.terrain = terrain;
    this.plan = along.flatMap((a) => a.plan);
    this.ponds = this.plan.flatMap(({ x, z, r, water }) => (water ? [{ ball: new THREE.Sphere(new THREE.Vector3(x, water.level, z), r - water.bank), level: water.level }] : []));
    const looks = isTrip(route) ? new Looks(opts.theme) : undefined;
    const sky = looks && new ChangingSky(looks.all);
    const lowest = Math.min(...along.map((a) => a.route.minY));
    progress(0.3, 'Shaping the land');
    yield;

    carvingLive.on = this.detail.quality === 'ultra';
    hillsLive.on = this.detail.quality !== 'low';
    this.scene.background = new THREE.Color(t.horizon);
    // the mountain's own road, whichever roads there are besides
    const ground = looks ? worldRoads().roads.mountain.route : route;
    const snowy = !!looks || CHARACTER[route.land].alpine;
    this.sky = new Sky(t, lowest, this.detail.quality, sky?.paints, snowy ? snowClouds(ground) : undefined);
    if (!low) this.reflections = new Reflections(t, this.detail.quality === 'ultra', sky?.paints);
    const { reflections } = this;
    const sunDir = skyDir(t.sunAz, t.sunEl);
    const haze = (this.haze = new Haze(sunDir));
    haze.color.set(t.fog);
    haze.mid.set(t.skyMid);
    haze.ground.set(t.plain);
    haze.set(new THREE.Color(t.horizon), new THREE.Color(t.sun), t.fogNear, t.fogFar);
    (this.scene as unknown as { fogNode: unknown }).fogNode = haze.node;
    const hemi = new THREE.HemisphereLight(t.hemiSky, t.hemiGround, t.hemiI);
    this.scene.add(hemi);
    // two shadow maps fitted to the view, a sharp one up close and a wide one beyond it, fading out at SHADOW_FAR_M
    this.sun = new Sun(t.sun, t.sunI);
    this.sun.position.copy(sunDir);
    sunFrom.value.copy(sunDir).normalize();
    sunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    shinesUnder(this.sky.paints, t.plain, t.sunEl < 25 ? 0.3 : 0.6);
    this.sun.castShadow = !low;
    this.sun.shadow = this.shadow;
    this.shadow.mapSize.set(SHADOW_MAP_PX, SHADOW_MAP_PX);
    this.shadow.camera.far = SHADOW_FAR_M;
    this.shadow.sharpM = SHARP_M;
    this.shadow.sharp = this.detail.quality === 'ultra';
    this.scene.add(this.sun);
    if (looks && sky) {
      this.camera.far = WORLD_FAR_M;
      this.camera.updateProjectionMatrix();
      this.changing = { looks, sky, hemi, shares: [] };
      this.lightAt(0, 0);
    }
    this.riderShadow = new RiderShadow(sunDir);
    this.sun.dimmers = [...(this.sky.shadow ? [{ by: this.sky.shadow }] : []), { by: this.riderShadow, aside: true }];
    this.show(moves(this.sky.mesh));
    yield;

    this.smoke = new Smoke(this.wind.time, sunDir, low);
    this.flames = new Flames(this.wind.time);
    const show = this.show.bind(this);
    const cover = new Cover(ground, t, terrain.lake?.level, looks?.blend(terrain), this.clock);
    const land = yield* chapter(book, 'ground', buildLand({ terrain, grid, cover, shaded: !low, show }));
    yield* this.getReady();
    const roadColor = looks && roadColorsOf(looks, terrain);
    if (roadColor) yield* allForks.inSteps();
    for (const a of along) {
      const look = looks ? LOOK[a.route.land][opts.theme] : t;
      const others = along.filter((o) => o !== a).flatMap((o) => o.plan);
      // the world's mountain road belongs to the mountain, whose snow is by its own height
      const heights = CHARACTER[a.route.land].alpine ? ground : a.route;
      this.places.push({ along: a, place: new Place({ ...a, others, grid, land, cover, look, roadColor, heights, clock: this.clock, dusk: opts.theme === 'dusk', low, lamplit: !!this.effects, wind: this.wind, smoke: this.smoke, reflections, show }) });
      yield;
    }
    const each = (build: (place: Place) => Steps) => eachOf(this.places.map(({ place }) => build(place)));
    yield* chapter(book, 'roads', each((place) => place.buildRoad()));
    yield* this.getReady();
    yield* chapter(book, 'beside', each((place) => place.planBeside()));
    const plots = this.places.find(({ place }) => place.onPlots)?.place.onPlots;
    const woods = new Thicket();
    yield* this.getReady();
    for (const [i, { along: { id }, place }] of this.places.entries()) {
      progress(0.5 + (0.2 * i) / this.places.length, 'Planting the trees');
      yield* chapter(book, `trees ${id}`, place.buildTrees(woods, plots));
      if (!low) place.buildMeadow();
      yield;
      yield* this.getReady();
    }
    // all the woods together: a few kinds of tree, drawn once each however many roads they stand by
    this.wind.live.on = !low;
    this.forest = new Forest(low, this.wind, { sun: sunDir, ground: heightsOn(grid) });
    yield* this.forest.prepare();
    this.forest.plant(this.places.flatMap(({ place }) => place.trees));
    this.show(moves(this.forest.group));
    for (const { place } of this.places) place.trees = [];
    yield;
    yield* this.getReady();
    this.show(buildHorizon(CHARACTER[this.home].horizon, terrain, LAND_DEFS[this.home].scenery.hills, t.far, rng(99)));
    for (const [i, { along: { id }, place }] of this.places.entries()) {
      progress(0.7 + (0.2 * i) / this.places.length, 'Adding the landmarks');
      yield;
      yield* chapter(book, `sights ${id}`, place.buildSights());
      yield* this.getReady();
    }
    yield* this.getReady(true);
    this.beacons = new Beacons(this.places.flatMap(({ place }) => place.beacons));
    this.show(moves(this.beacons.group));
    yield* this.crowd.build(!low);
    this.show(moves(this.crowd.group));
    yield;
    const flocks: Flock[] = [];
    for (const a of along) {
      const plan = [...a.plan, ...along.filter((o) => o !== a).flatMap((o) => o.plan)];
      flocks.push(...flocksBy({ route: a.route, terrain: a.terrain, plan, ground: heightsOn(grid), low }, a.plan));
      yield;
    }
    this.birds = new Birds(flocks);
    this.show(...[this.birds.group, this.smoke.mesh, this.flames.mesh].map(moves));
    yield;
    progress(0.9, 'Getting the light right');

    this.rider = new RiderModel(opts.look);
    yield;
    this.ghost = new GhostModel(opts.look);
    yield;
    this.pacer = new PacerModel(opts.look);
    this.riderShadow.cast(this.rider.group, this.pacer.group);
    this.smallRider();
    this.show(...[this.rider.group, this.ghost.group, this.pacer.group].map(moves));
    yield;

    this.paint = new WayPaint(route);
    this.show(...this.paint.meshes.map(moves));
    if (snowy) {
      this.flurries = new Flurries(ground, looks ? LOOK.emberwood[opts.theme] : t);
      if (low) this.flurries.calm();
      this.show(moves(this.flurries.mesh));
    }
    yield* this.getReady(true);

    yield* chapter(book, 'shade', this.forest.settle());
    this.reflections?.find(this.scene);
    yield;
    const tiny = [...this.places.flatMap(({ place }) => place.tiny), ...this.paint.meshes, this.flurries?.mesh, this.birds.group, this.smoke.mesh];
    yield* chapter(book, 'far', this.scenery.take(this.scene, tiny, { first: !low, mirrored: !!this.reflections?.mirrored }));
    this.unreflected = tiny.filter((o) => o?.parent);
    this.reflections?.settle();
    for (const { place } of this.places) place.settle();
    this.followCameras();
  }

  /** Put together what each camera sees, which three.js asks for before it draws from it. */
  private followCameras() {
    this.scene.onBeforeRender = (_r, _s, camera) => {
      const as = this.seer(camera);
      this.scenery.seenBy(camera, as);
      this.crowd.seenBy(as);
      this.forest.seenBy(as);
    };
  }

  /**
   * Have the graphics card start on the shaders of what's in the scene so far, for the view, the shadows and the water
   * (warmUp.ts).
   */
  private *getReady(last = false): Steps {
    const { scene, renderer, camera, sun, scenery } = this;
    if (!this.later?.on || !this.card) return;
    const next = () => this.warmUp.next(this.gently ? GENTLY : TOGETHER, last);
    const { reflections, effects } = this;
    for (let some = next(); some; some = next()) {
      // the sun's shadows are drawn once a frame, and they're to be there for each of these
      renderer.updateFrame();
      const all = scene.children;
      const these = [...all.filter((o) => (o as THREE.Light).isLight), ...some, scenery.group];
      // water can't show itself
      const wet = some.filter((o) => (o.material as THREE.Material).userData.water);
      const pictures = [
        // its clouds would hold up the page until their own shaders are there
        () => reflections?.draw(renderer, scene, camera, { sun, time: 0, level: camera.position.y - 2, hide: wet, anyway: true }),
        () => (effects ? effects.drawScene(scene, camera) : renderer.render(scene, camera)),
      ];
      for (const draw of pictures) {
        yield;
        scene.children = these;
        scene.onBeforeRender = (_r, _s, c) => scenery.seenBy(c, this.seer(c));
        try {
          draw();
        } finally {
          scene.children = all;
        }
      }
    }
    yield;
  }

  /** Put things in the scene, with all their materials need, and start on their shaders. */
  private show(...things: THREE.Object3D[]) {
    for (const o of things) {
      slim(o);
      this.scene.add(o);
      this.crowd.take(o);
      if ([this.rider?.group, this.ghost?.group, this.pacer?.group].includes(o as THREE.Group)) standAside(o);
      if (this.shadow.sharp) tellSharp(o, true);
      if (this.effects) {
        tagSmall(o, this.tags);
        setLights(o, true);
      }
      this.lamps?.take(o);
      this.smoke?.take(o);
      this.flames?.take(o);
      if (this.forest?.take(o)) this.warmUp.add(this.forest.group);
      if (o === this.rider?.group) this.lamps?.light(o);
      this.warmUp.add(o);
    }
  }

  /** world position `l` meters to the right of the road at distance d, `up` above the road surface */
  private side(d: number, l: number, up = 0) {
    const p = routeAt(this.route, d);
    return new THREE.Vector3(p.x - p.dz * l, p.y + up, p.z + p.dx * l);
  }

  // ---------------------------------------------------------------- scenery

  // ---------------------------------------------------------------- per frame

  /** How big it is on the page. While it's hidden there it has no size, and nothing can be drawn on nothing: it keeps the one it had. */
  resize(w: number, h: number) {
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** About how much of the graphics card's memory it's using (MB). */
  get graphicsMB() {
    const { width, height } = this.renderer.domElement;
    // three.js counts each picture once, but with smooth edges the scene is drawn with four samples for each pixel, of 8 bytes
    // of color and 4 of depth. A card that needn't write them to memory (renderer.ts) only writes the depths, for the effects.
    const needNot = !!this.card && 'TRANSIENT_ATTACHMENT' in GPUTextureUsage;
    const sample = (needNot ? 0 : 4 * 8) + (needNot && !this.effects?.on ? 0 : 3 * 4);
    const smoothed = this.smooth ? width * height * this.detail.share ** 2 * sample : 0;
    return Math.round((this.renderer.info.memory.total + (this.scenery.heap?.bytes ?? 0) + smoothed) / 1e6);
  }

  /** And how much of that is for the shapes of the scenery. */
  get shapesMB() {
    return Math.round((this.scenery.heap?.bytes ?? 0) / 1e6);
  }
  /** How large its picture is (px). */
  get size(): [number, number] {
    const { width, height } = this.renderer.domElement;
    return [width, height];
  }

  /** Resolves once the graphics card is done with all it has been given. */
  drawn(): Promise<unknown> | undefined {
    return this.card?.queue.onSubmittedWorkDone();
  }

  /** Has everything in view been drawn, and all that's further on been rehearsed? The first frames are without what the graphics card is still working on. */
  get ready() {
    return this.prepared && this.drawnAll;
  }
  private get drawnAll() {
    return !this.later || this.later.ready;
  }

  /** What's in view is about to be drawn another way: wait for that, once, rather than have it all go missing for a moment. */
  private atOnce() {
    if (this.later) this.later.on = false;
  }

  /** Change what the rider has on (a level-up mid-ride), without rebuilding the world. */
  setRider(look: Look) {
    if (JSON.stringify(look) === JSON.stringify(this.opts.look)) return;
    this.opts = { ...this.opts, look };
    this.atOnce();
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
    this.show(...[this.rider.group, this.ghost.group, this.pacer.group].map(moves));
  }

  private smallRider() {
    if (this.detail.quality === 'low') this.rider.calm();
    this.rider.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) small(m);
    });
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
    if (this.effects) Object.assign(this.effects, { share: detail.share, smooth: !!detail.smooth && !this.smooth });
    if (detail.maxRatio !== was.maxRatio) this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, detail.maxRatio));
    if (q === was.quality) return;
    if (q !== 'ultra') carvingLive.on = false;
    if (q === 'low') hillsLive.on = false;
    this.shadowTurns.reset();
    this.atOnce();
    if (this.shadow.sharp && q !== 'ultra') {
      this.shadow.sharp = false;
      this.sun.reshade();
      tellSharp(this.scene, false);
    }
    this.sky.setQuality(q);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    if (q === 'low') {
      this.rider.calm();
      for (const x of [this.wind, this.reflections, this.sky.shadow, this.lamps]) if (x) x.live.on = false;
      this.flurries?.calm();
      for (const { place } of this.places) place.setLow();
      this.forest.setLow();
    }
    for (const { place } of this.places) place.showMeadow(q !== 'low');
    this.scene.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material ?? []].flat()) m.needsUpdate = true;
    });
    for (const m of this.scenery.materials) m.needsUpdate = true;
    this.scenery.again();
    // they're all drawn another way now
    this.rehearsed = false;
  }

  /** Draw a frame. */
  frame(dt: number, s: FrameState) {
    // whoever draws may only hear of it after one more: that would have three.js make its pictures again, and nobody to put them away
    if (this.gone) return;
    this.unseen = false;
    finish(this.drawing(dt, s));
  }

  /** nobody sees the picture that's being drawn */
  private unseen = false;
  /** The same for one that nobody sees yet, with rests: the first ones have a lot to get ready. */
  *frameInSteps(dt: number, s: FrameState): Steps {
    this.unseen = true;
    const steps = this.drawing(dt, s);
    while (!this.gone && !steps.next().done) {
      // what the page does meanwhile may do away with something it's drawn with
      this.handover?.end();
      yield;
      this.handover?.begin();
    }
  }

  private *drawing(dt: number, s: FrameState): Steps {
    this.renderer.updateFrame();
    this.handover?.begin();
    // the last one may have broken off halfway through some other picture
    this.renderer.setRenderTarget(null);
    this.renderer.autoClear = true;
    this.time += dt;
    this.clock.value = this.time;
    this.later?.update();
    const p = routeAt(this.route, s.d);
    const { d: at, l, veer } = this.swerved('rider', s.d);
    this.rider.group.position.copy(this.side(at, l, ROAD_UP_M));
    this.face(this.rider, s.d, s.v, veer);
    this.rider.update(dt, s.cadence, s.v);

    const { way = NO_WAY, start, standing = false, still = false } = s;
    this.paint.update(dt, { d: s.d, way, pacer: s.pacer, still }, !!this.effects?.on);
    if (this.changing) this.lightAt(p.x, p.z, dt, Math.hypot(p.x - this.lastRider.x, p.z - this.lastRider.z) > ELSEWHERE_M);
    for (const { along, place } of this.places) {
      const { d, off, on } = whereOn(along, this.route, s.d, p.x, p.z);
      // once more after you've left, to put away what's only seen from near
      const near = off < LIVELY_M;
      if (near) place.wake(true);
      if (near || place.lively) place.update(dt, this.time, d, on ? s.v : 0, p.x, p.z);
      if (!near) place.wake(false);
    }

    // somewhere else altogether, such as another start: straight there
    if (this.rider.group.position.distanceTo(this.lastRider) > JUMP_M) {
      this.camInit = false;
      this.moments.reset();
    }
    // at a junction it stays where the roads can be seen, but only rises to there once it's through the last arch before that
    const { fork } = way;
    this.moments.update(dt, { waits: start?.waits, junction: !!fork && s.d > fork.arch + THROUGH_M, standing: standing && !fork, still });
    let tgt = shotFor(this.route, (x, z) => this.terrain.heightAt(x, z), s.d, this.camera.aspect, s.room, this.moments);
    if (start && this.moments.start) tgt = between(tgt, startShot(p, start.at), this.moments.start);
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
    this.camera.lookAt(this.camLook);
    this.aim(tgt, k);
    this.camera.updateMatrixWorld();
    // the river falls along its course, so its mirror lies as high as the water by the rider
    const level = this.levelBy(s.d, p.x, p.z);
    const hazeM = this.haze.far;
    for (const { place } of this.places) yield* place.see(this.camera);
    yield;
    this.beacons.update(dt, this.camera.position);
    const glance = this.hidden.glance(this.camera);
    const seen = glance && { glance, version: this.hidden.version };
    // how big something 1 m away has to be to cover a pixel
    const pixelOf = (tall: number) => (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / tall;
    const pixel = pixelOf(this.renderer.domElement.height * this.detail.share);
    this.forest.update(this.camera, this.reflections?.mirrored ? level : null, hazeM, seen, pixel);
    yield;
    const shades = this.shadow.measure();
    this.crowd.update(pixel, { sharp: shades.sharp?.reach, mid: shades.mid?.reach, wide: shades.wide?.reach });
    this.ghostUpdate(dt, s);
    const pacing = this.pacerUpdate(dt, s);
    this.wind.update(this.time, this.camera.position);
    this.lamps?.update(riderPos, this.up.set(0, 1, 0).applyQuaternion(this.rider.group.quaternion));
    this.birds.update(dt, this.time, riderPos, s.v, this.camera);
    this.smoke.update(this.camera.position);
    this.flames.update(this.camera.position);
    this.flurries?.update(dt, this.time, this.camera, this.changing?.shares[MOUNTAIN] ?? 1, pixel);
    const smallest = (px: number) => ({ least: px * LEAVE_OUT_PX[this.detail.quality], lit: pixel * LEAVE_OUT_PX[this.detail.quality] });
    // what three.js was shown of the scenery holds on to the picture the water had
    if (this.reflections?.fit(this.renderer)) this.scenery.again();
    this.scenery.update(this.camera.position, { view: smallest(pixel), mirror: this.reflections?.mirrored ? smallest(pixelOf(this.reflections.tall(this.renderer))) : undefined, mid: (shades.mid?.pixel ?? 0) * SHADE_PX, wide: (shades.wide?.pixel ?? 0) * SHADE_PX, hazeM });
    yield;
    // the first picture would do it for all that are in it
    if (!this.begun) yield* this.paintFirst();
    if (!this.rehearsed && this.begun && this.drawnAll) {
      this.rehearsed = true;
      this.scenery.startRehearsing(this.camera.position, this.scene.children.filter((c) => c !== this.scenery.group), this.unreflected);
      yield;
    }
    this.scenery.rehearse(this.scene, !this.prepared, this.unseen);
    if (this.rehearsed) {
      if (!this.prepared) this.prepared = (yield* this.paintFirst()) && !this.scenery.rehearsing;
      else if (this.paints++ % PAINT_EVERY === 0) this.paintNext();
    }
    // everything is in its place now
    placeShown(this.scene);
    this.sky.shadow?.draw(this.renderer, this.camera, this.time);
    this.camera.updateMatrixWorld();
    this.scenery.glance = seen;
    this.scenery.standing(this.camera, this.hidden.camera);
    yield;
    this.hidden.look(this.renderer, this.camera, level);
    this.riderShadow.draw(this.renderer, [1, pacing]);
    if (this.effects?.on) this.lamps?.draw(this.renderer, this.rider.group);
    yield;
    // it has to be shown what would be in it
    const anyway = !this.prepared || (this.unseen && this.introducing);
    const mirror = this.reflections?.draw(this.renderer, this.scene, this.camera, { sky: this.sky, sun: this.sun, time: this.time, level: level ?? (anyway ? this.camera.position.y - 2 : null), hide: this.unreflected, anyway, shows: glance?.waterIn(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)) });
    yield;
    // while things are still getting ready, those that weren't yet would be missing from the pictures
    if (!this.prepared) for (const x of [this.sky, this.shadowTurns]) x.reset();
    this.sky.draw(this.renderer, this.camera, this.time);
    this.shadow.autoUpdate = this.shadowTurns.next(this.camera, mirror ?? null);
    if (this.effects) yield* this.effects.draw(this.scene, this.camera, dt, riderPos);
    else this.renderer.render(this.scene, this.camera);
    if (this.later) this.later.on = true;
    this.begun = true;
    this.handover?.end();
    this.pulse.drew();
  }

  /** Have the next picture painted that will be wanted: a sign you're coming to, or anything that's there for good. Was there one? */
  private paintNext() {
    return this.scenery.paintAhead(this.renderer, PAINT_AHEAD_M, Infinity);
  }
  /** Have them all painted, while nobody is waiting for anything. */
  *paintAll(): Steps {
    while (this.paintNext()) yield;
  }
  /** Is there still scenery that three.js hasn't been shown? Each frame shows it some. */
  get introducing() {
    return this.scenery.introducing;
  }

  /** Have a few of the signs nearby painted. Have they all been? */
  private *paintFirst(): Steps<boolean> {
    for (let i = 0; i < PAINT_FIRST; i++) {
      if (!this.scenery.paintAhead(this.renderer, PAINT_FIRST_M)) return true;
      yield;
    }
    return false;
  }

  /** Take in as much as `shot` does, and with what the camera looks at in the same place on the screen, or `k` of the way there. */
  private aim({ fov, aside: [x, y] = [0, 0] }: Shot, k: number) {
    const { camera, aside } = this;
    if (camera.fov === fov && aside.x === x && aside.y === y) return;
    camera.fov += (fov - camera.fov) * Math.min(1, k * 2);
    aside.set(aside.x + (x - aside.x) * k, aside.y + (y - aside.y) * k);
    // it never quite gets there
    if (aside.length() < 1e-4) aside.set(0, 0);
    if (aside.x || aside.y) camera.setViewOffset(camera.aspect, 1, aside.x * camera.aspect, aside.y, camera.aspect, 1);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  /** the height of the water by someone at d: there's one mirror, for the water that's nearest */
  private levelBy(d: number, x: number, z: number) {
    const { route, terrain } = this;
    const water = terrain.water(x, z);
    const pond = this.pondInView(Math.min(POND_M, water?.edge ?? Infinity));
    if (pond) return pond.level;
    const own = water?.level ?? null;
    if (isTrip(route) && ['valley', 'valleyToLake'].includes(roadAt(route, d).road)) return own ?? terrain.lake!.level;
    if (isTrip(route) && roadAt(route, d).road === 'jade') return terrain.jade!.level;
    return terrain.lake?.level ?? own;
  }

  /** The nearest pond you look down on, if there's one within `reach` (m). */
  private pondInView(reach: number) {
    const { position, projectionMatrix, matrixWorldInverse } = this.camera;
    let sees: THREE.Frustum | undefined;
    let best: { level: number } | undefined;
    for (const pond of this.ponds) {
      const away = pond.ball.distanceToPoint(position);
      if (away >= reach || pond.level > position.y) continue;
      sees ??= new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(projectionMatrix, matrixWorldInverse), this.camera.coordinateSystem);
      if (sees.intersectsSphere(pond.ball)) [reach, best] = [away, pond];
    }
    return best;
  }

  /** Light the scene as it is in the land at a spot, or the lands it's between: at once, or a little nearer to that than it was. */
  private lightAt(x: number, z: number, dt = 0, now = true) {
    const { looks, sky, hemi, shares } = this.changing!;
    const to = this.terrain.sharesAt(x, z);
    const k = now || !shares.length ? 1 : 1 - Math.exp(-dt / LIGHT_SEC);
    to.forEach((s, i) => (shares[i] = (shares[i] ?? 0) + (s - (shares[i] ?? 0)) * k));
    sky.mix(shares);
    looks.color('fog', shares, this.haze.color);
    looks.color('skyMid', shares, this.haze.mid);
    looks.color('plain', shares, this.haze.ground);
    looks.color('hemiSky', shares, hemi.color);
    looks.color('hemiGround', shares, hemi.groundColor);
    hemi.intensity = looks.number('hemiI', shares);
    looks.color('sun', shares, this.sun.color);
    this.sun.intensity = looks.number('sunI', shares);
    sunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    const horizon = looks.color('horizon', shares, this.scene.background as THREE.Color);
    this.haze.set(horizon, this.sun.color, looks.number('fogNear', shares), looks.number('fogFar', shares));
  }

  /** The road ahead has changed: you've chosen another way at a junction, or it's been laid out further. */
  setRoute(route: Route) {
    for (const { by, d } of Object.values(this.swerves)) by.change(this.route, route, d);
    this.route = route;
    if (this.paint) this.paint.route = route;
  }

  /**
   * Turn someone riding at distance d the way the road goes, leaning into its bends as they do at that speed (m/s), and
   * `veer` meters to the right with each one ridden.
   */
  private face(rider: Pick<RiderModel, 'face'>, d: number, v: number, veer = 0) {
    const { x, y, z } = facingAt(this.route, d);
    rider.face({ x: x - z * veer, y, z: z + x * veer }, leanAt(this.route, d, v));
  }

  private swerved(who: 'rider' | 'pacer', d: number) {
    this.swerves[who].d = d;
    return this.swerves[who].by.at(d);
  }

  private ghostUpdate(dt: number, s: FrameState) {
    const g = s.ghost;
    const d = g?.d ?? s.d;
    const at = this.side(d, GHOST_L, ROAD_UP_M);
    this.ghost.group.position.copy(at);
    this.face(this.ghost, d, g?.v ?? 0);
    if (g) this.ghost.update(dt, ghostCadence(g.v), g.v);
    this.ghost.setOpacity((g?.opacity ?? 0) * this.clearOf(at));
  }

  /** How much of someone at `at` to show: once you've dropped them, they thin out before the camera passes through them. */
  private clearOf(at: THREE.Vector3) {
    return Math.min(1, Math.max(0, (this.camera.position.distanceTo(at) - 2.5) / 2.5));
  }

  /** Put the pacer where they are now. Returns how much they're there, 0…1. */
  private pacerUpdate(dt: number, { d, pacer: p }: FrameState) {
    const { d: on, l, veer } = this.swerved('pacer', p?.d ?? d);
    const at = this.side(on, (p?.l ?? 0) + l, ROAD_UP_M);
    this.pacer.group.position.copy(at);
    this.face(this.pacer, p?.d ?? d, p?.v ?? 0, veer);
    if (p) this.pacer.update(dt, ghostCadence(p.v), p.v);
    const there = p ? p.there * this.clearOf(at) : 0;
    this.pacer.setThere(there);
    return there;
  }

  private head = new THREE.Vector3();
  private headAt = { x: 0, y: 0, seen: false };
  /** Where the pacer's head was last drawn, so far across and down the screen (0…1). With them behind you, or out of view, it's yours (`seen`: false). */
  get pacerAt(): Readonly<{ x: number; y: number; seen: boolean }> {
    const { head, headAt, camera } = this;
    /** that head, and how far in front of the camera it is (m) */
    const look = ({ position }: THREE.Object3D) => -head.copy(position).setY(position.y + HEAD_M).applyMatrix4(camera.matrixWorldInverse).z;
    const inView = () => {
      head.applyMatrix4(camera.projectionMatrix);
      return Math.abs(head.x) < 1 && Math.abs(head.y) < 1;
    };
    const yours = look(this.rider.group);
    headAt.seen = look(this.pacer.group) > Math.max(NEAR_M, yours - BESIDE_M) && inView();
    if (!headAt.seen) {
      look(this.rider.group);
      inView();
    }
    headAt.x = (head.x + 1) / 2;
    headAt.y = (1 - head.y) / 2;
    return headAt;
  }

  /** The camera has left its place behind the rider, who's resting. */
  get goesRound() {
    return this.moments.close > 0;
  }

  /** Give up its connection to the graphics card, and with it all that's there: the next one to draw gets another. */
  dropCard() {
    drop(this.card);
    this.card?.destroy();
  }
  private get card() {
    return (this.renderer.backend as unknown as { device?: GPUDevice }).device;
  }

  /** It may be only half built, or its graphics card gone: whatever breaks off, the rest is let go. */
  dispose() {
    this.gone = true;
    for (const x of [this.handover, this.effects, this.scenery, this.hidden, this.sky, this.reflections, ...this.places.map(({ place }) => place), this.sun, this.riderShadow, this.lamps]) letGo(x);
    const away = (o: THREE.Object3D) => {
      const m = o as THREE.Mesh;
      letGo(m.geometry);
      // where each copy stands, and its color, aren't part of the shape
      if (o instanceof THREE.InstancedMesh) letGo(o);
      for (const x of ([] as THREE.Material[]).concat(m.material ?? [])) letGo(x);
    };
    this.scene.traverse(away);
    for (const m of this.scenery.materials) letGo(m);
    letGo(this.renderer);
    // three.js holds on to the last thing it has drawn, and that to the scene it's in
    this.scene.clear();
    this.scene.onBeforeRender = () => {};
    forgetDrawn();
  }
}
