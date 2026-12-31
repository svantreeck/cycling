/**
 * What the water reflects: the sky, and the sun glinting off its ripples. On ultra graphics also the land, the trees and
 * the clouds, drawn a second time as the water sees them, upside down.
 */
import * as THREE from 'three/webgpu';
import type { SceneLook } from './looks';
import { skyPaints, skyShader, type Sky, type SkyPaints } from './sky';
import { abs, asin, clamp, degrees, Fn, min, mix, normalize, reflect, smoothstep, texture, shared, vec2, vec3, vec4, type Val } from './tsl';
import type { Sun } from './sunShadow';
import { surfaceOf, waterView, type Surface } from './waterView';

/** the reflection is drawn at half the size of the view, up to this tall (px) */
const MIRROR_PX = 540;
/** water further from the camera than this shows the sky alone (m) */
const MIRROR_FAR_M = 1500;
/** water this far above or below the mirror doesn't use it (m) */
const LEVEL_M = 5;
/** when it's the turn of other water, at another height (m), what that shows comes up over so many seconds, not in one go */
const OTHER_M = 0.5;
const COMES_UP_SEC = 0.6;
/** the most a ripple tilts the water, and how far that moves what you see in it, across the picture and up it */
export const TILT = 0.028;
const MOVED = [0.3, 0.75];
/** those too small to see draw what's mirrored out up and down, by this much of the picture either way */
const DRAWN_OUT = 0.008;
/**
 * Every other frame the water shows the picture of the frame before, as it's half as much again to draw. It's drawn this
 * much further out than needed, across the view and up it (-1…1), and isn't used again after a move or a turn of more
 * than this (m, radians).
 */
const SPARE = 0.05;
const MOVES_M = 2;
const TURNS = 0.03;

/** from a place on the screen, -1…1 each way, to one in a picture, 0…1 with its top first */
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1);

export class Reflections {
  /** off on low graphics */
  readonly live = { on: true };
  private uniforms = { mirrorAt: shared(new THREE.Matrix4()), mirrorY: shared(0), mirrored: shared(0) };
  private mirror?: THREE.RenderTarget;
  private camera = new THREE.PerspectiveCamera();
  private waters: { mesh?: THREE.Mesh; box: THREE.Box3; surface: Surface }[] = [];
  private size = new THREE.Vector2();
  /** the first frame has no shadows yet for it to show */
  private frames = 0;
  /** since when it has been the turn of the water it's for now */
  private since = -Infinity;
  /** what its picture is of, until that has been used again */
  private last: Shot | null = null;
  /** for shaders: what's reflected at a point of the water, seen along `look`, where its surface tilts by `tilt` */
  readonly reflected: Val;
  readonly sunDir: Val;
  readonly sun: Val;

