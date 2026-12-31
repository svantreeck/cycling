/**
 * The lighting effects of ultra graphics: soft shade where things meet, a glow around lights, the light those throw on
 * what's round them (lampLight.ts), and no harsh cut-off where colors get brighter than white. The scene is drawn into a
 * buffer that holds colors brighter than white, the rest is worked out from it at half its size or less, and then one last
 * step puts it all on the page: each picture of the full size takes time to write and to read back.
 */
import * as THREE from 'three/webgpu';
import { Edges } from './edges';
import { LampLight, type Lamps } from './lampLight';
import { drawPass, passMaterial, pictureUV } from './passes';
import { MIDDLE_M } from './riderShadow';
import { Shade } from './shade';
import { extend, MOST_LIGHT } from './shaders';
import type { Steps } from './steps';
import { clamp, float, Fn, max, mix, pow, select, smoothstep, speckle, sRGBTransferOETF, texture, textureSize, uniform, vec2, vec3, vec4, type Val } from './tsl';
import { lightness, Upscale } from './upscale';

/** what a look (looks.ts) sets for its effects */
export interface EffectsLook {
  /** overall brightness; 1 = as it's painted */
  exposure: number;
  /** strength of the glow round lights, 0…1 */
  glow: number;
  /** strength of the shade where things meet, 0…1 */
  shade: number;
}

/**
 * Colors up to KNEE come out exactly as painted; brighter ones ease toward white, instead of being cut off there and
 * changing hue. three.js's own curves all shift the darker colors too, which spoils the palettes in looks.ts.
 * A little noise, half a shade either way, keeps the glow from showing as bands over dark ground.
 */
const KNEE = 0.8;
const easedIn = (light: Val): Val => {
  const peak = max(light.r, max(light.g, light.b)).toVar();
  // even steps on the screen are smaller ones in light where it's dark
  const color = max(light.add(speckle().sub(0.5).mul(2.2 / 255).mul(pow(max(light, vec3(0.0005)), vec3(0.55)))), 0).toVar();
  const room = 1 - KNEE;
  const eased = float(room * room).div(max(peak.sub(KNEE), 0).add(room)).oneMinus().toVar();
  const bright = mix(color.mul(eased.div(max(peak, KNEE))), vec3(eased), float(1).div(peak.sub(eased).mul(0.15).add(1)).oneMinus());
  return select(peak.lessThanEqual(KNEE), color, bright);
};

/** Mark a material as one for grass and other small or thin things that always move: they only shade what they nearly touch (shade.ts). */
export function small<M extends THREE.Material>(mat: M) {
  mat.userData.small = true;
  return mat;
}

/**
 * Mark a material as one for things that hop, rock, wave or turn: people, flags, sails. The shade is an average over time
 * for every spot, which speckles and smears on what won't keep still, so they neither take any nor cast any.
 */
export function lively<M extends THREE.Material>(mat: M) {
  mat.userData.lively = true;
  return mat;
}

/** Mark a material as one for what lies on the land and lets it show through here and there, such as snow on a road. It's still scenery like any other (scenery.ts), but drawn once the land is. */
export function lies<M extends THREE.Material>(mat: M) {
  mat.userData.lies = true;
  return mat;
}

/** the alpha of something lively: so low that even a pixel that's only partly it, at its edge, is below 0 */
const LIVELY = -7;

const tagged = new WeakSet<THREE.Material>();

/**
 * Have everything marked as small or lively in `o` say so where it's drawn, by leaving the alpha of its pixels at 0 or
 * LIVELY. The shade reads that, and puts it back to 1. Only while `live.on`: without the effects, the page would show through.
 */
export function tagSmall(o: THREE.Object3D, live: { on: boolean }) {
  o.traverse((x) => {
    const mats = (x as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      const { small, lively } = m.userData;
      if (!(small || lively) || m.transparent || tagged.has(m)) continue;
      tagged.add(m);
      extend(m, lively ? 'lively' : 'small', { alpha: lively ? LIVELY : 0 }, live);
    }
  });
}

/**
 * How wide the glow spreads at each size of picture, every one half as big as the one before: the width of the bell curve
 * it goes by, how far out it looks (px), and how much of each there is in it.
 */
const SPREADS: [width: number, reach: number, share: number][] = [
  [0.91, 3, 1.84],
  [1.75, 6, 1.94],
  [2.3, 8, 1.87],
  [2.98, 10, 1.8],
  [3.7, 12, 1.8],
];
/** The biggest is halved so many times. The glow is too soft for it to show, and from half the size on it takes twice the time, and four times the memory. */
const HALVED = 2;

/**
 * A glow round what's brighter than white: a picture of only that, spread out wider and wider in ever smaller ones.
 * It's the look of three.js's bloom, whose way of spreading it is used here (BloomNode.js, MIT license).
 */
