/**
 * The 3D world for one route: a low-poly three.js scene built entirely from the route at load time (no assets).
 *
 * The road is one closed strip, so a lap runs straight into the next with nothing to line up. The ground is a
 * heightfield from terrain.ts, cut into tiles so the GPU skips what's off screen. Background mountains stand outside
 * the modeled ground, so they can never rise through the road.
 */
import * as THREE from 'three/webgpu';
import { facingAt, routeAt, type Route } from '../game/routes';
import type { CameraMode, SkyTheme } from '../settings';
import { shotFor } from './chase';
import { Effects, lively, small, tagSmall } from './effects';
import { Crowd } from './crowd';
import { makeRoom, planLandmarks, type Placed } from './landmarkPlan';
import { buildHorizon, FAR_M } from './horizon';
import { CHARACTER, LOOK, type SceneLook } from './looks';
import { ghostCadence, type GhostState } from './ghost';
import { GhostModel } from './ghostModel';
import { rng } from './kit';
import { setLights } from './lights';
import { detailFor, type Detail, type Quality } from './quality';
import { Reflections } from './reflections';
import { makeRenderer, start } from './renderer';
import type { Look } from '../game/look';
import { RiderModel } from './rider';
import { PacerModel } from './pacerModel';
import type { PacerState } from './pacerView';
import { RiderShadow } from './riderShadow';
import { disposeTree } from './riderParts';
import { RoadPaint } from './roadPaint';
import { Sun, SunShadow, tellSharp } from './sunShadow';
import { slim } from './slim';
import { Sky, skyDir } from './sky';
import { Scenery } from './scenery';
import { standAside } from './shaders';
import { breathe, inSlices, type Steps } from './steps';
import { gridInSteps, Terrain, type TerrainGrid } from './terrain';
import { buildLand, Cover } from './ground';
import { Place } from './place';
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
  /** draw with WebGL 2 even where there is WebGPU, to see that it still works */
  oldGraphics?: boolean;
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

/** how far along loading is, 0…1, and what it's doing */
export type Progress = (share: number, doing: string) => void;

/** parts of buildings that look smaller than this are left out (pixels across, scenery.ts) */
const LEAVE_OUT_PX = { low: 1.5, high: 1, ultra: 1 };

/**
 * One route's scene. Making one only starts the renderer: `load` builds the rest a little at a time, or finish(build())
 * all at once.
 */