  /** `mirrored`: with the land in it, not only the sky */
  constructor(look: SceneLook, mirrored: boolean, paints: SkyPaints = skyPaints(look)) {
    const { skyAt, sunDir, sun } = skyShader(look, paints);
    [this.sunDir, this.sun] = [sunDir, sun];
    const { banks } = paints;
    const { mirrorAt, mirrorY, mirrored: on } = this.uniforms;
    if (mirrored) this.mirror = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType });
    const picture = this.mirror && texture(this.mirror.texture);
    this.reflected = Fn(([at, look, tilt]: Val[]) => {
      const dir = reflect(look, normalize(vec3(tilt.x, 1, tilt.y))).toVar();
      dir.y.assign(abs(dir.y));
      // the hills stand in the way of the lowest part of the sky, and ripples show you more of it higher up
      const sky = mix(banks, skyAt(normalize(dir.add(vec3(0, 0.26, 0)))), smoothstep(0, 5, degrees(asin(min(dir.y, 1)))));
      if (!picture) return sky;
      // the mirror is level, and only right for water about as high as it is
      const here = on.mul(smoothstep(1.5, LEVEL_M, abs(at.y.sub(mirrorY))).oneMinus());
      const p = mirrorAt.mul(vec4(at, 1)).toVar();
      const uv = p.xy.div(p.w).add(tilt.mul(vec2(MOVED[0], -MOVED[1]))).toVar();
      const read = (by: number): Val => min(picture.sample(clamp(uv.add(vec2(0, by * DRAWN_OUT)), 0.002, 0.998)).level(0).rgb, vec3(1.2));
      const land = read(-1).add(read(-1 / 3)).add(read(1 / 3)).add(read(1)).div(4);
      return mix(sky, land, here);
    });
  }

  /** Does water show the land, not only the sky? */
  get mirrored() {
    return !!this.mirror;
  }

  /** how many pixels tall its picture is */
  tall(renderer: THREE.WebGPURenderer) {
    return Math.max(1, Math.min(MIRROR_PX, Math.round(renderer.getDrawingBufferSize(this.size).y / 2)));
  }

  /** Have its picture be the size for the page. True if that changed. */
  fit(renderer: THREE.WebGPURenderer) {
    const { mirror } = this;
    if (!mirror) return false;
    const tall = this.tall(renderer);
    const wide = Math.max(1, Math.round((tall * this.size.x) / Math.max(1, this.size.y)));
    if (mirror.width === wide && mirror.height === tall) return false;
    mirror.setSize(wide, tall);
    this.last = null;
    return true;
  }

  /** Find all the water in the scene, once it's built. */
  find(scene: THREE.Object3D) {
    scene.updateMatrixWorld();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((m.material as THREE.Material | undefined)?.userData?.water) this.waters.push({ mesh: m, box: new THREE.Box3().setFromObject(m), surface: surfaceOf(m) });
    });
  }

  /** Once what keeps still has been taken out of the scene (scenery.ts), which sees to it that no water shows itself: only what's left has to be hidden for that. */
  settle() {
    for (const w of this.waters) if (!w.mesh?.parent) w.mesh = undefined;
  }

  /** The part of the view with water in it, if any is near enough to show the land. */
  private inView(camera: THREE.PerspectiveCamera, level: number) {
    const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const sees = new THREE.Frustum().setFromProjectionMatrix(view);
    const seen = this.waters.filter(({ box }) => sees.intersectsBox(box));
    if (!seen.some(({ box }) => box.distanceToPoint(camera.position) < MIRROR_FAR_M)) return null;
    return waterView(seen.map((w) => w.surface), view, level, LEVEL_M);
  }

  /**
   * Draw what water at the height `level` reflects to this camera; before the scene. It leaves out all the water, and
   * whatever is in `hide`: things too small to matter; and all that would show in no water. Did it take a new picture? Null
   * if no water shows one.
   */
  draw(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, { sky, sun, time, level, hide, shows, anyway }: { /** or it's as it was */ sky?: Sky; sun: Sun; time: number; level: number | null; hide: (THREE.Object3D | undefined)[]; /** where water shows, if that's known (hidden.ts) */ shows?: THREE.Box2 | null; /** even if no water is in view */ anyway?: boolean }): boolean | null {
    const { mirror, uniforms, camera: under } = this;
    camera.updateMatrixWorld();
    const { last } = this;
    this.last = null;
    uniforms.mirrored.value = 0;
    if (!mirror || !this.frames++ || level === null || camera.position.y < level + 0.2) return null;
    let part = shows === null ? null : this.inView(camera, level);
    if (part && shows) part.intersect(shows);
    if (anyway && (!part || part.isEmpty())) part = new THREE.Box2(new THREE.Vector2(-0.1, -0.1), new THREE.Vector2(0.1, 0.1));
    const view = new THREE.Box2(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1));
    part?.intersect(view);
    if (!part || part.isEmpty()) return null;
    const comesUp = () => (uniforms.mirrored.value = Math.min(1, (time - this.since) / COMES_UP_SEC));
    const shot = { part, level, eye: camera.position.clone(), facing: camera.quaternion.clone() };
    if (!anyway && last && stillDoes(last, shot)) {
      comesUp();
      return false;
    }
    part = part.clone().expandByScalar(SPARE).intersect(view);
    if (!anyway) this.last = { ...shot, part: part.clone() };
    mirrorCamera(camera, level, under);
    uniforms.mirrorAt.value.copy(BIAS).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
    sky?.draw(renderer, under, time, true);
    // the picture is the other way round
    [part.min.x, part.max.x] = [-part.max.x, -part.min.x];
    const drawn = pixelsOf(part, mirror.width, mirror.height);
    // counted from the top
    mirror.viewport.set(drawn.x, mirror.height - drawn.y - drawn.w, drawn.z, drawn.w);
    mirror.scissor.copy(mirror.viewport);
    mirror.scissorTest = true;
    narrow(under, drawn, mirror.width, mirror.height);
    clipBelow(under, level - 0.05);

    const gone = [...hide, ...this.waters.map((o) => o.mesh)].filter((o): o is THREE.Object3D => !!o?.visible);
    for (const o of gone) o.visible = false;
    const { shadow } = sun;
    // the shadows as they were a frame ago will do
    shadow.autoUpdate = false;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(mirror);
    try {
      renderer.render(scene, under);
    } finally {
      renderer.setRenderTarget(was);
      shadow.autoUpdate = true;
      for (const o of gone) o.visible = true;
    }
    if (Math.abs(uniforms.mirrorY.value - level) > OTHER_M) this.since = time;
    uniforms.mirrorY.value = level;
    comesUp();
    return true;
  }

  /** Reflect the sky alone from now on. */
  stopMirror() {
    this.mirror?.dispose();
    this.mirror = undefined;
    this.last = null;
    this.uniforms.mirrored.value = 0;
  }

  dispose() {
    this.stopMirror();
  }
}

