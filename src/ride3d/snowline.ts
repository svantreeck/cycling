/**
 * How the ground changes with height on a mountain: grass, then heath and scree, then snow.
 *
 * It's worked out for every pixel, not every corner of the ground's mesh, so that the edges wander over the hillside
 * instead of following its squares. The heights match `bareness` and `snowiness` in looks.ts, which the trees, rocks
 * and roadside grass go by.
 */
import * as THREE from 'three/webgpu';
import { buryRock, rockAt, steepness } from './cliffs';
import { cover, driftAt, sharesAt, type Blend } from './groundCover';
import { extend } from './shaders';
import { SNOW } from './snowCap';
import { diffuseColor, dot, floor, Fn, fract, If, max, mix, paint, positionGeometry, positionView, positionWorld, smoothstep, varying, vec2, vec3, type Val } from './tsl';
import { buryUneven } from './uneven';

/** heath and scree, and crags */
export const BARE = '#8b8680';
const CRAG = '#77716c';
/** from this far off to that (m), the snow comes to lie this much lower, as a share of the way up */
const FROM_AFAR = { from: 1800, to: 4000, lower: 0.13 };

/** smooth noise, 0…1, and three sizes of it together, about -0.5…0.5; the smallest goes where it would only shimmer, if it says how far `away` it is */
const hash = Fn(([p]: Val[]) => {
  const q = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
});
const noise = Fn(([p]: Val[]) => {
  const i = floor(p).toVar();
  const f = p.sub(i).toVar();
  const u = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), u.x), u.y);
});
function ragged(p: Val, size: number, away?: Val): Val {
  const smallest = noise(p.div(size * 0.09).add(3.1));
  const there = away ? mix(0.5, smallest, smoothstep(size * 6, size * 16, away).oneMinus()) : smallest;
  return noise(p.div(size)).mul(0.5).add(noise(p.yx.div(size * 0.31).add(7.3)).mul(0.32)).add(there.mul(0.18)).sub(0.5);
}

/** Snow at a place, `grit` being the ground's picture there: its ripples are bright on the side the light comes from, and blue on the other. */
export function snowAt(p: Val, grit: Val): Val {
  const drift = driftAt(p).toVar();
  return paint(SNOW).mul(max(0, drift).mul(0.55).add(1).sub(vec3(1.5, 1.15, 0.6).mul(max(0, drift.negate())))).mul(grit.r.mul(0.03).add(0.985));
}

/**
 * Ground that turns bare, then snowy, between the lowest point of the road and the highest. Where it's steep the rock shows,
 * as snow doesn't lie on crags. Among several lands only the mountain's own does it.
 */
export function mountainside<M extends THREE.Material>(mat: M, minY: number, maxY: number, blend?: Blend): M {
  return extend(mat, 'mountainside', {
    colored() {
      const at = positionWorld;
      const steep = steepness().toVar();
      const up = at.y.sub(minY).div(maxY - minY).toVar();
      if (blend) up.subAssign(smoothstep(0.3, 0.75, sharesAt(blend, at).y).oneMinus());
      If(up.greaterThan(0.35), () => {
        const away = positionView.length().toVar();
        const wob = ragged(at.xz, 70, away).toVar();
        const wob2 = ragged(at.zx.add(311), 38, away).toVar();
        const lay = (color: Val, much: Val) => diffuseColor.rgb.assign(mix(diffuseColor.rgb, color, much));
        // heath creeps into the grass in patches, and thickens, with stones lying in it
        const grit = cover(at.xz.div(4.3)).toVar();
        lay(paint(BARE).mul(wob2.mul(0.3).add(0.94)).mul(grit.b.sub(0.5).mul(0.75).add(grit.g.sub(0.5).mul(0.45)).add(1)), smoothstep(0.49, 0.68, up.add(wob.mul(0.3))).mul(0.86));
        const crag = smoothstep(0.56, 0.68, steep.add(wob2.mul(0.7))).mul(smoothstep(0.56, 0.84, up)).toVar();
        lay(paint(CRAG).mul(wob.mul(0.4).add(0.95)).mul(rockAt(at, crag, cover)), crag);
        // crisper close by, where a soft edge would look out of focus
        const soft = mix(0.004, 0.02, smoothstep(20, 500, away)).toVar();
        // snow lies in the hollows first, with a clean edge, and only thinly on the crags
        // from the other lands it reaches further down, or little of it would be seen
        const further = smoothstep(FROM_AFAR.from, FROM_AFAR.to, away).mul(FROM_AFAR.lower);
        const lies = smoothstep(soft.oneMinus().sub(0.2), soft.add(0.8), up.add(further).add(wob.mul(0.24)).add(wob2.mul(0.08)).sub(max(0, steep.sub(0.3)).mul(0.3).mul(smoothstep(1.2, 1.8, up).oneMinus())));
        const snow = snowAt(at.xz, grit);
        const covered = lies.mul(crag.mul(0.8).mul(smoothstep(1.15, 1.75, up.add(wob.mul(1.6))).oneMinus()).oneMinus()).mul(0.97).toVar();
        lay(snow, covered);
        buryRock(covered);
        buryUneven(covered);
      });
    },
  });
}

/** A far mountain, modeled 1 high, whose top `snow` of it is white, with tongues of snow running down from there. */
export function snowcapped<M extends THREE.Material>(mat: M, snow: number, white: string): M {
  return extend(mat, `snowcapped ${snow} ${white}`, {
    colored() {
      const tall = varying(positionGeometry.y);
      const lies = smoothstep(-0.02, 0.02, tall.sub(1 - snow).add(ragged(positionWorld.xz, 130).mul(0.42)));
      diffuseColor.rgb.assign(mix(diffuseColor.rgb, paint(white), lies));
    },
  });
}
