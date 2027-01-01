/**
 * The sun's shadows. three.js draws them into two pictures, one from the camera out to 50 m or so and one beyond it, so
 * those at your wheels are no sharper than those far up the road, and look blocky. This can add a third, of only what's
 * nearest the camera.
 */
import * as THREE from 'three/webgpu';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';
import { SunShadowNode } from 'three/addons/lights/SunShadowNode.js';
import { pulledView, pulls } from './pulled';
import { hardlyMoved } from './reflections';
import { traits, unwatched } from './shaders';
import { float, If, max, mix, onDisc, pixelTurn, positionView, positionWorld, property, renderGroup, select, shadowPositionWorld, smoothstep, texture, uniform, vec2, vec4, type Val } from './tsl';

/** how far round each place to blur the nearest, in pixels */
const BLUR = 2;
/** so many looks for each place */
const LOOKS = 5;
/** each picture fades into the next over this much of its depth */
const FADE = 0.1;

/** Something in the sun's way that isn't in its shadows: the clouds, and the riders. */
export interface Dimmer {
  /** how much of the sun gets to a place in the world, 0…1 */
  letsBy: Val;
  live?: { on: boolean };
}

/** How much of the sun gets to this pixel, 0…1. Only worked out for water and carved stone, which want to know where not to glint. */
export const sunReaches = property('float', 'sunReaches');

/** The sun, with what's in its way. */
export class Sun extends SunLight {
  /** the riders' shadows fall on everything but themselves, which `aside` on their materials' userData says */
  dimmers: { by: Dimmer; aside?: boolean }[] = [];

  /** There are more or fewer pictures of its shadows now. */
  reshade() {
    this.dispatchEvent({ type: 'dispose' } as never);
  }
}

/**
 * Have something cast its shadow with both its sides, for shapes that are open at the back or thin. They're drawn a
 * little further from the sun than they are, or their lit side would come out striped with its own shadow.
 */
export function thick(o: THREE.Object3D) {
  const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
  if (mat) mat.shadowSide = THREE.DoubleSide;
}

/**
 * The insides of three.js's shadows, as shaders. There the pictures lie side by side in one, all of which the graphics
 * card reads and writes again for each of them. Here each is a layer of its own, which it only has to write.
 */
class SunPictures extends SunShadowNode {
  /** what three.js keeps to itself */
  private inside = this as unknown as { shadow: SunShadow; shadowMap: THREE.RenderTarget; light: THREE.Light; _atlasSize: THREE.Vector2 };

  /** what everything is drawn with in them */
  getShadowMaterial() {
    const mat = (SunShadowNode.prototype as unknown as { getShadowMaterial(): THREE.NodeMaterial & { setupObserver(b: THREE.NodeBuilder): object; setupPositionView(b: THREE.NodeBuilder): Val } }).getShadowMaterial.call(this);
    const { setup, setupObserver, setupPositionView } = Object.getPrototypeOf(mat) as typeof mat;
    mat.setupObserver = (b: THREE.NodeBuilder) => unwatched(setupObserver.call(mat, b), mat) as never;
    mat.setup = (b: THREE.NodeBuilder) => {
      pulls(b);
      return setup.call(mat, b);
    };
    mat.setupPositionView = (b: THREE.NodeBuilder) => pulledView(b) ?? setupPositionView.call(mat, b);
    // three.js sets which sides are drawn for each thing in turn: see `thick`
    Object.defineProperty(mat, 'polygonOffset', { get: () => mat.side === THREE.DoubleSide });
    mat.polygonOffsetFactor = 4;
    mat.polygonOffsetUnits = 2;
    return mat;
  }

  /**
   * Which places each picture shows, and how far from the camera it begins, ends and starts to fade, and how far round a
   * place to look in it (0…1 across it). The same numbers for all shaders, where three.js would have each keep, update and send its own.
   */
  private layers = SHADES.map((_, i) => {
    const { inside } = this;
    const of = (type: string, get: () => unknown): Val => (uniform(type).setGroup(renderGroup) as Val).onRenderUpdate(get);
    const told = new THREE.Vector4();
    const depths = () => {
      const { shadow } = inside;
      // the nearest is seen so close up that its pixels show, so blur it over a few more of them: it's still the sharpest
      const wide = (shadow.radius * (i === 0 && shadow.sharp ? BLUR : 1)) / shadow.mapSize.x;
      return told.copy((shadow as unknown as Inside)._cascadeData[i] ?? told).setW(wide);
    };
    return { matrix: of('mat4', () => inside.shadow.getMatrix(i)), depths: of('vec4', depths) };
  });

