/**
 * Makes a picture bigger without blurring its edges, so that the scene can be drawn smaller: every pixel of it costs a lot
 * more than this. It's AMD's FidelityFX Super Resolution 1: one step finds which way the edges run and stretches along them,
 * and another sharpens. Adapted from https://github.com/GPUOpen-Effects/FidelityFX-FSR, copyright 2021 Advanced Micro
 * Devices, Inc., under the MIT license.
 */
import * as THREE from 'three/webgpu';
import { drawPass, passMaterial } from './passes';
import { abs, clamp, dot, float, floor, Fn, fract, int, inverseSqrt, ivec2, max, min, screenCoordinate, screenUV, select, texture, textureSize, vec2, vec4, type Val } from './tsl';

/** never divide by nothing */
const TINY = 1 / 65536;

const least = (all: Val[]): Val => all.reduce((a, b) => min(a, b));
const most = (all: Val[]): Val => all.reduce((a, b) => max(a, b));

const stretched = (small: Val) =>
  Fn(() => {
    const size = ivec2(textureSize(small, 0)).toVar();
    const at = screenUV.mul(vec2(size)).sub(0.5).toVar();
    const p = ivec2(floor(at)).toVar();
    const f = fract(at).toVar();

    // the twelve nearest pixels: the four round this spot, and the two beyond each side of them
    const near = new Map<string, { c: Val; light: Val; x: number; y: number }>();
    for (const [x, y] of [[0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2]]) {
      const c = small.load(clamp(p.add(ivec2(x, y)), ivec2(0), size.sub(1))).rgb.toVar();
      near.set(`${x} ${y}`, { c, light: c.g.add(c.r.add(c.b).mul(0.5)).toVar(), x, y });
    }

    // which way the light changes there, and how sharply
    const [dir, len] = [vec2(0).toVar(), float(0).toVar()];
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const lit = (dx: number, dy: number) => near.get(`${x + dx} ${y + dy}`)!.light;
      const [here, left, right, up, down] = [lit(0, 0), lit(-1, 0), lit(1, 0), lit(0, -1), lit(0, 1)];
      const w = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).toVar();
      const d = vec2(right.sub(left), down.sub(up)).toVar();
      const steepest = max(vec2(abs(right.sub(here)), abs(down.sub(here))), vec2(abs(here.sub(left)), abs(here.sub(up))));
      const s = clamp(abs(d).div(max(steepest, TINY)), 0, 1).toVar();
      dir.addAssign(d.mul(w));
      len.addAssign(dot(s, s).mul(w));
    }
    const d = dot(dir, dir).toVar();
    dir.assign(select(d.lessThan(1 / 32768), vec2(1, 0), dir.mul(inverseSqrt(max(d, TINY)))));
    len.assign(len.mul(len).mul(0.25));

    // so that's how far to stretch along it
    const reach = vec2(float(1).div(max(abs(dir.x), abs(dir.y))).sub(1).mul(len).add(1), len.mul(0.5).oneMinus()).toVar();
    const lobe = float(0.5).sub(len.mul(0.29)).toVar();
    const clip = float(1).div(lobe).toVar();
    const sum = vec4(0).toVar();
    for (const { c, x, y } of near.values()) {
      const off = vec2(x, y).sub(f).toVar();
      const v = vec2(dot(off, dir), dot(off, vec2(dir.y.negate(), dir.x))).mul(reach).toVar();
      const d2 = min(dot(v, v), clip).toVar();
      const b = d2.mul(0.4).sub(1).toVar();
      const a = lobe.mul(d2).sub(1).toVar();
      const w = b.mul(b).mul(1.5625).sub(0.5625).mul(a).mul(a).toVar();
      sum.addAssign(vec4(c.mul(w), w));
    }
    // nothing brighter or darker than the four nearest: no halos
    const four = ['0 0', '1 0', '0 1', '1 1'].map((k) => near.get(k)!.c);
    return vec4(clamp(sum.rgb.div(sum.w), least(four), most(four)), 1);
  })();

/** 1 is as sharp as it goes */
const SHARP = 0.87;

const sharpened = (big: Val) =>
  Fn(() => {
    const last = ivec2(textureSize(big, 0)).sub(1).toVar();
    const tap = (x: number, y: number) => big.load(clamp(ivec2(screenCoordinate.xy).add(ivec2(int(x), int(y))), ivec2(0), last)).rgb.toVar();
    const here = tap(0, 0);
    const round = [tap(0, -1), tap(-1, 0), tap(1, 0), tap(0, 1)];
    const [low, high] = [least(round).toVar(), most(round).toVar()];
    // as much as won't push anything past black or white
    const all = max(min(low, here).negate().div(max(high.mul(4), TINY)), max(high, here).oneMinus().div(min(low.mul(4).sub(4), -TINY))).toVar();
    const lobe = max(-0.1875, min(max(all.r, max(all.g, all.b)), 0)).mul(SHARP).toVar();
    return vec4(round.reduce((a, b) => a.add(b)).mul(lobe).add(here).div(lobe.mul(4).add(1)), 1);
  })();

const picture = () => new THREE.RenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });

export class Upscale {
  /** the small picture, to be drawn into: finished colors, as they'd go on the page */
  readonly small = picture();
  private big = picture();
  private stretch = Object.assign(passMaterial(), { fragmentNode: stretched(texture(this.small.texture)) });
  private sharpen = Object.assign(passMaterial(), { fragmentNode: sharpened(texture(this.big.texture)) });

  /** Draw it on the page. */
  draw(renderer: THREE.WebGPURenderer) {
    drawPass(renderer, this.stretch, this.big);
    drawPass(renderer, this.sharpen, null);
  }

  /** from `w` by `h` pixels to `W` by `H` */
  setSize(w: number, h: number, W: number, H: number) {
    this.small.setSize(w, h);
    this.big.setSize(W, H);
  }

  dispose() {
    for (const x of [this.small, this.big, this.stretch, this.sharpen]) x.dispose();
  }
}
