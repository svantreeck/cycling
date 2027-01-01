/**
 * The sky: its colors from the horizon up, the sun with its glow, and the clouds (clouds.ts). It's one shape drawn around
 * the camera after everything solid, so only the pixels that show it cost anything.
 */
import * as THREE from 'three/webgpu';
import { Clouds, type Gathering } from './clouds';
import { CloudShadow } from './cloudShadow';
import type { SceneLook } from './looks';
import type { Quality } from './quality';
import { acos, asin, cameraProjectionMatrix, cameraViewMatrix, clamp, degrees, dot, exp, Fn, fwidth, If, mat3, max, min, mix, normalize, positionGeometry, shared, smoothstep, sRGBTransferEOTF, texture, varying, vec2, vec3, vec4, type Val } from './tsl';

const RAD = Math.PI / 180;

/** The direction of a point in the sky, `az` degrees round from +z toward +x and `el` up from the horizon. */
export const skyDir = (az: number, el: number) => new THREE.Vector3(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), Math.cos(az * RAD) * Math.cos(el * RAD));

/** the sun from its middle to its edge (degrees): several times life size, as painters do */
export const SUN_R = 1.5;

/** clouds in front of the sun are lit from behind so far round it (degrees), and by how much; they let this much of it through, 0…1; it looks that much smaller there, and its edge is blurred (degrees) */
const VEIL = { deg: 5, lit: 0.13, letsBy: 0.1, smaller: 0.4, blurs: 0.7 };

type SkyColor = 'skyTop' | 'skyMid' | 'horizon' | 'sun' | 'cloud' | 'cloudShade' | 'banks';
/** What the sky is painted with, in shaders. */
export type SkyPaints = Record<SkyColor | 'sunGlow', Val>;

/** as painted, for blending the way a paint program does */
const asPainted = (hex: string) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
/** the hills in the way of the lowest part of the sky, as the water shows them */
const banksOf = (look: SceneLook) => new THREE.Color(look.far).lerp(new THREE.Color(look.fog), 0.35);
const PAINTED: SkyColor[] = ['skyTop', 'skyMid', 'horizon'];
const colorOf = (look: SceneLook, key: SkyColor) => (PAINTED.includes(key) ? asPainted(look[key as 'skyTop']) : key === 'banks' ? banksOf(look) : new THREE.Color(look[key]));
const KEYS: SkyColor[] = ['skyTop', 'skyMid', 'horizon', 'sun', 'cloud', 'cloudShade', 'banks'];

/** The paints of a sky that's always the same. */
export function skyPaints(look: SceneLook): SkyPaints {
  const fixed = Object.fromEntries(KEYS.map((k) => {
    const { r, g, b } = colorOf(look, k);
    return [k, vec3(r, g, b)];
  }));
  return { ...fixed, sunGlow: look.sunGlow } as SkyPaints;
}

/** Those of one that changes on the way from land to land: `mix` says how much of each look's there is in it now. */
export class ChangingSky {
  readonly paints: SkyPaints;
  private values = KEYS.map(() => new THREE.Color());
  private glow = shared(0);
  private all: THREE.Color[][];

  constructor(private looks: SceneLook[]) {
    this.all = KEYS.map((k) => looks.map((l) => colorOf(l, k)));
    this.paints = { ...Object.fromEntries(KEYS.map((k, i) => [k, shared(this.values[i])])), sunGlow: this.glow } as SkyPaints;
  }
  mix(shares: number[]) {
    this.values.forEach((c, i) => {
      c.setRGB(0, 0, 0);
      shares.forEach((s, l) => c.add(new THREE.Color().copy(this.all[i][l]).multiplyScalar(s)));
    });
    this.glow.value = shares.reduce((sum, s, l) => sum + s * this.looks[l].sunGlow, 0);
  }
}