  /** How much of the sun gets to a place in one of the pictures, 0…1: the average of a few looks round it, or all of it if it isn't in there. */
  private look(p: Val, layer: number, wide: Val): Val {
    const { depthTexture } = this.inside.shadowMap;
    // pictures have their tops first
    const at = vec2(p.x, p.y.oneMinus()).toVar();
    const seen = onDisc(LOOKS, pixelTurn).map((off) => texture(depthTexture!, at.add(off.mul(wide))).depth(layer).compare(p.z));
    const there = at.x.greaterThanEqual(0).and(at.x.lessThanEqual(1)).and(at.y.greaterThanEqual(0)).and(at.y.lessThanEqual(1)).and(p.z.lessThanEqual(1));
    return select(there, seen.reduce((a, b) => a.add(b)).div(LOOKS), float(1));
  }

  /** How much of the sun gets to a pixel. Put together anew for each shader, as three.js would have it: some of it is only worked out within a branch. */
  _setupCascades() {
    const { inside, layers } = this;
    const { shadow } = inside;
    // here, not within any of the branches
    pixelTurn.toStack();
    const at: Val = vec4(shadowPositionWorld, 1).toVar();
    const deep: Val = positionView.z.negate().toVar();
    const letsBy: Val = float(1).toVar('shadowValue');
    If(traits.z.greaterThan(0), () => {
      // from the widest on, so that each can fade into the one behind it
      for (let i = shadow.getViewportCount() - 1; i >= 0; i--) {
        const { matrix, depths } = layers[i];
        If(deep.greaterThanEqual(depths.x).and(deep.lessThan(depths.y)), () => {
          letsBy.assign(mix(this.look(matrix.mul(at).xyz.toVar(), i, depths.w), letsBy, smoothstep(depths.z, depths.y, deep)));
        });
      }
    });
    return letsBy;
  }

  setupRenderTarget(shadow: SunShadow, b: THREE.NodeBuilder) {
    const { x: w, y: h } = shadow.mapSize;
    const depth = shadow.getViewportCount();
    const no = undefined;
    // 16 bits are steps of less than a centimeter, which is finer than any of its pixels: 32 would take 25 MB more
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedShortType, no, no, no, no, no, no, no, depth);
    depthTexture.name = 'Sun Shadow / Depth';
    depthTexture.compareFunction = b.renderer.reversedDepthBuffer ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
    return { shadowMap: new THREE.RenderTarget(w, h, { count: 0, depth, depthTexture }), depthTexture };
  }

  // @ts-expect-error: it's given the frame, which three.js's types leave out
  renderShadow({ renderer, scene, camera }: { renderer: THREE.WebGPURenderer; scene: THREE.Scene; camera: THREE.Camera }) {
    const { shadow, shadowMap, light, _atlasSize: size } = this.inside;
    shadow.updateMatrices(light, camera);
    const { x: w, y: h } = size.copy(shadow.mapSize);
    const count = shadow.getViewportCount();
    shadowMap.setSize(w, h, count);
    const { name } = scene;
    scene.name = 'Shadow Map / Sun';
    renderer.autoClear = true;
    for (let i = 0; i < count; i++) {
      const at = shadow.getViewport(i);
      shadowMap.viewport.set(w * at.x, h * (1 - at.y - at.w), w * at.z, h * at.w);
      renderer.setRenderTarget(shadowMap, i);
      renderer.render(scene, shadow.getCamera(i));
    }
    scene.name = name;
  }
}

class SunNode extends SunLightNode {
  setupShadowNode() {
    return new SunPictures((this as unknown as { light: never }).light) as never;
  }