/** the part of the view with water in it (-1…1), how high that is, and where it was seen from */
export interface Shot {
  part: THREE.Box2;
  level: number;
  eye: THREE.Vector3;
  facing: THREE.Quaternion;
}

/** Does a picture of the last frame do for this one too? */
export const stillDoes = (last: Shot, now: Shot) =>
  last.level === now.level && last.part.containsBox(now.part) && hardlyMoved(last, now);

/** Has the camera moved and turned so little that a picture of the last frame can do for this one? */
export const hardlyMoved = (last: Pick<Shot, 'eye' | 'facing'>, now: Pick<Shot, 'eye' | 'facing'>) => last.eye.distanceTo(now.eye) < MOVES_M && last.facing.angleTo(now.facing) < TURNS;

/** Put `out` where `camera` appears to be from under a mirror lying at the height `level`: as far below it, looking up. */
export function mirrorCamera(camera: THREE.PerspectiveCamera, level: number, out: THREE.PerspectiveCamera) {
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const turn = new THREE.Matrix4().extractRotation(camera.matrixWorld);
  const flip = (v: THREE.Vector3) => v.setY(-v.y);
  const ahead = flip(new THREE.Vector3(0, 0, -1).applyMatrix4(turn));
  out.up.copy(flip(new THREE.Vector3(0, 1, 0).applyMatrix4(turn)));
  out.position.set(eye.x, 2 * level - eye.y, eye.z);
  out.lookAt(ahead.add(out.position));
  // or three.js would work its projection out again
  out.coordinateSystem = camera.coordinateSystem;
  out.near = camera.near;
  out.far = camera.far;
  out.updateMatrixWorld();
  out.projectionMatrix.copy(camera.projectionMatrix);
  out.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
}

/** The pixels of a picture `w` by `h` that hold `part` of it, and what ripples may show from beside it. */
export function pixelsOf(part: THREE.Box2, w: number, h: number) {
  const [wide, tall] = [TILT * MOVED[0], TILT * MOVED[1] + DRAWN_OUT];
  const from = (at: number, moved: number, size: number) => Math.max(0, Math.floor((at / 2 + 0.5 - moved) * size) - 2);
  const to = (at: number, moved: number, size: number) => Math.min(size, Math.ceil((at / 2 + 0.5 + moved) * size) + 2);
  const [x, y] = [from(part.min.x, wide, w), from(part.min.y, tall, h)];
  return new THREE.Vector4(x, y, to(part.max.x, wide, w) - x, to(part.max.y, tall, h) - y);
}

/** Have a camera see only those pixels of its picture. */
export function narrow(camera: THREE.PerspectiveCamera, { x, y, z, w: tall }: THREE.Vector4, w: number, h: number) {
  const [sx, sy] = [w / z, h / tall];
  camera.projectionMatrix.premultiply(new THREE.Matrix4().set(sx, 0, 0, sx - (2 * x) / z - 1, 0, sy, 0, sy - (2 * y) / tall - 1, 0, 0, 1, 0, 0, 0, 0, 1));
}

/** Tilt a camera's near plane to lie level at the height y, so that it sees nothing below there (Lengyel's oblique clipping). */
function clipBelow(camera: THREE.PerspectiveCamera, y: number) {
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y).applyMatrix4(camera.matrixWorldInverse);
  const c = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const e = camera.projectionMatrix.elements;
  const q = new THREE.Vector4((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  c.multiplyScalar(1 / c.dot(q));
  [e[2], e[6], e[10], e[14]] = [c.x, c.y, c.z, c.w];
}
