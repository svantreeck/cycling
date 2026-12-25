/**
 * The sun's shadows. three.js draws them into two pictures, one from the camera out to 50 m or so and one beyond it, so
 * those at your wheels are no sharper than those far up the road, and look blocky. This can add a third, of only what's
 * nearest the camera.
 */
import * as THREE from 'three';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

// how many pictures there are is fixed in three.js's shader: let a material say otherwise
const COUNT = '#define SUN_LIGHT_CASCADES 2';

/** how far round each place to blur the nearest, in pixels */
const BLUR = 2;
/** each picture fades into the next over this much of its depth */
const FADE = 0.1;

THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment
  .replace(COUNT, `#ifndef SUN_LIGHT_CASCADES\n${COUNT}\n#endif`)
  // the nearest is seen so close up that its pixels show, so blur it over a few more of them: it's still the sharpest
  .replace(/sunLightShadow\.shadowRadius(?=,\s*sunShadowMatrix)/, `$& * ( SUN_LIGHT_CASCADES == 3 && i == 0 ? ${BLUR.toFixed(1)} : 1.0 )`);

/**
 * three.js works out where to look for the shadows from where each corner of a triangle is and which way it faces, and has the
 * graphics card carry that from the corners to every pixel: seven numbers for each of millions of corners. A lit pixel
 * can tell both by itself, so this leaves them out.
 */
const CARRIED = /varying vec4 vSunShadowWorldPosition;\s*varying vec3 vSunShadowWorldNormal;/;
const swap = (chunk: 'shadowmap_pars_vertex' | 'shadowmap_vertex' | 'shadowmap_pars_fragment' | 'lights_fragment_begin', from: RegExp, to: string) =>
  (THREE.ShaderChunk[chunk] = THREE.ShaderChunk[chunk].replace(from, to));
swap('shadowmap_pars_vertex', CARRIED, '');
swap('shadowmap_vertex', /vSunShadowWorldPosition = [^;]*;\s*vSunShadowWorldNormal = [^;]*;/, '');
swap('shadowmap_pars_fragment', CARRIED, 'vec4 vSunShadowWorldPosition;\nvec3 vSunShadowWorldNormal;');
swap(
  'lights_fragment_begin',
  /sunLightShadow = sunLightShadows\[ i \];/,
  /* glsl */ `$&
		vSunShadowWorldPosition = vec4( ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz, vViewPosition.z );
		vSunShadowWorldNormal = nonPerturbedNormal * mat3( viewMatrix );
		// the way its front faces, even seen from behind
		#if defined( FLAT_SHADED ) || defined( DOUBLE_SIDED )
			vSunShadowWorldNormal *= faceDirection;
		#endif`,
);

/** the parts of three.js's class it keeps to itself */
interface Inside {
  _cascadeData: THREE.Vector4[];
  _viewportCount: number;
  _frameExtents: THREE.Vector2;
  _updateMatrix(camera: THREE.Camera, matrix: THREE.Matrix4, frustum: THREE.Frustum, viewport: THREE.Vector4): void;
}

export class SunShadow extends SunLightShadow {
  /** how far from the camera the sharpest picture reaches (m) */
  sharpM = 18;
  private on = false;
  private inside = this as unknown as Inside;
  /** what three.js keeps for each of its own two, for the third */
  private near = { camera: new THREE.OrthographicCamera(), matrix: new THREE.Matrix4(), frustum: new THREE.Frustum(), view: new THREE.Vector4(), depths: new THREE.Vector4() };
  private far = this.inside._cascadeData;

  /** The third picture is there while this is on; every material the sun lights has to be told (tellSharp). */
  get sharp() {
    return this.on;
  }
  set sharp(on: boolean) {
    this.on = on;
    this.inside._viewportCount = on ? 3 : 2;
    this.inside._frameExtents.set(on ? 3 : 2, 1);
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

    // in the third place across, in from its edges by as far as it's blurred
    const edge = (BLUR + 1) / this.mapSize.x;
    near.view.set(2 + edge, edge, 1 - 2 * edge, 1 - 2 * edge);
    // the smallest ball round all that's in view that near: it's the same size whichever way the camera turns
    const corner = new THREE.Vector3(1, 1, -1).applyMatrix4((view as THREE.PerspectiveCamera).projectionMatrixInverse);
    const wide = Math.hypot(corner.x, corner.y) / -corner.z;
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

/** Mark something too small to cast a shadow, but for the sharpest: a hat, a flag. */
export function fineShadow(o: THREE.Object3D) {
  o.userData.fineShadow = true;
}

/** Tell everything in `o` whether there are the sharpest shadows. Materials drawn before need `needsUpdate`. */
export function tellSharp(o: THREE.Object3D, on: boolean) {
  o.traverse((x) => {
    if (x.userData.fineShadow) x.castShadow = on;
    for (const m of [(x as THREE.Mesh).material ?? []].flat() as (THREE.Material & { defines?: Record<string, unknown> })[]) {
      if ((m as THREE.ShaderMaterial).isShaderMaterial) continue;
      const { SUN_LIGHT_CASCADES: _, ...rest } = m.defines ?? {};
      m.defines = on ? { ...rest, SUN_LIGHT_CASCADES: 3 } : rest;
    }
  });
}