class Glow {
  private bright = glowPicture();
  private across = SPREADS.map(glowPicture);
  private down = SPREADS.map(glowPicture);
  /** for each size, one pixel of it across, and one down */
  private ways = SPREADS.map(() => [new THREE.Vector2(), new THREE.Vector2()]);
  private steps: [THREE.NodeMaterial, THREE.RenderTarget][] = [];
  readonly texture: Val = texture(this.across[0].texture);

  constructor(scene: THREE.Texture, strength: number) {
    const add = (fragmentNode: Val, to: THREE.RenderTarget) => this.steps.push([Object.assign(passMaterial(), { fragmentNode }), to]);
    // Only the light past white spreads, so what's just over it hardly glows. It goes by the brightest channel, not the
    // luminance: a red light glows as readily as a yellow one.
    const light = texture(scene);
    add(
      Fn(() => {
        const px = vec2(1).div(vec2(textureSize(light, 0))).toVar();
        const sum = vec3(0).toVar();
        // sixteen pixels of the scene, four at a look: the graphics card mixes those itself
        for (const x of [-1, 1]) for (const y of [-1, 1]) {
          // it goes far from here, so nothing but light may
          const c = clamp(light.sample(pictureUV.add(px.mul(vec2(x, y)))).level(0).rgb, 0, MOST_LIGHT).toVar();
          const peak = max(c.r, max(c.g, c.b)).toVar();
          sum.addAssign(c.mul(max(peak.sub(1), 0)).div(max(peak, 1)));
        }
        return vec4(sum.div(4), 1);
      })(),
      this.bright,
    );
    SPREADS.forEach((how, i) => {
      const [across, down] = this.ways[i];
      add(spread(i ? this.down[i - 1] : this.bright, how, across), this.across[i]);
      add(spread(this.across[i], how, down), this.down[i]);
    });
    const all = this.down.map((p, i) => texture(p.texture).sample(pictureUV).level(0).rgb.mul(SPREADS[i][2])).reduce((a, b) => a.add(b));
    add(vec4(all.mul(strength), 1), this.across[0]);
  }

  /** Work it out for the scene as just drawn. */
  draw(renderer: THREE.WebGPURenderer) {
    for (const [mat, to] of this.steps) drawPass(renderer, mat, to);
  }

  /** `w` by `h` is the size of the scene */
  setSize(w: number, h: number) {
    const half = (n: number, times: number) => Math.max(1, Math.round(n / 2 ** times));
    this.bright.setSize(half(w, HALVED), half(h, HALVED));
    for (const all of [this.across, this.down]) all.forEach((p, i) => p.setSize(half(w, i + HALVED), half(h, i + HALVED)));
    this.ways.forEach(([across, down], i) => {
      across.x = 1 / half(w, i + HALVED);
      down.y = 1 / half(h, i + HALVED);
    });
  }

  dispose() {
    for (const x of [this.bright, ...this.across, ...this.down, ...this.steps.map(([mat]) => mat)]) x.dispose();
  }
}

const glowPicture = () => new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

/** A picture spread out one way. The way, one pixel long of the one it's drawn into, is a number it's told, so that both have the same shader. */
function spread(from: THREE.RenderTarget, [width, px]: (typeof SPREADS)[number], way: THREE.Vector2) {
  const light = texture(from.texture);
  const share = (i: number) => (0.39894 * Math.exp((-0.5 * i * i) / width ** 2)) / width;
  return Fn(() => {
    const step = uniform(way).toVar();
    const at = (off: number) => light.sample(pictureUV.add(step.mul(off))).level(0).rgb;
    const sum = at(0).mul(share(0)).toVar();
    // two pixels at a look: between them, the graphics card mixes them itself
    for (let i = 1; i < px; i += 2) {
      const [a, b] = [share(i), i + 1 < px ? share(i + 1) : 0];
      const off = (i * a + (i + 1) * b) / (a + b);
      sum.addAssign(at(off).add(at(-off)).mul(a + b));
    }
    return vec4(sum, 1);
  })();
}

/**
 * The shade is worked out at half the size of the scene, but at no more than this many pixels for each CSS pixel, each way:
 * an iPad has two there, too small to tell, and a third of its size takes 40% less time than half.
 */
const SHADE_PX = 2 / 3;

/** Draws the scene to the page by way of a buffer that smooths its edges, so the page itself needn't; with the effects until they're stopped. */
export class Effects {
  private shade?: Shade;
  private glow?: Glow;
  private lampLight?: LampLight;
  private scene: THREE.RenderTarget;
  private last = passMaterial();
  private size = new THREE.Vector2();
  private upscale = new Upscale();
  /** the scene is drawn at this share of the page's width and height, and then made bigger */
  share = 1;
  /** smooth the edges in the finished picture: for where there's no memory to draw it with several samples for each pixel */
  smooth = false;
  private edges?: Edges;
  /** 1 for a step that draws on the page, which is opaque. 0 for one that draws finished colors for another: their alpha says how light they are */
  private opaque = uniform(1);

