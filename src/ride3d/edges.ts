/**
 * Finds the jagged edges in a finished picture and blends along them: FXAA, as three.js has it (FXAANode.js, MIT license),
 * but told by the picture's alpha how light each pixel is (`lightness` in upscale.ts). So it can read four of them at a
 * time, and takes three reads instead of ten where there's no edge, which is nearly everywhere.
 */
import * as THREE from 'three/webgpu';
import { passMaterial, pictureUV } from './passes';
import { abs, clamp, float, Fn, If, int, max, min, select, smoothstep, texture, textureSize, vec2, vec4, type Val } from './tsl';

/** there's an edge where the light differs by more than this, and by this share of the lightest */
const LEAST = 0.0312;
const LEAST_SHARE = 0.063;
/** how far it looks along an edge for its end, step by step, and how much further that is if it isn't there yet (pixels) */
const STEPS = [1, 1.5, 2, 2, 2, 4];
const BEYOND = 8;

const evened = (rough: Val, opaque: Val) =>
  Fn(() => {
    const px = vec2(1).div(vec2(textureSize(rough, 0))).toVar();
    const four = (by: number) => rough.sample(pictureUV.add(px.mul(by))).gather(int(3)).toVar();
    // left, this one, above, and above left; below, below right, and right
    const { x: l, y: m, z: u, w: ul } = four(-0.5);
    const { x: d, y: dr, z: r } = four(0.5);
    const all = [m, u, r, d, l];
    const lightest = all.reduce((a, b) => max(a, b)).toVar();
    const contrast = lightest.sub(all.reduce((a, b) => min(a, b))).toVar();
    const at = pictureUV.toVar();
    If(contrast.greaterThanEqual(max(LEAST, lightest.mul(LEAST_SHARE))), () => {
      const light = (p: Val) => rough.sample(p).level(0).a;
      const ur = light(pictureUV.add(px.mul(vec2(1, -1)))).toVar();
      const dl = light(pictureUV.add(px.mul(vec2(-1, 1)))).toVar();
      // a spot unlike all that's round it is blended with that
      const round = u.add(r).add(d).add(l).mul(2).add(ul).add(ur).add(dl).add(dr).div(12);
      const lone = smoothstep(0, 1, clamp(abs(round.sub(m)).div(contrast), 0, 1)).toVar();

      const bend = (a: Val, b: Val, c: Val) => abs(a.add(c).sub(b.mul(2)));
      const level = bend(u, m, d).mul(2).add(bend(ur, r, dr)).add(bend(ul, l, dl)).greaterThanEqual(bend(l, m, r).mul(2).add(bend(dl, d, dr)).add(bend(ul, u, ur))).toVar();
      // which side of this pixel the edge is on
      const [one, other] = [select(level, d, r).toVar(), select(level, u, l).toVar()];
      const back = abs(one.sub(m)).lessThan(abs(other.sub(m))).toVar();
      const beyond = select(back, other, one).toVar();
      const across = select(level, vec2(0, px.y), vec2(px.x, 0)).mul(select(back, -1, 1)).toVar();
      const along = select(level, vec2(px.x, 0), vec2(0, px.y)).toVar();

      // how far it is to where the edge ends each way, and how the light differs there
      const edge = m.add(beyond).mul(0.5).toVar();
      const ends = abs(beyond.sub(m)).mul(0.25).toVar();
      const from = pictureUV.add(across.mul(0.5)).toVar();
      const look = (way: number) => {
        const far = float(0).toVar();
        const off = float(0).toVar();
        const next = (i: number) => {
          far.addAssign(STEPS[i] ?? BEYOND);
          if (i === STEPS.length) return;
          off.assign(light(from.add(along.mul(far.mul(way)))).sub(edge));
          If(abs(off).lessThan(ends), () => next(i + 1));
        };
        next(0);
        return { far, off };
      };
      const [ahead, behind] = [look(1), look(-1)];
      const off = select(ahead.far.lessThanEqual(behind.far), ahead.off, behind.off);
      // only on the side of the edge that goes on past there
      const same = off.greaterThanEqual(0).equal(m.greaterThanEqual(edge));
      const share = select(same, 0, float(0.5).sub(min(ahead.far, behind.far).div(ahead.far.add(behind.far))));
      at.addAssign(across.mul(max(lone.mul(lone), share)));
    });
    const c = rough.sample(at).level(0).toVar();
    return vec4(c.rgb, max(c.a, opaque));
  })();

export class Edges {
  /** to be drawn into: finished colors, with how light each is for its alpha */
  readonly rough = new THREE.RenderTarget(1, 1, { depthBuffer: false });
  readonly even: THREE.NodeMaterial;

  /** `opaque`: 1 if what it makes goes straight to the page, else 0 */
  constructor(opaque: Val) {
    this.even = Object.assign(passMaterial(), { fragmentNode: evened(texture(this.rough.texture), opaque) });
  }

  setSize(w: number, h: number) {
    if (this.rough.width !== w || this.rough.height !== h) this.rough.setSize(w, h);
  }

  dispose() {
    this.rough.dispose();
    this.even.dispose();
  }
}
