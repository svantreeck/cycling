/**
 * The sky: its colors from the horizon up, the sun with its glow, and the clouds (clouds.ts). It's one shape drawn around
 * the camera after everything solid, so only the pixels that show it cost anything.
 */
import * as THREE from 'three/webgpu';
import { Clouds } from './clouds';
import { CloudShadow } from './cloudShadow';
import type { SceneLook } from './looks';
import type { Quality } from './quality';
import { acos, asin, cameraProjectionMatrix, cameraViewMatrix, clamp, degrees, dot, exp, Fn, fwidth, If, mat3, max, min, mix, normalize, paint, positionGeometry, screenUV, smoothstep, sRGBTransferEOTF, texture, varying, vec2, vec3, vec4, type Val } from './tsl';

const RAD = Math.PI / 180;

/** The direction of a point in the sky, `az` degrees round from +z toward +x and `el` up from the horizon. */
export const skyDir = (az: number, el: number) => new THREE.Vector3(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), Math.cos(az * RAD) * Math.cos(el * RAD));

/** the sun from its middle to its edge (degrees): several times life size, as painters do */
export const SUN_R = 1.5;

/** the sky without its clouds or the sun itself, for any shader: the colors from the horizon up, and the glow round the sun */
export function skyShader(look: SceneLook) {
  /** as painted, for blending the way a paint program does */
  const painted = (hex: string) => {
    const { r, g, b } = new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
    return vec3(r, g, b);
  };
  const [top, mid, horizon] = [look.skyTop, look.skyMid, look.horizon].map(painted);
  const { x, y, z } = skyDir(look.sunAz, look.sunEl);
  const sunDir: Val = vec3(x, y, z);
  const sun = paint(look.sun);
  /** how far a direction is from the sun (degrees) */
  const offSun = (dir: Val): Val => degrees(acos(clamp(dot(dir, sunDir), -1, 1)));
  const skyAt: Val = Fn(([dir]: Val[]) => {
    const up = degrees(asin(clamp(dir.y, -1, 1))).toVar();
    const sky = sRGBTransferEOTF(mix(mix(horizon, mid, smoothstep(-2, 17, up)), top, smoothstep(10, 42, up)));
    const off = offSun(dir).toVar();
    const halo = exp(off.div(-5)).mul(0.55).add(exp(off.div(-20)).mul(0.4)).mul(look.sunGlow);
    return mix(sky, sun, min(halo, 0.9));
  });
  return { skyAt, offSun, sunDir, sun };
}

export class Sky {
  readonly mesh: THREE.Mesh;
  /** the clouds' shadows; none on low graphics */
  readonly shadow?: CloudShadow;
  private clouds: Clouds;
  /** the picture of them */
  private cloudsAt: Val = texture(new THREE.Texture());

  /** `lowestY` is the height of the lowest point of the road */
  constructor(look: SceneLook, lowestY: number, quality: Quality) {
    const sunDir = skyDir(look.sunAz, look.sunEl);
    this.clouds = new Clouds(look.cloudCover, sunDir, lowestY, quality);
    if (quality !== 'low') this.shadow = new CloudShadow(this.clouds.source, sunDir);
    const mat = new THREE.NodeMaterial();
    Object.assign(mat, { side: THREE.BackSide, depthWrite: false, fog: false });
    // as far away as can be, wherever the camera is
    mat.vertexNode = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(positionGeometry), 1)).xyww;
    const { skyAt, offSun, sun } = skyShader(look);
    mat.fragmentNode = Fn(() => {
      const dir = normalize(varying(positionGeometry)).toVar();
      const off = offSun(dir).toVar();
      const clear = skyAt(dir).toVar();
      const edge = max(fwidth(off), 0.02).toVar();
      const sky = mix(clear, sun.mul(1.6).add(0.9), smoothstep(edge.oneMinus().add(SUN_R - 1), edge.add(SUN_R), off).oneMinus()).toVar();
      const c = this.cloudsAt.sample(screenUV.sub(vec2(0.5).div(this.cloudsAt.size(0)))).toVar();
      If(dir.y.greaterThan(0.02).and(c.a.greaterThan(0.002)), () => {
        const color = mix(paint(look.cloudShade).mul(0.9), paint(look.cloud), clamp(c.r.div(c.a).sub(0.06).div(0.8), 0, 1)).toVar();
        // the sun shines through the thin edges near it
        color.addAssign(sun.mul(exp(off.div(-13))).mul(c.a.oneMinus().mul(0.5).add(0.22)));
        // never past white: only the sun glows; and paler the further off
        color.assign(mix(min(color, vec3(0.96)), clear, smoothstep(0.12, 0.95, c.g.div(c.a)).mul(0.75)));
        sky.assign(mix(sky, color, c.a.mul(smoothstep(0.02, 0.09, dir.y))));
      });
      return vec4(sky, 1);
    })();
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 2), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  setQuality(q: Quality) {
    this.clouds.setQuality(q);
  }

  /**
   * Get the clouds ready for this camera, `time` seconds into the ride: call it before drawing the scene. `mirrored`: for
   * the reflection in the water.
   */
  draw(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, time: number, mirrored = false) {
    this.cloudsAt.value = this.clouds.draw(renderer, camera, time, mirrored).texture;
  }

  /** the mesh goes with the world's scene */
  dispose() {
    this.clouds.dispose();
    this.shadow?.dispose();
  }
}