export class World {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, NEAR_M, FAR_M);
  private crowd = new Crowd(this.camera);
  terrain!: Terrain;
  private rider!: RiderModel;
  private ghost!: GhostModel;
  private pacer!: PacerModel;
  private sun!: Sun;
  private shadow = new SunShadow();
  private riderShadow!: RiderShadow;
  private paint!: RoadPaint;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInit = false;
  private lastRider = new THREE.Vector3();
  private marker!: THREE.Mesh;
  private sky!: Sky;
  plan!: Placed[];
  /** the road, and all that's along it */
  private place!: Place;
  /** the ground as drawn */
  private grid!: TerrainGrid;
  private look: SceneLook;
  private time = 0;
  private effects?: Effects;
  /** are small things marked for the effects? */
  private tags = { on: false };
  private wind = new Wind();
  private reflections?: Reflections;
  /** too small to matter in the water's reflection */
  private unreflected: (THREE.Object3D | undefined)[] = [];
  readonly scenery = new Scenery();
  detail: Detail;

  constructor(
    canvas: HTMLCanvasElement,
    readonly route: Route,
    public opts: WorldOpts,
  ) {
    const low = opts.quality === 'low';
    // it's drawn a few times a frame, and once is enough to work out where everything in it is
    this.scene.matrixWorldAutoUpdate = false;
    const t = (this.look = LOOK[route.land][opts.theme]);
    const effects = opts.quality === 'ultra' ? t.effects : undefined;
    // they smooth the edges themselves; the page doing it as well would take several times its memory
    this.renderer = makeRenderer({ canvas, antialias: !low && !effects, powerPreference: 'high-performance', forceWebGL: opts.oldGraphics });
    const withEffects = effects;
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
   * Build it without holding up the page. False if `stopped` said to give up (and dispose of it) on the way.
   */
  async load(progress: Progress, stopped: () => boolean): Promise<boolean> {
    // it may not be wanted after all: React makes everything twice while developing, and throws the first away at once
    await breathe();
    if (stopped()) return false;
    await this.start();
    if (stopped()) return false;
    await inSlices(this.build(progress), stopped);
    return !stopped();
  }

  /** Get hold of the graphics card, before anything else. */
  async start() {
    const { renderer } = this;
    await start(renderer);
    // If a browser can't do one of the shaders, only what it's on should be missing. three.js leaves that out once it
    // knows, but by then it's been recorded, and one bad thing in there leaves the whole picture black
    let tries = 20;
    const say = renderer.onError;
    renderer.onError = (e) => {
      say.call(renderer, e);
      if (tries-- > 0) this.scenery.again();
    };
    // three.js would do it when it first draws, but the picture in the water is worked out before then
    this.camera.coordinateSystem = this.renderer.coordinateSystem;
    this.camera.updateProjectionMatrix();
  }

  /** Everything in the scene, a piece at a time. */
  *build(progress: Progress = () => {}): Steps {
    const { route, opts } = this;
    const low = opts.quality === 'low';
    const t = this.look;
    progress(0, 'Shaping the land');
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
    this.sun = new Sun(t.sun, t.sunI);
    const sunDir = skyDir(t.sunAz, t.sunEl);
    this.sun.position.copy(sunDir);
    this.sun.castShadow = !low;
    this.sun.shadow = this.shadow;
    this.shadow.mapSize.set(SHADOW_MAP_PX, SHADOW_MAP_PX);
    this.shadow.camera.far = SHADOW_FAR_M;
    this.shadow.sharpM = SHARP_M[opts.camera];
    this.shadow.sharp = this.detail.quality === 'ultra';
    this.scene.add(this.sun);
    this.riderShadow = new RiderShadow(sunDir);
    this.sun.dimmers = [...(this.sky.shadow ? [{ by: this.sky.shadow }] : []), { by: this.riderShadow, aside: true }];
    this.show(this.sky.mesh);
    yield;

    const show = (...things: THREE.Object3D[]) => this.show(...things);
    const cover = new Cover(route, t, this.terrain.lake?.level);
    yield* buildLand({ terrain: this.terrain, grid: this.grid, cover, look: t, shaded: !low, show });
    this.place = new Place({ route, terrain: this.terrain, plan: this.plan, grid: this.grid, cover, look: t, heights: route, dusk: opts.theme === 'dusk', low, wind: this.wind, sunDir, reflections, show });
    this.place.buildRoad();
    yield;
    progress(0.5, 'Planting the trees');
    yield* this.place.buildTrees();
    if (!low) this.place.buildMeadow();
    yield;
    progress(0.7, 'Adding the landmarks');
    yield;
    const { horizon } = CHARACTER[route.land];
    this.show(buildHorizon(horizon, this.terrain, route.def.scenery.hills, t.far, rng(99)));
    this.place.buildMarkers();
    yield;
    yield* this.place.buildSights();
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
    this.unreflected = [...this.place.tiny, this.paint.mesh, this.marker];
    this.scenery.take(this.scene, [this.rider.group, this.ghost.group, this.pacer.group, this.crowd.group, this.sky.mesh, this.paint.mesh, this.marker, ...this.place.living], this.unreflected, { first: !low, mirrored: !!this.reflections?.mirrored });
    // three.js asks this before it draws from any camera
    this.scene.onBeforeRender = (_r, _s, camera) => this.scenery.seenBy(camera, camera === this.camera ? 'view' : this.shadow.has(camera) ? 'sun' : 'mirror');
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
    }
  }

  /** world position `l` meters to the right of the road at distance d, `up` above the road surface */
  private side(d: number, l: number, up = 0) {
    const p = routeAt(this.route, d);
    return new THREE.Vector3(p.x - p.dz * l, p.y + up, p.z + p.dx * l);
  }

  // ---------------------------------------------------------------- scenery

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
      this.sun.reshade();
      for (const o of [this.scene, this.scenery.kept]) tellSharp(o, false);
      this.scenery.recast();
    }
    this.sky.setQuality(q);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    if (q === 'low') {
      this.rider.calm();
      for (const x of [this.wind, this.reflections, this.sky.shadow]) if (x) x.live.on = false;
      this.place.setLow();
    }
    this.place.showMeadow(q !== 'low');
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => (x.needsUpdate = true));
    });
    this.scenery.again();
  }

  frame(dt: number, s: FrameState) {
    this.time += dt;
    const p = routeAt(this.route, s.d);
    this.rider.group.position.set(p.x, p.y + 0.05, p.z);
    this.face(this.rider.group, s.d);
    this.rider.update(dt, s.cadence, s.v);

    this.paint.update(dt, { ...s, camera: this.opts.camera }, !!this.effects?.on);
    this.marker.visible = this.opts.camera === 'heli';
    this.marker.position.set(p.x, p.y + 4.2 + Math.sin(this.time * 3) * 0.3, p.z);
    this.marker.rotation.y += dt * 2;
    this.place.update(dt, this.time, s.d, s.v, p.x, p.z);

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
    this.camera.lookAt(this.camLook);
    if (this.camera.fov !== tgt.fov) {
      this.camera.fov += (tgt.fov - this.camera.fov) * Math.min(1, k * 2);
      this.camera.updateProjectionMatrix();
    }
    // the river falls along its course, so its mirror lies as high as the water by the rider
    const level = this.terrain.lake?.level ?? this.terrain.water(p.x, p.z)?.level ?? null;
    this.place.see(this.camera, this.reflections?.mirrored ? level : null);
    // how big something 1 m away has to be to cover a pixel
    const pixelOf = (tall: number) => (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / tall;
    const pixel = pixelOf(this.renderer.domElement.height * this.detail.share);
    this.crowd.update(pixel);
    this.ghostUpdate(dt, s);
    const pacing = this.pacerUpdate(dt, s);
    this.wind.update(this.time);
    const smallest = (px: number) => ({ least: px * LEAVE_OUT_PX[this.detail.quality], lit: pixel * LEAVE_OUT_PX[this.detail.quality] });
    // what's recorded holds on to the picture the water had
    if (this.reflections?.fit(this.renderer)) this.scenery.again();
    this.scenery.update(this.camera.position, { view: smallest(pixel), mirror: this.reflections?.mirrored ? smallest(pixelOf(this.reflections.tall(this.renderer))) : undefined });
    // everything is in its place now
    this.scene.updateMatrixWorld();
    this.sky.shadow?.draw(this.renderer, this.camera, this.time);
    this.riderShadow.draw(this.renderer, [1, pacing]);
    this.reflections?.draw(this.renderer, this.scene, this.camera, { sky: this.sky, sun: this.sun, time: this.time, level, hide: this.unreflected });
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

  /** It may be only half built. */
  dispose() {
    this.effects?.dispose();
    this.scenery.dispose();
    this.sky?.dispose();
    this.reflections?.dispose();
    this.place?.dispose();
    this.sun?.dispose();
    this.riderShadow?.dispose();
    const away = (o: THREE.Object3D) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      // where each copy stands, and its color, aren't part of the shape
      if (o instanceof THREE.InstancedMesh) o.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    };
    this.scene.traverse(away);
    this.scenery.kept.traverse(away);
    this.renderer.dispose();
  }
}
