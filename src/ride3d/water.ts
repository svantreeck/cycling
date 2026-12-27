/** Water: the river, its lakes and Silvermere. */
import * as THREE from 'three/webgpu';
import { cover } from './groundCover';
import { TILT, type Reflections } from './reflections';
import { extend } from './shaders';
import { sunReaches } from './sunShadow';
import { DOWNWIND, gustAt } from './wind';
import { attribute, cameraPosition, clamp, cos, dFdx, dFdy, diffuseColor, dot, exp, floor, Fn, fract, length, max, mix, normalize, paint, positionView, positionWorld, pow, property, sin, smoothstep, step, totalSpecular, shared, varying, vec2, vec3, type Val } from './tsl';

/** the time in seconds, shared with the shaders; keep `value` up to date and the water moves */
export interface Clock {
  value: number;
}

/** how much the wind ruffles the water at this pixel, 0…1 */
const ruffled = property('float', 'ruffled');
/** patches of ruffled water are about this far across, and go this fast (m, m/s) */
const PATCH_M = 85;
const PATCH_SPEED = 5;
/** how much darker ruffled water is, and how much less it mirrors */
const [DARKER, DULLER] = [0.32, 0.6];
/**
 * Where a gust touches down on the water: patches that go with the wind, and come up where one is passing that bends the
 * trees on the bank too. `luck`, a number for each triangle of the surface, frays their edges.
 */
const ruffles = (at: Val, time: Val, luck: Val): Val => {
  const go = time.mul(PATCH_SPEED);
  const spot = at.sub(vec2(go.mul(DOWNWIND[0]), go.mul(DOWNWIND[1])));
  // the picture has about four clouds across
  const patches = cover(spot.div(PATCH_M * 4)).a;
  return smoothstep(0.6, 0.7, patches.mul(0.85).add(gustAt(at, time).mul(0.26)).add(luck.sub(0.5).mul(0.07)));
};

/**
 * Water with streaks of light and shade drifting along it at `speed` m/s. Each point carries `flow`: meters along the
 * stream and across it, and 0 in the middle to 1 at the edge. With `reflections` it also mirrors what's around it, and
 * `open` water is ruffled by the wind.
 */
export function waterMaterial({ speed, dusk, clock, color = dusk ? '#5c7690' : '#4a94bd', reflections, open = true }: { speed: number; dusk: boolean; clock: Clock; color?: string; reflections?: Reflections; open?: boolean }) {
  const mat = new THREE.MeshPhongMaterial({ color, specular: dusk ? '#ff9f68' : '#8fb4c4', shininess: 60 });
  const shallow = paint(dusk ? '#8c9a9c' : '#74b7bb');
  const time = clockNode(clock);
  mat.userData.water = true;
  extend(mat, `water ${speed}${open ? ' open' : ''}`, {
    colored() {
      const flow = varying(attribute('flow', 'vec3'));
      // fading out close by, where they'd look like shards, and each kind where it gets smaller than a pixel and would shimmer
      const seen = smoothstep(8, 45, positionView.z.negate()).mul(0.7).add(0.3);
      const pa = flow.xy.div(vec2(5, 1.5)).toVar();
      const pb = flow.xy.div(vec2(3.2, 1.1)).toVar();
      const a = mix(0.5, facet(pa.sub(vec2(time.mul(speed / 5), 0))), resolved(pa));
      const b = mix(0.1, step(0.9, facet(pb.sub(vec2(time.mul((speed * 1.6) / 3.2).sub(40), -9)))), resolved(pb));
      // broad, faint ones show from further away
      const pc = flow.xy.div(vec2(70, 45)).toVar();
      const c = mix(0.5, facet(pc.sub(vec2(time.mul(speed / 70), 0))), resolved(pc));
      diffuseColor.rgb.assign(mix(diffuseColor.rgb, shallow, smoothstep(0.55, 1, flow.z).mul(0.75)));
      diffuseColor.rgb.mulAssign(seen.mul(a.sub(0.5).mul(0.2).add(b.mul(0.5))).add(c.sub(0.5).mul(0.13)).add(1));
      ruffled.assign(open ? ruffles(positionWorld.xz, time, a) : 0);
      diffuseColor.rgb.mulAssign(ruffled.mul(DARKER).oneMinus());
    },
  });
  if (reflections) extend(mat, 'reflecting', { outgoing: shining(speed, time, reflections) }, reflections.live);
  return mat;
}