/** the sky without its clouds or the sun itself, for any shader: the colors from the horizon up, and the glow round the sun */
export function skyShader(look: SceneLook, { skyTop: top, skyMid: mid, horizon, sun, sunGlow }: SkyPaints = skyPaints(look)) {
  const { x, y, z } = skyDir(look.sunAz, look.sunEl);
  const sunDir: Val = vec3(x, y, z);
  /** how far a direction is from the sun (degrees) */
  const offSun = (dir: Val): Val => degrees(acos(clamp(dot(dir, sunDir), -1, 1)));
  const skyAt: Val = Fn(([dir]: Val[]) => {
    const up = degrees(asin(clamp(dir.y, -1, 1))).toVar();
    const sky = sRGBTransferEOTF(mix(mix(horizon, mid, smoothstep(-2, 17, up)), top, smoothstep(10, 42, up)));
    const off = offSun(dir).toVar();
    const halo = exp(off.div(-5)).mul(0.55).add(exp(off.div(-20)).mul(0.4)).mul(sunGlow);
    return mix(sky, sun, min(halo, 0.9));
  });
  return { skyAt, offSun, sunDir, sun };
}

export class Sky {
  readonly mesh: THREE.Mesh;
  /** the clouds' shadows; none on low graphics */
  readonly shadow?: CloudShadow;
  private clouds: Clouds;
  /** the picture of them, and from a direction to a place in it */
  private cloudsAt: Val = texture(new THREE.Texture());
  private cloudsFrom = shared(new THREE.Matrix4());

  /** `lowestY` is the height of the lowest point of the road; the clouds may `gather` somewhere */
  constructor(look: SceneLook, lowestY: number, quality: Quality, readonly paints: SkyPaints = skyPaints(look), gather?: Gathering) {
    const sunDir = skyDir(look.sunAz, look.sunEl);
    this.clouds = new Clouds(look.cloudCover, sunDir, lowestY, quality, gather);
    if (quality !== 'low') this.shadow = new CloudShadow(this.clouds.source, sunDir);
    const mat = new THREE.NodeMaterial();
    Object.assign(mat, { side: THREE.BackSide, depthWrite: false, fog: false });
    // as far away as can be, wherever the camera is
    mat.vertexNode = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(positionGeometry), 1)).xyww;
    const { skyAt, offSun, sun } = skyShader(look, paints);
    mat.fragmentNode = Fn(() => {
      const dir = normalize(varying(positionGeometry)).toVar();
      const off = offSun(dir).toVar();
      const clear = skyAt(dir).toVar();
      const p = this.cloudsFrom.mul(vec4(dir, 0)).toVar();
      const uv = p.xy.div(p.w).mul(vec2(0.5, -0.5)).add(0.5);
      const c = this.cloudsAt.sample(uv.sub(vec2(0.5).div(this.cloudsAt.size(0)))).toVar();
      // a cloud before the sun keeps some of it off
      const edge = max(fwidth(off), 0.02).add(c.a.mul(VEIL.blurs)).toVar();
      const round = c.a.mul(-VEIL.smaller).add(1).mul(SUN_R).toVar();
      const sky = mix(clear, sun.mul(1.6).add(0.9), smoothstep(round.sub(edge), round.add(edge), off).oneMinus()).toVar();
      If(dir.y.greaterThan(0.02).and(c.a.greaterThan(0.002)), () => {
        const color = mix(paints.cloudShade.mul(0.9), paints.cloud, clamp(c.r.div(c.a).sub(0.06).div(0.8), 0, 1)).toVar();
        // the sun shines through the thin edges near it, and lights up what passes right in front of it from behind
        const behind = exp(off.mul(off).div(-2 * VEIL.deg ** 2)).toVar();
        color.addAssign(sun.mul(exp(off.div(-13)).mul(c.a.oneMinus().mul(0.5).add(0.17)).add(behind.mul(VEIL.lit))));
        // never past white: only the sun glows; and paler the further off
        color.assign(mix(min(color, vec3(0.96)), clear, smoothstep(0.12, 0.95, c.g.div(c.a)).mul(0.75)));
        // no cloud hides the sun altogether, but little of it is left behind a thick one
        sky.assign(mix(sky, color, c.a.mul(smoothstep(0.02, 0.09, dir.y)).mul(behind.mul(VEIL.letsBy).oneMinus())));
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
    const { picture, from } = this.clouds.draw(renderer, camera, time, mirrored);
    this.cloudsAt.value = picture.texture;
    this.cloudsFrom.value.copy(from);
  }

  /** Something's changed: draw the clouds again with the next frame, not when they've moved. */
  reset() {
    this.clouds.reset();
  }

  /** the mesh goes with the world's scene */
  dispose() {
    this.clouds.dispose();
    this.shadow?.dispose();
  }
}
