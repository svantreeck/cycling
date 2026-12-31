/**
 * The clouds' shadows on the land. Each frame the clouds overhead are drawn from above into a small picture, and whatever
 * the sun lights looks up in it whether there's one in the way.
 */
import * as THREE from 'three/webgpu';
import type { CloudSource } from './clouds';
import { drawPass, passMaterial, pictureUV } from './passes';
import type { Dimmer } from './sunShadow';
import { abs, exp, floor, Fn, fract, max, mix, smoothstep, texture, shared, vec2, vec3, vec4, type Val } from './tsl';

/** the picture covers this much of the sky each way (m), with this many pixels */
const SPAN_M = 6000;
const SIZE_PX = 512;
/**
 * The clouds are a few kilometers apart, so their true shadows would seldom fall where you can see them. These are this
 * much smaller and closer together, and there are a few more of them. They drift by a little slower for it.
 */
const SMALLER = 3.6;
const MORE = 0.07;
/** where they gather, this much of that is enough for the shadows, or next to no sun would be left on the land */
const GATHERED = 0.32;
const FASTER = 2.4;
/** how much of the sun a thick cloud keeps off, 0…1 */
const DARK = 0.8;

export class CloudShadow implements Dimmer {
  /** off on low graphics */
  readonly live = { on: true };
  /**
   * How dark they make it, kept as a depth and in layers, though there's only one of any use: as the other shadows are. For
   * each kind of picture that something is drawn with, a device takes longer to make its shader, and this is in them all.
   */
  private picture: THREE.RenderTarget;
  private mat = Object.assign(passMaterial(), { depthWrite: true });
  private time = shared(0);
  /** in the clouds, a little over their undersides */
  private middle = shared(new THREE.Vector3());
  private lean: THREE.Vector2;
  readonly letsBy: Val;

  constructor({ cloudAt, coverAt, base, thick }: CloudSource, sunDir: THREE.Vector3) {
    this.middle.value.y = base + thick * 0.25;
    this.lean = new THREE.Vector2(sunDir.x, sunDir.z).divideScalar(sunDir.y);
    const no = undefined;
    const depthTexture = new THREE.DepthTexture(SIZE_PX, SIZE_PX, THREE.UnsignedShortType, no, no, no, no, no, no, no, 2);
    this.picture = new THREE.RenderTarget(SIZE_PX, SIZE_PX, { count: 0, depth: 2, depthTexture });
    this.mat.fragmentNode = vec4(0);
    this.mat.depthNode = Fn(() => {
      const over = this.middle.xz.add(pictureUV.sub(0.5).mul(SPAN_M)).toVar();
      const at = over.mul(SMALLER).toVar();
      const cover = coverAt(over, GATHERED).add(MORE).toVar();
      // straight down through them, not along the sun's rays: low in the sky, it would hardly find a gap
      const through = [0, 1, 2, 3].map((i) => cloudAt(vec3(at.x, base + (0.1 + 0.15 * i) * thick, at.y), cover, this.time, 1).x);
      return exp(through.reduce((a, b) => a.add(b)).mul(-1.6)).oneMinus();
    })();
    const lean = vec2(this.lean.x, this.lean.y);
    this.letsBy = Fn(([p]: Val[]) => {
      // straight toward the sun, up to the clouds
      const q = p.xz.add(lean.mul(this.middle.y.sub(p.y))).sub(this.middle.xz).div(SPAN_M).toVar();
      const inside = smoothstep(0.4, 0.5, max(abs(q.x), abs(q.y))).oneMinus();
      // of the four pixels round it, evenly from one to the next: graphics cards don't mix depths themselves
      const at = q.add(0.5).mul(SIZE_PX).sub(0.5).toVar();
      const four = texture(depthTexture, floor(at).add(1).div(SIZE_PX)).depth(0).gather().toVar();
      const part = fract(at).toVar();
      const dark = mix(mix(four.w, four.z, part.x), mix(four.x, four.y, part.x), part.y);
      return dark.mul(inside).mul(DARK).oneMinus();
    });
  }

  /** Draw the clouds over the land this camera sees, `time` seconds into the ride; before the scene. */
  draw(renderer: THREE.WebGPURenderer, camera: THREE.Camera, time: number) {
    if (!this.live.on) return;
    this.time.value = time * FASTER;
    const { x, y, z } = camera.position;
    const mid = this.middle.value as THREE.Vector3;
    // in whole pixels, or the edges would crawl as you ride
    const px = SPAN_M / SIZE_PX;
    mid.x = Math.round((x + this.lean.x * (mid.y - y)) / px) * px;
    mid.z = Math.round((z + this.lean.y * (mid.y - y)) / px) * px;
    drawPass(renderer, this.mat, this.picture);
  }

  dispose() {
    this.picture.dispose();
    this.picture.depthTexture?.dispose();
    this.mat.dispose();
  }
}