const clocks = new WeakMap<Clock, Val>();
/** the time, for shaders: one for each clock, so that all the water that goes by it can share a shader */
export function clockNode(clock: Clock) {
  const node = clocks.get(clock) ?? shared(0).onRenderUpdate(() => clock.value);
  clocks.set(clock, node);
  return node;
}

const cell = Fn(([at]: Val[]) => {
  const p = fract(at.mul(vec2(0.1031, 0.113))).toVar();
  p.addAssign(dot(p, p.yx.add(33.33)));
  return fract(p.x.add(p.y).mul(p.x));
});
/** a random shade for each long triangle of the surface */
const facet = Fn(([p]: Val[]) => {
  const q = vec2(p.x.add(p.y.mul(0.5)), p.y).toVar();
  const c = floor(q).toVar();
  return cell(c.mul(2).add(step(1, q.x.sub(c.x).add(q.y.sub(c.y)))));
});
/** 1 where a triangle covers a good few pixels, down to 0 where it's about to be smaller than one */
const resolved = (p: Val): Val => smoothstep(0.25, 0.8, max(length(dFdx(p)), length(dFdy(p)))).oneMinus();

/** Each triangle of the surface rocks to and fro, so what's in it breaks up, and flashes when it catches the sun. */
const shining = (speed: number, time: Val, { reflected, sunDir, sun }: Reflections) => (light: Val) => {
  const flow = varying(attribute('flow', 'vec3'));
  const look = normalize(positionWorld.sub(cameraPosition)).toVar();
  const pa = flow.xy.div(vec2(5, 1.5)).sub(vec2(time.mul(speed / 5), 0)).toVar();
  const turn = facet(pa).mul(6.283).toVar();
  const tilt = vec2(sin(turn.add(time.mul(0.9))), cos(turn.mul(3).add(time.mul(0.7)))).mul(resolved(pa)).mul(TILT).toVar();
  const facing = clamp(dot(look.negate(), normalize(vec3(tilt.x, 1, tilt.y))), 0, 1);
  // the flatter you look along it the more it mirrors, but less over the shallows, where the bed shows
  const mirrors = pow(facing.oneMinus(), 4).mul(0.76).add(0.06).mul(smoothstep(0.55, 1, flow.z).mul(0.4).oneMinus()).mul(ruffled.mul(DULLER).oneMinus());
  const out = mix(light.sub(totalSpecular), reflected(positionWorld, look, tilt), mirrors).toVar();

  // how steeply a ripple here has to lean to show you the sun, and so how many do
  const between = normalize(sunDir.sub(look)).toVar();
  const share = exp(dot(between.xz, between.xz).negate().div(between.y.mul(between.y)).mul(26)).mul(ruffled.mul(0.7).add(1)).toVar();
  const pg = flow.xy.div(vec2(1.5, 0.6)).toVar();
  const flash = fract(facet(pg).add(time.mul(0.23)));
  // none in the shade, of a cloud or anything else
  const glint = mix(share.mul(0.3), step(share.mul(0.42).oneMinus(), flash), resolved(pg)).mul(smoothstep(0.35, 0.95, sunReaches));
  return mix(out, sun.mul(1.08), glint.mul(0.85));
};

/** A level surface of it. `pos` and `flow` have three numbers for each point, `idx` three points for each triangle. */
export function waterSurface(pos: number[], flow: number[], idx: number[], mat: THREE.Material, shadows: boolean) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = shadows;
  return m;
}

/** A small round lake of it, drawn out to well under its banks. */
export function lakeSurface(l: { x: number; z: number; r: number; level: number }, mat: THREE.Material, shadows: boolean) {
  const [pos, flow, idx]: number[][] = [[l.x, l.level, l.z], [l.x, l.z, 0], []];
  const N = 48;
  for (let i = 0; i < N; i++)
    for (const [r, e] of [[0.7, 0.3], [1.28, 1]]) {
      const a = (i / N) * Math.PI * 2;
      const [x, z] = [l.x + Math.cos(a) * l.r * r, l.z + Math.sin(a) * l.r * r];
      pos.push(x, l.level, z);
      flow.push(x, z, e);
    }
  for (let i = 0; i < N; i++) {
    const [a, b] = [1 + i * 2, 1 + ((i + 1) % N) * 2];
    idx.push(0, b, a, a, b, a + 1, b, b + 1, a + 1);
  }
  return waterSurface(pos, flow, idx, mat, shadows);
}
