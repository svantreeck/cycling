/**
 * Makes a picture bigger without blurring its edges, so that the scene can be drawn smaller: every pixel of it costs a lot
 * more than this. It finds which way an edge runs and stretches along it, as AMD's FidelityFX Super Resolution 1 does
 * (https://github.com/GPUOpen-Effects/FidelityFX-FSR, copyright 2021 Advanced Micro Devices, Inc., MIT license). To take a
 * third of the time, it does the rest as Qualcomm's Snapdragon Game Super Resolution 1, for phones
 * (https://github.com/SnapdragonStudios/snapdragon-gsr, copyright 2025 Qualcomm Innovation Center, Inc., BSD-3-Clause
 * license): it goes by how light the pixels are, not by each of their colors, lets the graphics card mix those that are
 * much alike, and sharpens in the same go.
 */
import * as THREE from 'three/webgpu';
import { drawPass, passMaterial, pictureUV } from './passes';
import { abs, clamp, dot, float, floor, Fn, fract, If, int, inverseSqrt, max, min, mix, select, texture, textureSize, vec2, vec3, vec4, type Val } from './tsl';

/** how light a finished color looks, 0…1 */
export const lightness = (color: Val): Val => dot(color, vec3(0.3, 0.59, 0.11));

/** never divide by nothing */
const TINY = 1 / 65536;
/** pixels that differ by less than this are mixed as they are */
const ALIKE = 8 / 255;
/** how much more an edge stands out from the four pixels round it than it would: it's as sharp as at full size then */
const SHARP = 1.5;
/** the finest texture stands out twice as much from what's this far round it (pixels), but by no more than `FINE`: that's as crisp as at full size too */
const ROUND = [[0.9, 0.35], [-0.35, 0.9], [-0.9, -0.35], [0.35, -0.9]];
const FINE = 6 / 255;

const bigger = (small: Val) =>
  Fn(() => {
    const size = vec2(textureSize(small, 0)).toVar();
    const mixed = small.sample(pictureUV).level(0).toVar();
    const at = pictureUV.mul(size).sub(0.5).toVar();
    const corner = floor(at).add(1).toVar();
    const f = fract(at).toVar();

    // how light the pixels round this spot are, by where they are: read four at a time, two by two
    const light = new Map<string, Val>();
    const by = (x: number, y: number): Val => light.get(`${x} ${y}`);
    const read = (x: number, y: number) => {
      const four = small.sample(corner.add(vec2(x, y)).div(size)).gather(int(3)).toVar();
      [[0, 1, four.x], [1, 1, four.y], [1, 0, four.z], [0, 0, four.w]].forEach(([dx, dy, v]) => light.set(`${x + dx} ${y + dy}`, v));
    };
    read(-1, 0);
    If(abs(by(0, 0).sub(by(0, 1))).add(abs(mixed.a.sub(by(0, 0)))).add(abs(mixed.a.sub(by(0, 1)))).greaterThan(ALIKE), () => {
      // twelve in all: the four nearest, and the two beyond each side of them
      for (const [x, y] of [[1, 0], [0, -1], [0, 1]]) read(x, y);

      // which way the light changes here, and how sharply
      const beside = (x: number, y: number) => mix(mix(by(x, y), by(x + 1, y), f.x), mix(by(x, y + 1), by(x + 1, y + 1), f.x), f.y).toVar();
      const [left, right, up, down] = [beside(-1, 0), beside(1, 0), beside(0, -1), beside(0, 1)];
      const here = mixed.a;
      const change = vec2(right.sub(left), down.sub(up)).toVar();
      const steepest = max(vec2(abs(right.sub(here)), abs(down.sub(here))), vec2(abs(here.sub(left)), abs(here.sub(up))));
      const sharp = clamp(abs(change).div(max(steepest, TINY)), 0, 1).toVar();
      const len = dot(sharp, sharp).toVar();
      len.assign(len.mul(len).mul(0.25));
      const d = dot(change, change).toVar();
      const dir = select(d.lessThan(1 / 131072), vec2(1, 0), change.mul(inverseSqrt(max(d, TINY / 4)))).toVar();

      // so that's how far to stretch along it
      const reach = vec2(float(1).div(max(abs(dir.x), abs(dir.y))).sub(1).mul(len).add(1), len.mul(0.5).oneMinus()).toVar();
      const lobe = float(0.5).sub(len.mul(0.29)).toVar();
      const clip = float(1).div(lobe).toVar();
      const sum = vec2(0).toVar();
      for (const [place, v] of light) {
        const [x, y] = place.split(' ').map(Number);
        const off = vec2(x, y).sub(f).toVar();
        const q = vec2(dot(off, dir), dot(off, vec2(dir.y.negate(), dir.x))).mul(reach).toVar();
        const d2 = min(dot(q, q), clip).toVar();
        const b = d2.mul(0.4).sub(1).toVar();
        const a = lobe.mul(d2).sub(1).toVar();
        const w = b.mul(b).mul(1.5625).sub(0.5625).mul(a).mul(a).toVar();
        sum.addAssign(vec2(v.mul(w), w));
      }
      // no lighter or darker than the four nearest: no halos
      const four = [by(0, 0), by(1, 0), by(0, 1), by(1, 1)];
      const middle = four.reduce((a, b) => a.add(b)).mul(0.25).toVar();
      const now = clamp(sum.x.div(sum.y).sub(middle).mul(SHARP).add(middle), four.reduce((a, b) => min(a, b)), four.reduce((a, b) => max(a, b)));
      mixed.rgb.addAssign(now.sub(here));
    }).Else(() => {
      const round = ROUND.map(([x, y]) => small.sample(pictureUV.add(vec2(x, y).div(size))).level(0).a).reduce((a, b) => a.add(b));
      mixed.rgb.addAssign(clamp(mixed.a.sub(round.mul(0.25)), -FINE, FINE));
    });
    return vec4(mixed.rgb, 1);
  })();

export class Upscale {
  /** the small picture, to be drawn into: finished colors, as they'd go on the page, with how light each is (`lightness`) for its alpha */
  readonly small = new THREE.RenderTarget(1, 1, { depthBuffer: false });
  private bigger = Object.assign(passMaterial(), { fragmentNode: bigger(texture(this.small.texture)) });

  /** Draw it on the page. */
  draw(renderer: THREE.WebGPURenderer) {
    drawPass(renderer, this.bigger, null);
  }

  /** it's `w` by `h` pixels */
  setSize(w: number, h: number) {
    this.small.setSize(w, h);
  }

  dispose() {
    this.small.dispose();
    this.bigger.dispose();
  }
}