  /** What takes no shadows is drawn with the same shader as what does (`traits`): two would take a device twice as long to make. */
  setup(b: THREE.NodeBuilder) {
    const { object } = b as unknown as { object: THREE.Object3D };
    const { receiveShadow: was } = object;
    object.receiveShadow = true;
    const made = super.setup(b);
    object.receiveShadow = was;
    return made;
  }

  // @ts-expect-error: it's given the shader being made, which three.js's types leave out
  setupDirect(b: THREE.NodeBuilder) {
    const { light, colorNode, baseColorNode } = this as unknown as { light: Sun; colorNode: Val; baseColorNode: Val };
    const how = super.setupDirect() as unknown as { lightColor: Val };
    const { material } = b as unknown as { material: THREE.Material };
    const by = light.dimmers.filter((d) => d.by.live?.on !== false && !(d.aside && material.userData.aside)).map((d) => d.by.letsBy(positionWorld));
    const dim: Val = by.length ? by.reduce((a, x) => a.mul(x)).toVar() : null;
    if (dim) how.lightColor = colorNode.mul(dim);
    if (material.userData.water || material.userData.glints) {
      const shadow = baseColorNode ? colorNode.g.div(max(baseColorNode.g, 0.0001)) : float(1);
      sunReaches.assign(dim ? shadow.mul(dim) : shadow);
    }
    return how as never;
  }
}
(Sun as unknown as { registerNode(n: unknown): void }).registerNode(SunNode);

/** the parts of three.js's class it keeps to itself */
interface Inside {
  _cascadeData: THREE.Vector4[];
  _viewportCount: number;
  _frameExtents: THREE.Vector2;
  _updateMatrix(camera: THREE.Camera, matrix: THREE.Matrix4, frustum: THREE.Frustum, viewport: THREE.Vector4): void;
}

/** The pictures of the sun's shadows, from the nearest: the first is only there on ultra. */
export const SHADES = ['sharp', 'mid', 'wide'] as const;
export type Shade = (typeof SHADES)[number];

export class SunShadow extends SunLightShadow {
  private get names() {
    return SHADES.slice(-this.getViewportCount());
  }

  /** Which of its pictures is drawn with this camera, if any? */
  shadeOf(c: THREE.Camera): Shade | undefined {
    return this.names.find((_, i) => this.getCamera(i) === c);
  }

  /** For each of its pictures, how far from the camera it reaches, and how wide one of its pixels is (m), once they've been drawn. */
  measure(): Partial<Record<Shade, { reach: number; pixel: number }>> {
    return Object.fromEntries(this.names.map((name, i) => {
      const { right, left } = this.getCamera(i) as THREE.OrthographicCamera;
      return [name, { reach: this.inside._cascadeData[i].y || Infinity, pixel: (right - left) / this.mapSize.x }];
    }));
  }

  /** how far from the camera the sharpest picture reaches (m) */
  sharpM = 18;
  private on = false;
  private inside = this as unknown as Inside;
  /** what three.js keeps for each of its own two, for the third */
  private near = { camera: new THREE.OrthographicCamera(), matrix: new THREE.Matrix4(), frustum: new THREE.Frustum(), view: new THREE.Vector4(), depths: new THREE.Vector4() };
  private far = this.inside._cascadeData;

  constructor() {
    super();
    this.inside._frameExtents.set(1, 1);
  }

  /** Each has a layer of its own, where three.js would have them side by side. */
  _updateMatrix(camera: THREE.Camera, matrix: THREE.Matrix4, frustum: THREE.Frustum, viewport: THREE.Vector4) {
    viewport.x %= 1;
    (SunLightShadow.prototype as unknown as Inside)._updateMatrix.call(this, camera, matrix, frustum, viewport);
  }

  /** The third picture is there while this is on; tell the sun (`reshade`) and the things that only cast into it (tellSharp). */
  get sharp() {
    return this.on;
  }
  set sharp(on: boolean) {
    this.on = on;
    this.inside._viewportCount = on ? 3 : 2;
    this.inside._cascadeData = on ? [this.near.depths, ...this.far] : this.far;
  }