  constructor(
    private renderer: THREE.WebGPURenderer,
    look: EffectsLook,
    samples: number,
    lamps?: Lamps,
  ) {
    // nobody looks at the colors of the samples once they're mixed, so a graphics card that can needn't write them to memory
    this.scene = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples, storeMultisampledColorBuffer: false });
    // the last step makes light into colors for the page itself: three.js would take another picture of the full size for it
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scene.depthTexture = new THREE.DepthTexture(1, 1);
    this.shade = new Shade(this.scene);
    this.glow = new Glow(this.scene.texture, look.glow);
    const lampLight = (this.lampLight = lamps && new LampLight(lamps, this.shade.facings));
    const [scene, shade, glow] = [texture(this.scene.texture), this.shade.texture, this.glow.texture];
    this.last.fragmentNode = Fn(() => {
      const seen = scene.sample(pictureUV).level(0).toVar();
      const c = seen.rgb.toVar();
      // lamps and lit windows, brighter than white, take no shade, nor do lively things, right up to their edges
      const lit = smoothstep(0.98, 1.03, max(c.r, max(c.g, c.b)));
      const takes = lit.oneMinus().mul(clamp(seen.a.negate(), 0, 1).oneMinus()).mul(look.shade);
      c.mulAssign(mix(1, shade.sample(pictureUV).level(0).r, takes));
      lampLight?.fallOn(c, lit);
      return this.finished(easedIn(c.add(glow.sample(pictureUV).level(0).rgb).mul(look.exposure).toVar()));
    })();
  }

  private finished(light: Val): Val {
    const color = sRGBTransferOETF(light).toVar();
    return vec4(color, max(lightness(color), this.opaque));
  }

  /** are they still running? */
  get on() {
    return !!this.shade;
  }

  /** Draw a frame, `dt` seconds after the last one, in steps. Where's the rider? */
  *draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number, { x, y, z }: THREE.Vector3): Steps {
    const { renderer } = this;
    this.drawScene(scene, camera);
    yield;
    this.shade?.draw(renderer, camera, dt, new THREE.Vector3(x, y + MIDDLE_M, z));
    yield;
    this.glow?.draw(renderer);
    yield;
    this.lampLight?.draw(renderer, camera);
    const small = this.share < 1;
    const to = small ? this.upscale.small : null;
    if (this.smooth && this.on) {
      this.edges ??= new Edges(this.opaque);
      this.edges.setSize(this.scene.width, this.scene.height);
      this.finish(this.last, this.edges.rough);
      this.finish(this.edges.even, to);
    } else {
      this.edges?.dispose();
      this.edges = undefined;
      this.finish(this.last, to);
    }
    if (small) this.upscale.draw(renderer);
  }

  private finish(mat: THREE.NodeMaterial, to: THREE.RenderTarget | null) {
    this.opaque.value = to ? 0 : 1;
    drawPass(this.renderer, mat, to);
  }

  /** Draw it without any effects, nor on the page. */
  drawScene(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { renderer } = this;
    this.fit();
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
  }

  /** as big as the page */
  private fit() {
    const { x: W, y: H } = this.renderer.getDrawingBufferSize(this.size);
    const [w, h] = [W, H].map((n) => Math.max(1, Math.round(n * this.share)));
    if (this.scene.width === w && this.scene.height === h) return;
    for (const p of [this.scene, this.glow]) p?.setSize(w, h);
    const shade = Math.min(this.share / 2, SHADE_PX / this.renderer.getPixelRatio());
    for (const p of [this.shade, this.lampLight]) p?.setSize(W * shade, H * shade);
    if (this.share < 1) this.upscale.setSize(w, h);
  }

  /** No more shade or glow, nor colors brighter than white. */
  stop() {
    for (const x of [this.shade, this.glow, this.lampLight]) x?.dispose();
    this.shade = this.glow = this.lampLight = undefined;
    // it's made again without
    this.scene.dispose();
    this.scene.depthTexture?.dispose();
    this.scene.depthTexture = null;
    this.scene.storeMultisampledDepthBuffer = false;
    const scene = texture(this.scene.texture);
    this.last.dispose();
    this.last = passMaterial();
    this.last.fragmentNode = Fn(() => this.finished(clamp(scene.sample(pictureUV).level(0).rgb, 0, 1)))();
  }

  dispose() {
    this.stop();
    this.upscale.dispose();
    this.edges?.dispose();
    this.last.dispose();
  }
}
