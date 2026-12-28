/**
 * The rider's own shadow, and the pacer's. Each has a small picture to itself that always just fits them, so it's as
 * sharp in every camera view, and at every level of graphics: it needs nothing of the shadows of everything else
 * (sunShadow.ts).
 */
import * as THREE from 'three/webgpu';
import type { Dimmer } from './sunShadow';
import { abs, clamp, cos, dot, float, Fn, fwidth, If, max, min, sin, smoothstep, speckle, texture, shared, vec2, vec3, type Val } from './tsl';

/** a ball this big, this far above the road, holds the rider and bike whichever way they face (m) */
export const REACH_M = 1.45;
export const MIDDLE_M = 1;
/** 3 mm to a pixel */
const SIZE_PX = 1024;
/** side by side in one picture: the rider, and the pacer */
const RIDERS = 2;
/** the sun isn't a point, so the further a shadow falls the softer it gets: by this much a meter */
const SOFTER = 0.006;
/** past here it fades out (m): nothing says what's in between, such as the deck of a bridge */
const FADE_M = [12, 18];
/** what's drawn into the picture is on this layer as well */
const LAYER = 5;

/** how far out each place it looks is, as a share of how soft it is: spread evenly over a disc */
const TAPS = Array.from({ length: 12 }, (_, i) => Math.sqrt((i + 0.5) / 12));

export class RiderShadow implements Dimmer {
  readonly camera = new THREE.OrthographicCamera(-REACH_M, REACH_M, REACH_M, -REACH_M, 0, 2 * REACH_M);
  private picture = new THREE.RenderTarget(RIDERS * SIZE_PX, SIZE_PX, { count: 0 });
  readonly material = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private casters = new THREE.Scene();
  private riders: THREE.Object3D[] = [];
  private slots = Array.from({ length: RIDERS }, () => ({
    /** where the rider is */
    at: shared(new THREE.Vector3()),
    /** how much they're there, 0…1 */
    is: shared(0),
  }));
  readonly letsBy: Val;

  constructor(private sunDir: THREE.Vector3) {
    const depth = (this.picture.depthTexture = new THREE.DepthTexture(RIDERS * SIZE_PX, SIZE_PX, THREE.UnsignedShortType));
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    this.casters.overrideMaterial = this.material;
    this.camera.layers.set(LAYER);
    this.camera.position.copy(sunDir);
    this.camera.lookAt(0, 0, 0);
    // the ways across the sun's rays, and away from it
    const [right, up, back] = [0, 1, 2].map((i) => {
      const v = new THREE.Vector3().setFromMatrixColumn(new THREE.Matrix4().makeRotationFromQuaternion(this.camera.quaternion), i);
      return vec3(v.x, v.y, v.z);
    });
    this.letsBy = Fn(([p]: Val[]) => {
      // how far apart pixels are there
      const across = fwidth(vec2(dot(p, right), dot(p, up))).toVar();
      const sun = float(1).toVar();
      this.slots.forEach(({ at, is }, slot) => {
        const from = p.sub(at).toVar();
        const q = vec2(dot(from, right), dot(from, up)).toVar();
        const away = dot(from, back).negate().toVar();
        const there = smoothstep(FADE_M[0], FADE_M[1], away).oneMinus().mul(is).toVar();
        If(max(abs(q.x), abs(q.y)).lessThanEqual(REACH_M).and(away.greaterThanEqual(-REACH_M)).and(there.greaterThan(0)), () => {
          const on = vec3(q, min(away, REACH_M)).div(2 * REACH_M).add(0.5).toVar();
          // no sharper than the picture, or than the screen
          const soft = max((1.5 * 2 * REACH_M) / SIZE_PX, max(away.mul(SOFTER), min(across.x, across.y).mul(0.5))).div(2 * REACH_M).toVar();
          const turn = speckle().mul(6.2832).toVar();
          const taps = TAPS.map((r, i) => {
            const x = clamp(on.x.add(soft.mul(r).mul(cos(turn.add(2.39996 * i)))), 0.001, 0.999);
            // pictures have their tops first
            const y = on.y.add(soft.mul(r).mul(sin(turn.add(2.39996 * i)))).oneMinus();
            return texture(depth, vec2(x.add(slot).div(RIDERS), y)).compare(on.z);
          });
          sun.mulAssign(there.mul(taps.reduce((a, b) => a.add(b)).div(TAPS.length).oneMinus()).oneMinus());
        });
      });
      return sun;
    });
  }

  /** Whose shadows they are. Their glow and sparkles cast none. */
  cast(...riders: THREE.Object3D[]) {
    for (const rider of riders)
      rider.traverse((o) => {
        if (!((o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined)?.isMeshLambertMaterial) return;
        o.layers.enable(LAYER);
        // the shadows of signs, trees and houses fall on them too: they aren't in the pictures of those themselves
        o.receiveShadow = true;
      });
    this.riders = riders;
  }

  /** Fit them round the riders, before the scene is drawn. `there` is how much each of them is there, 0…1. */
  draw(renderer: THREE.WebGPURenderer, there: number[] = [1]) {
    const { picture } = this;
    const was = renderer.getRenderTarget();
    this.riders.forEach((rider, i) => {
      const is = there[i] ?? 0;
      const slot = this.slots[i];
      slot.is.value = is;
      if (!is) return;
      const mid = slot.at.value as THREE.Vector3;
      mid.set(0, MIDDLE_M, 0).applyQuaternion(rider.quaternion).add(rider.position);
      this.camera.position.copy(mid).addScaledVector(this.sunDir, REACH_M);
      // it stays where it is in its own scene
      this.casters.children = [rider];
      picture.viewport.set(i * SIZE_PX, 0, SIZE_PX, SIZE_PX);
      picture.scissor.copy(picture.viewport);
      picture.scissorTest = true;
      renderer.setRenderTarget(picture);
      // clearing goes by the whole picture, so only the first may
      renderer.autoClear = i === 0;
      renderer.render(this.casters, this.camera);
    });
    renderer.autoClear = true;
    renderer.setRenderTarget(was);
  }

  dispose() {
    this.picture.dispose();
    this.picture.depthTexture?.dispose();
    this.material.dispose();
  }
}
