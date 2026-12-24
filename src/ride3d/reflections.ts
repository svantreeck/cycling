/**
 * What the water reflects: the sky, and the sun glinting off its ripples. On ultra graphics also the land, the trees and
 * the clouds, drawn a second time as the water sees them, upside down.
 */
import * as THREE from 'three';
import type { SceneLook } from './looks';
import type { Shader } from './shaders';
import { SKY_AT, skyUniforms, type Sky } from './sky';

/** the reflection is drawn at half the size of the view, up to this tall (px) */
const MIRROR_PX = 540;
/** water further from the camera than this shows the sky alone (m) */
const MIRROR_FAR_M = 1500;

/** functions for the water's shader (water.ts), and the uniforms they need */
export const REFLECT = /* glsl */ `
${SKY_AT}
uniform sampler2D uMirror;
uniform mat4 uMirrorAt;
uniform float uMirrorY, uMirrored;
uniform vec3 uBanks;
/** what's reflected at a point of the water, seen along \`look\`, where its surface tilts by \`tilt\` */
vec3 reflected( vec3 at, vec3 look, vec2 tilt ) {
  vec3 dir = reflect( look, normalize( vec3( tilt.x, 1.0, tilt.y ) ) );
  dir.y = abs( dir.y );
  // the hills stand in the way of the lowest part of the sky, and ripples show you more of it higher up
  vec3 seen = mix( uBanks, skyAt( normalize( dir + vec3( 0.0, 0.26, 0.0 ) ) ), smoothstep( 0.0, 5.0, degrees( asin( min( dir.y, 1.0 ) ) ) ) );
  // the mirror is level, and only right for water about as high as it is
  float here = uMirrored * ( 1.0 - smoothstep( 1.5, 5.0, abs( at.y - uMirrorY ) ) );
  if ( here > 0.0 ) {
    vec4 p = uMirrorAt * vec4( at, 1.0 );
    vec2 uv = clamp( p.xy / p.w + tilt * vec2( 0.3, 0.75 ), 0.002, 0.998 );
    seen = mix( seen, min( texture2D( uMirror, uv ).rgb, vec3( 1.2 ) ), here );
  }
  return seen;
}`;

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export class Reflections {
  /** off on low graphics */
  readonly live = { on: true };
  private uniforms;
  private mirror?: THREE.WebGLRenderTarget;
  private camera = new THREE.PerspectiveCamera();
  private waters: { mesh: THREE.Object3D; box: THREE.Box3 }[] = [];
  private size = new THREE.Vector2();
  /** the first frame has no shadows yet for it to show */
  private frames = 0;

  /** `mirrored`: with the land in it, not only the sky */
  constructor(look: SceneLook, mirrored: boolean) {
    this.uniforms = {
      ...skyUniforms(look),
      uMirror: { value: null as THREE.Texture | null },
      uMirrorAt: { value: new THREE.Matrix4() },
      uMirrorY: { value: 0 },
      uMirrored: { value: 0 },
      uBanks: { value: new THREE.Color(look.far).lerp(new THREE.Color(look.fog), 0.35) },
    };
    if (mirrored) this.mirror = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  }

  /** Does water show the land, not only the sky? */
  get mirrored() {
    return !!this.mirror;
  }

  /** for the shader of a material that uses REFLECT */
  addTo(sh: Shader) {
    Object.assign(sh.uniforms, this.uniforms);
  }

  /** Find all the water in the scene, once it's built. */
  find(scene: THREE.Object3D) {
    scene.updateMatrixWorld();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((m.material as THREE.Material | undefined)?.userData?.water) this.waters.push({ mesh: m, box: new THREE.Box3().setFromObject(m) });
    });
  }

  /** Is there water in view, near enough to show the land in it? */
  private inView(camera: THREE.PerspectiveCamera) {
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return this.waters.some(({ box }) => box.distanceToPoint(camera.position) < MIRROR_FAR_M && view.intersectsBox(box));
  }

  /**
   * Draw what water at the height `level` reflects to this camera; before the scene. It leaves out all the water, and
   * whatever is in `hide`: things too small to matter.
   */
  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, { sky, time, level, hide }: { sky: Sky; time: number; level: number | null; hide: (THREE.Object3D | undefined)[] }) {
    const { mirror, uniforms, camera: under } = this;
    camera.updateMatrixWorld();
    uniforms.uMirrored.value = 0;
    if (!mirror || !this.frames++ || level === null || camera.position.y < level + 0.2 || !this.inView(camera)) return;
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.size);
    const tall = Math.max(1, Math.min(MIRROR_PX, Math.round(h / 2)));
    mirror.setSize(Math.max(1, Math.round((tall * w) / Math.max(1, h))), tall);

    mirrorCamera(camera, level, under);
    uniforms.uMirrorAt.value.copy(BIAS).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
    sky.draw(renderer, under, time, true);
    clipBelow(under, level - 0.05);

    const gone = [...hide, ...this.waters.map((o) => o.mesh)].filter((o): o is THREE.Object3D => !!o?.visible);
    for (const o of gone) o.visible = false;
    const { autoUpdate } = renderer.shadowMap;
    // the shadows as they were a frame ago will do
    renderer.shadowMap.autoUpdate = false;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(mirror);
    renderer.render(scene, under);
    renderer.setRenderTarget(was);
    renderer.shadowMap.autoUpdate = autoUpdate;
    for (const o of gone) o.visible = true;
    uniforms.uMirror.value = mirror.texture;
    uniforms.uMirrorY.value = level;
    uniforms.uMirrored.value = 1;
  }

  /** Reflect the sky alone from now on. */
  stopMirror() {
    this.mirror?.dispose();
    this.mirror = undefined;
    this.uniforms.uMirror.value = null;
    this.uniforms.uMirrored.value = 0;
  }

  dispose() {
    this.stopMirror();
  }
}

/** Put `out` where `camera` appears to be from under a mirror lying at the height `level`: as far below it, looking up. */
export function mirrorCamera(camera: THREE.PerspectiveCamera, level: number, out: THREE.PerspectiveCamera) {
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const turn = new THREE.Matrix4().extractRotation(camera.matrixWorld);
  const flip = (v: THREE.Vector3) => v.setY(-v.y);
  const ahead = flip(new THREE.Vector3(0, 0, -1).applyMatrix4(turn));
  out.up.copy(flip(new THREE.Vector3(0, 1, 0).applyMatrix4(turn)));
  out.position.set(eye.x, 2 * level - eye.y, eye.z);
  out.lookAt(ahead.add(out.position));
  out.near = camera.near;
  out.far = camera.far;
  out.updateMatrixWorld();
  out.projectionMatrix.copy(camera.projectionMatrix);
  out.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
}

/** Tilt a camera's near plane to lie level at the height y, so that it sees nothing below there (Lengyel's oblique clipping). */
function clipBelow(camera: THREE.PerspectiveCamera, y: number) {
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y).applyMatrix4(camera.matrixWorldInverse);
  const c = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const e = camera.projectionMatrix.elements;
  const q = new THREE.Vector4((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  c.multiplyScalar(2 / c.dot(q));
  [e[2], e[6], e[10], e[14]] = [c.x, c.y, c.z + 1, c.w];
}