  // the third comes first, as the nearest
  override getCamera(i = 0) {
    return !this.on ? super.getCamera(i) : i ? super.getCamera(i - 1) : this.near.camera;
  }
  override getMatrix(i = 0) {
    return !this.on ? super.getMatrix(i) : i ? super.getMatrix(i - 1) : this.near.matrix;
  }
  override getFrustum(i = 0) {
    return !this.on ? super.getFrustum(i) : i ? super.getFrustum(i - 1) : this.near.frustum;
  }
  override getViewport(i: number) {
    return !this.on ? super.getViewport(i) : i ? super.getViewport(i - 1) : this.near.view;
  }

  override updateMatrices(light: THREE.Light, view?: THREE.Camera) {
    if (!this.on || !view) return super.updateMatrices(light, view);
    const { inside, near, far, sharpM } = this;
    const all = inside._cascadeData;
    inside._cascadeData = far;
    super.updateMatrices(light, view);
    inside._cascadeData = all;
    near.depths.set(-1e10, sharpM, sharpM * (1 - FADE), 0);
    // the next one takes over from where it begins to fade
    far[0].x = near.depths.z;

    // in from its edges by as far as it's blurred
    const edge = (BLUR + 1) / this.mapSize.x;
    near.view.set(edge, edge, 1 - 2 * edge, 1 - 2 * edge);
    // the smallest ball round all that's in view that near: it's the same size whichever way the camera turns
    const { elements: e } = (view as THREE.PerspectiveCamera).projectionMatrix;
    const wide = Math.hypot((1 + Math.abs(e[8])) / e[0], (1 + Math.abs(e[9])) / e[5]);
    const deep = Math.min(sharpM, (sharpM / 2) * (1 + wide * wide));
    const pixels = this.mapSize.x * near.view.z;
    const radius = Math.hypot(sharpM - deep, sharpM * wide) / (1 - 1 / pixels);
    // lit like the next one, from as far off, and moving only by whole pixels, or the edges would crawl as you ride
    const next = super.getCamera(0);
    const { camera } = near;
    const turn = next.quaternion;
    const back = turn.clone().invert();
    const mid = new THREE.Vector3(0, 0, -deep).applyMatrix4(view.matrixWorld).applyQuaternion(back);
    const px = (2 * radius) / pixels;
    mid.set(Math.round(mid.x / px) * px, Math.round(mid.y / px) * px, next.position.clone().applyQuaternion(back).z);
    camera.position.copy(mid.applyQuaternion(turn));
    camera.quaternion.copy(turn);
    [camera.left, camera.right, camera.top, camera.bottom] = [-radius, radius, radius, -radius];
    [camera.near, camera.far] = [next.near, next.far];
    camera.coordinateSystem = next.coordinateSystem;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    inside._updateMatrix(camera, near.matrix, near.frustum, near.view);
  }
}

/**
 * When to draw the pictures again: every other frame. Shadows lie still on the ground, and what moves is no more than a
 * frame behind. It's less for a device to do, and so it stays cooler: an iPad slows down to half its speed as it warms up.
 */
export class ShadowTurns {
  private last: { eye: THREE.Vector3; facing: THREE.Quaternion } | null = null;
  private drew = false;

  /**
   * Is it time? They take turns with the water's picture of the land: `mirror` says whether this frame has a new one of
   * that, or null without any.
   */
  next(camera: THREE.Camera, mirror: boolean | null) {
    const now = { eye: camera.position, facing: camera.quaternion };
    this.drew = !this.last || !this.drew || mirror === false || !hardlyMoved(this.last, now);
    if (this.drew) this.last = { eye: now.eye.clone(), facing: now.facing.clone() };
    return this.drew;
  }

  /** Something's changed: draw them with the next frame. */
  reset() {
    this.last = null;
  }
}

/** Mark something too small to cast a shadow, but for the sharpest: a hat, a flag. */
export function fineShadow(o: THREE.Object3D) {
  o.userData.fineShadow = true;
}

/** Tell everything in `o` whether there are the sharpest shadows. */
export function tellSharp(o: THREE.Object3D, on: boolean) {
  o.traverse((x) => {
    if (x.userData.fineShadow) x.castShadow = on;
  });
}
