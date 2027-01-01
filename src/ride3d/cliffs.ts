/**
 * Bare rock, where the ground is too steep for anything to grow: layers one above another, broken by cracks. It's worked
 * out for every pixel from its place in the world, and what stands out in it catches the light, so that you see the rock
 * and not the few large triangles it's drawn on.
 */
import type * as THREE from 'three/webgpu';
import { extend } from './shaders';
import { abs, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, floor, fract, fwidth, length, max, mix, normalize, positionView, property, smoothstep, vec2, vec3, vec4, type Val } from './tsl';

/** how much of this pixel is rock, which way the ground faces here, in the world, and how far the rock stands out from that (m) */
const [rocky, faces, high] = [property('float', 'rocky'), property('vec3', 'rockFaces'), property('float', 'rockHigh')];
/** the layer it's in, counting up, and how far that leans out for each layer up (m) */
const [layer, leans] = [property('float', 'rockLayer'), property('float', 'rockLeans')];

/** how much further the ground leans there than its shape does, in the world: what's too fine or too far off to have one (hillside.ts) */
const leaning = property('vec3', 'leaning');

/** a layer is about this thick, and stands out by up to this much, as do what lies between the cracks and its grain (m) */
const LAYER_M = 3;
const LEDGE_M = 0.6;
const CRACKS_M = 0.35;
const GRAIN_M = 0.2;
/** the share of a layer that is its top, where it falls back again */
const TOP = 0.2;
/** nothing leans further than this from the cliff it's on */
const LEAN = 1.1;

/** Before there's any rock on a pixel: which `way` the ground faces there. */
export function noRock(way: Val) {
  for (const none of [rocky, high, layer, leans]) none.assign(0);
  leaning.assign(vec3(0));
  faces.assign(way);
}
/** which way the ground faces there, in the world */
export const groundFaces = (): Val => faces;
/** Have the ground lean further, by so much along x and z. */
export const leanBy = (much: Val) => leaning.xz.addAssign(much);
/** How steep the ground is there: meters up per meter along. */
export const steepness = () => length(faces.xz).div(max(faces.y, 0.05));
/** Something lies on the rock and hides it, by `much`. */
export const buryRock = (much: Val) => rocky.mulAssign(much.oneMinus());

/** Make a pixel rock, by `much` (0…1), and get how light that is. `cover` reads the ground's picture (groundCover.ts). */
export function rockAt(p: Val, much: Val, cover: (at: Val) => Val): Val {
  // cracks are read along the cliff, but the layers are so long that any line will do
  const crack = (h: Val) => cover(vec2(h.mul(0.06), p.y.mul(0.02).add(h.mul(0.01)))).a;
  const cracks = mix(crack(p.x), crack(p.z), smoothstep(-0.25, 0.25, abs(faces.x).sub(abs(faces.z)))).toVar();
  const grain = cover(vec2(p.x.mul(0.6).add(p.z.mul(0.8)).mul(0.014), p.y.mul(0.05))).a.toVar();
  // each layer has shifted where it cracked, and leans out a little up to its top
  layer.assign(p.y.div(LAYER_M).add(grain.mul(2.5)).add(cracks.mul(1.2)));
  const up = fract(layer).toVar();
  // how much of the pixel is a layer's top: its edges would shimmer if it were all or nothing
  const pixel = fwidth(layer).toVar();
  const past = (edge: number) => clamp(up.sub(edge).div(max(pixel, 0.04)).add(0.5), 0, 1);
  const top = past(1 - TOP).sub(past(1)).add(past(0).oneMinus());
  const seen = smoothstep(0.2, 0.7, pixel).oneMinus().toVar();
  leans.assign(top.div(TOP).oneMinus().mul(LEDGE_M / (1 - TOP)).mul(seen));
  const open = smoothstep(0.16, 0.42, cracks).toVar();
  high.assign(open.mul(CRACKS_M).add(grain.mul(GRAIN_M)));
  rocky.assign(max(rocky, much));
  const tone = fract(floor(layer).mul(0.618)).sub(0.5).mul(0.2).mul(seen);
  return grain.sub(0.5).mul(0.5).add(1).add(tone).mul(mix(0.7, 1.03, open));
}

/** Have the light fall on a material as it would on the rock there is on it. Is it to be `even`, whatever the triangles it's drawn on? */
export function withRock<M extends THREE.Material>(mat: M, even = false): M {
  return extend(mat, `rock${even ? ' even' : ''}`, {
    faces(flat) {
      const [across, down] = [dFdx(positionView).toVar(), dFdy(positionView).toVar()];
      const out = cross(across, down).toVar();
      const rise = (by: (v: Val) => Val) => by(high).add(by(layer).mul(leans));
      const up = cross(down, out).mul(rise(dFdx)).add(cross(out, across).mul(rise(dFdy))).div(max(dot(out, out), 1e-20)).toVar();
      const smooth = normalize(cameraViewMatrix.mul(vec4(faces, 0)).xyz).toVar();
      // grass runs smoothly on over a gentle bend, but not over a sharp edge
      const around = even ? smooth : mix(flat, smooth, max(rocky, smoothstep(0.86, 0.97, dot(flat, smooth))));
      return normalize(around.sub(up.div(max(1, length(up).div(LEAN))).mul(rocky)).add(cameraViewMatrix.mul(vec4(leaning, 0)).xyz));
    },
  });
}
