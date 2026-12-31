/**
 * The road's surface: the grain of its stones, two lanes polished by wheels, cracks sealed with tar, a repair here and
 * there, and dust along its edges. Like the ground (groundCover.ts, whose picture it reads), it's worked out for every
 * pixel, from how far along and across the road that is.
 */
import * as THREE from 'three/webgpu';
import { cover } from './groundCover';
import { extend } from './shaders';
import { abs, attribute, cameraPosition, diffuseColor, distance, exp, float, floor, fract, fromCorners, fwidth, max, mix, positionWorld, sign, sin, smoothstep, step, turned, uniform, varying, vec2, vec3 } from './tsl';

/** wheels run this far to either side of the road's middle (m) */
const TRACKS_M = [0.95, 2.45];
/** there's room for a repair every so far along the road (m), and one in this many of those has it */
const REPAIR_EVERY_M = 34;
const REPAIRS = 0.34;
/** cracks and grain are gone by the second of these distances, before they'd shimmer (m) */
const SEEN_M = [28, 110];

/**
 * `halfM` is from its middle to its edge, and `dust` the color of what blows on to it. Its shape says in `lay` how far
 * across the road and along it each point is (m), and in `joined`, if it's one that other roads `join`, whether it runs on
 * into another there (1) or ends in the grass (0).
 */
export function asphalt<M extends THREE.Material>(mat: M, halfM: number, dust: string, join = false): M {
  // a number it's told, so that all roads have the same shader
  const color = uniform(new THREE.Color(dust));
  return extend(mat, `asphalt ${halfM} ${dust}${join ? ' joined' : ''}`, {
    colored() {
      const spot = positionWorld;
      const lay = varying(attribute('lay', 'vec2'));
      const near = smoothstep(SEEN_M[0], SEEN_M[1], distance(spot, cameraPosition)).oneMinus().toVar();
      const out = abs(lay.x).toVar();
      const fine = cover(spot.xz.div(1.9)).toVar();
      const broad = cover(turned(spot.xz, 0.8, 0.6, -0.6, 0.8).div(13)).toVar();
      // darker where wheels have polished it, paler where it's weathered
      const fromTrack = vec2(out).sub(vec2(...TRACKS_M)).div(0.42).toVar();
      const worn = exp(fromTrack.x.mul(fromTrack.x).negate()).add(exp(fromTrack.y.mul(fromTrack.y).negate()));
      const light = float(1.06).sub(worn.mul(0.11)).add(broad.a.sub(0.5).mul(0.34)).add(near.mul(0.5).mul(fine.g.sub(0.5))).toVar();
      // a newer, darker square of it, with tar round its edge
      const cell = floor(lay.y.div(REPAIR_EVERY_M));
      const dice = fract(sin(vec3(12.99, 78.23, 37.72).mul(cell).add(1.7)).mul(4375.85)).toVar();
      const size = vec2(dice.y.mul(0.7).add(0.7), dice.z.mul(3.6).add(1.4));
      const along = lay.y.sub(cell.mul(REPAIR_EVERY_M));
      const from = abs(vec2(lay.x.sub(dice.z.sub(0.5).mul(2.6)).sub(sign(dice.y.sub(0.5)).mul(0.9)), along.sub(8).sub(dice.y.mul(16)))).sub(size).toVar();
      const edge = max(from.x, from.y).toVar();
      const inside = step(dice.x, REPAIRS).mul(step(edge, 0)).toVar();
      const seam = inside.mul(step(-0.05, edge));
      light.assign(mix(light, broad.a.sub(0.5).mul(0.12).add(near.mul(0.34).mul(fine.g.sub(0.5))).add(0.82), inside));
      // cracks wander along where the clouds are of one height, where there are any
      const wander = cover(spot.zx.div(8.5)).a.sub(0.5).toVar();
      const width = fwidth(wander).mul(0.5).add(0.009).toVar();
      const crack = smoothstep(width.mul(0.6), width, abs(wander)).oneMinus().mul(smoothstep(0.56, 0.66, broad.a)).mul(inside.oneMinus());
      light.mulAssign(near.mul(max(crack.mul(0.3), seam.mul(0.42))).oneMinus());
      diffuseColor.rgb.mulAssign(light);
      // grit blown in from the edge
      const dusty = smoothstep(0.02, 0.55, float(halfM).sub(out).add(broad.a.sub(0.5).mul(0.7)).add(fine.a.sub(0.5).mul(0.25))).oneMinus().toVar();
      if (join) dusty.mulAssign(fromCorners(attribute('joined', 'float')).oneMinus());
      diffuseColor.rgb.assign(mix(diffuseColor.rgb, color.mul(fine.g.mul(0.7).add(0.55)), dusty.mul(0.6)));
    },
  });
}

/** Paint that's been driven over: thinner here and there, down to the stones. */
export function wornPaint<M extends THREE.Material>(mat: M): M {
  return extend(mat, 'worn paint', {
    colored() {
      const fine = cover(positionWorld.xz.div(1.9)).toVar();
      const broad = cover(positionWorld.xz.div(13)).a;
      diffuseColor.rgb.mulAssign(smoothstep(0.5, 0.8, fine.a.mul(0.5).add(broad.mul(0.35)).add(fine.g.mul(0.25))).mul(0.5).oneMinus());
    },
  });
}
