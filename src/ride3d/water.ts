/** Water: the river, its lakes and Silvermere. */
import * as THREE from 'three/webgpu';
import type { FoamMap } from './foam';
import { cover } from './groundCover';
import { TILT, type Reflections } from './reflections';
import { rippleAt } from './ripples';
import { asLand, extend } from './shaders';
import { sunReaches } from './sunShadow';
import { attribute, cameraPosition, clamp, diffuseColor, dot, exp, length, max, min, mix, normalize, paint, positionView, positionWorld, pow, property, shared, smoothstep, texture, totalSpecular, turned, varying, vec2, vec3, type Val } from './tsl';
import { DOWNWIND, gustAt } from './wind';

/** the time in seconds, shared with the shaders; keep `value` up to date and the water moves */
export interface Clock {
  value: number;
}

/** how much the wind ruffles the water at this pixel, 0…1 */
const ruffled = property('float', 'ruffled');
/** patches of ruffled water are about this far across, and go this fast (m, m/s) */
const PATCH_M = 85;
const PATCH_SPEED = 5;
/** how much darker ruffled water is, how much less it mirrors, and how much steeper its ripples are */
const [DARKER, DULLER, STEEPER] = [0.32, 0.6, 0.5];
/**
 * Where a gust touches down on the water: patches that go with the wind, and come up where one is passing that bends the
 * trees on the bank too. The ripples, which are this `high` here, fray their edges.
 */
const ruffles = (time: Val, high: Val): Val => {
  const go = time.mul(PATCH_SPEED);
  const spot = positionWorld.xz.sub(vec2(go.mul(DOWNWIND[0]), go.mul(DOWNWIND[1])));
  // the picture has about four clouds across
  const patches = cover(spot.div(PATCH_M * 4)).a;
  return smoothstep(0.6, 0.7, patches.mul(0.85).add(gustAt(positionWorld.xz, time).mul(0.26)).add(high.mul(0.02)));
};

/** how the ripples lean at this pixel (x, z), how much that moves what they mirror, and how rough those too small to see make it */
const [leans, sways, roughs] = [property('vec2', 'leans'), property('vec2', 'sways'), property('float', 'roughs')];
/** how much less it mirrors for being shallow, and how much foam there is, 0…1 */
const [shallows, foams] = [property('float', 'shallows'), property('float', 'foams')];

/** How the picture of the ripples (ripples.ts) lies on the water: how far it goes along the stream, or down the wind, and across (m). */
interface Laid {
  /** it's laid twice, for broad ripples and fine ones */
  broad: [number, number];
  fine: [number, number];
  /** long streaks of slack and of livelier water, and how far they bend the rows the picture repeats in */
  streaks: [number, number];
  bends: [number, number];
  /** how much the fine ones move what's mirrored, next to the broad ones */
  mirrored: number;
}
const RUNNING: Laid = { broad: [21, 13], fine: [6.7, 4.3], streaks: [150, 34], bends: [9, 4], mirrored: 0.25 };
/** its crests are longer, and lie across the wind */
const STILL: Laid = { broad: [19, 31], fine: [6.1, 8.9], streaks: [190, 170], bends: [8, -5.2], mirrored: 0.7 };
/** how steep they are as a rule */
const [BROAD_STEEP, FINE_STEEP] = [0.085, 0.1];
/** still water drifts this fast; anywhere the broad ones go this much faster than the water, and the fine ones slower (m/s) */
const STILL_SPEED = 0.25;
const APART = 0.35;

/** Work out the ripples of water that goes `to` some way (x, z), at a place along and across it (m). Gives how high they are, and in which kind of streak that is, 0…1. */
function ripple({ broad, fine, streaks, bends, mirrored }: Laid, { at, to, time, speed, open }: { at: Val; to: Val; time: Val; speed: number; open: boolean }) {
  const streak = cover(at.sub(vec2(time.mul(speed * 0.8), 0)).div(vec2(...streaks))).a.toVar();
  const spot = at.add(streak.sub(0.5).mul(vec2(...bends))).toVar();
  const a = rippleAt(spot.sub(vec2(time.mul(speed + APART), time.mul(0.12))).div(vec2(...broad)));
  // turned, so that the rows of the two never line up
  const b = rippleAt(turned(spot.sub(vec2(time.mul(speed - APART), time.mul(-0.17))), 0.82, 0.57, -0.57, 0.82).div(vec2(...fine)));
  // the picture leans less the way it's drawn out
  const flatter = ([x, y]: [number, number]) => vec2(Math.min(x, y) / x, Math.min(x, y) / y);
  const lively = smoothstep(0.3, 0.7, streak).mul(0.9).add(0.55).mul(FINE_STEEP).toVar();
  const leanA = a.lean.mul(flatter(broad)).mul(BROAD_STEEP).toVar();
  const leanB = turned(b.lean.mul(flatter(fine)), 0.82, -0.57, 0.57, 0.82).mul(lively).toVar();
  const high = a.high.mul(0.6).add(b.high.mul(0.4)).toVar();
  ruffled.assign(open ? ruffles(time, high) : 0);
  const steeper = ruffled.mul(STEEPER).add(1).toVar();
  const inWorld = (lean: Val) => to.mul(lean.x).add(vec2(to.y.negate(), to.x).mul(lean.y)).mul(steeper);
  leans.assign(inWorld(leanA.add(leanB)));
  sways.assign(inWorld(leanA.add(leanB.mul(mirrored))));
  roughs.assign(a.rough.mul(BROAD_STEEP ** 2).add(b.rough.mul(lively.mul(lively))).mul(steeper.mul(steeper)));
  return { high, streak };
}

/** what lies on the bed: sand by the shore, and mud further down */
const [SAND, MUD] = ['#c9b684', '#8a8458'];
/** how fast red, green and blue light go on their way down to it and up again (per meter) */
const TAKEN = [2.3, 0.95, 0.8] as const;

/** The bed at a place, of sand if nothing else, with pebbles in it. What laps up the shore shows it too, which is drawn on the ground (meadow.ts). */
export function bedAt(spot: Val, of: Val = paint(SAND)): Val {
  const stones = cover(spot.div(5.3)).toVar();
  const close = smoothstep(18, 60, positionView.z.negate()).oneMinus();
  const stony = stones.g.sub(0.5).mul(0.7).add(stones.b.sub(0.5).mul(0.75)).mul(close.mul(0.7).add(0.3));
  return of.mul(stony.add(1));
}

/** Have it show through so much water (m). */
function seeThrough(deep: Val) {
  const look = normalize(positionWorld.sub(cameraPosition)).toVar();
  const through = exp(deep.negate().mul(vec3(...TAKEN))).toVar();
  // as light bends you see it a little further on, and it sways with the ripples
  const bed = bedAt(positionWorld.xz.add(look.xz.mul(deep)).add(leans.mul(deep).mul(1.6)), mix(paint(SAND), paint(MUD), smoothstep(0.35, 1.5, deep)));
  diffuseColor.rgb.assign(mix(diffuseColor.rgb, bed, through));
  // hardly any at the very edge, or that would stand out from what's lapping up the shore
  shallows.assign(max(through.y.mul(0.4), smoothstep(0, 0.35, deep).oneMinus().mul(0.85)));
}

/** Lay foam on it where the map says: lace that the stream carries along, and that comes apart where there's less. */
function whiten({ map, lengthM, half }: FoamMap, { at, streak, time, speed }: { at: Val; streak: Val; time: Val; speed: number }) {
  const much = texture(map, vec2(at.x.div(lengthM), at.y.div(half * 2).add(0.5))).r.toVar();
  const broad = cover(vec2(at.x.sub(time.mul(speed * 1.15)).div(8.5), at.y.div(3.1).add(streak.mul(0.4)))).a;
  const fine = cover(vec2(at.x.sub(time.mul(speed * 1.6)).div(2.9), at.y.div(1.3))).g;
  const least = mix(0.8, 0.27, much).toVar();
  const thick = smoothstep(least, least.add(0.3), broad.mul(0.55).add(fine.mul(0.45))).toVar();
  foams.assign(smoothstep(0, 0.45, thick).mul(smoothstep(0.02, 0.16, much)));
  diffuseColor.rgb.assign(mix(diffuseColor.rgb, mix(paint('#bcd9de'), paint('#ffffff'), thick), foams.mul(mix(0.6, 0.97, thick))));
}

/**
 * Rippled water that runs at `speed` m/s, or without one lies still, clear enough for the bed to show in the shallows. With
 * `reflections` it also mirrors what's around it, `open` water is ruffled by the wind, and `foam` is where it's white. It
 * goes on a `waterSurface`.
 */
export function waterMaterial({ speed, dusk, clock, color = dusk ? '#5c7690' : '#4a94bd', reflections, open = true, foam }: { speed?: number; dusk: boolean; clock: Clock; color?: string; reflections?: Reflections; open?: boolean; foam?: FoamMap }) {
  const mat = new THREE.MeshPhongMaterial({ color, specular: dusk ? '#ff9f68' : '#8fb4c4', shininess: 60 });
  const time = clockNode(clock);
  mat.userData.water = true;
  extend(mat, `water ${speed ?? 'still'}${open ? ' open' : ''}${foam ? ` ${foam.map.uuid}` : ''}`, {
    colored() {
      const flow = speed ? varying(attribute('flow', 'vec4')).toVar() : null;
      const [x, z] = DOWNWIND;
      const goes = { at: flow ? flow.xy : turned(positionWorld.xz, x, -z, z, x).toVar(), to: flow ? flow.zw : vec2(x, z), time, speed: speed ?? STILL_SPEED, open };
      const { high, streak } = ripple(speed ? RUNNING : STILL, goes);
      diffuseColor.rgb.mulAssign(high.mul(0.045).add(streak.sub(0.5).mul(0.16)).add(1));
      const deep = varying(attribute('deep', 'float')).toVar();
      // the bed isn't as even as that
      seeThrough(max(deep.add(streak.sub(0.5).mul(0.35).mul(smoothstep(0.1, 0.8, deep))), 0).toVar());
      diffuseColor.rgb.mulAssign(ruffled.mul(DARKER).oneMinus());
      foams.assign(0);
      if (foam) whiten(foam, { ...goes, streak });
    },
  });
  if (reflections) extend(mat, dusk ? 'reflecting dusk' : 'reflecting', { outgoing: shining(reflections, dusk) }, reflections.live);
  extend(mat, dusk ? 'dull dusk' : 'dull', { outgoing: dull(dusk ? '#c08fa6' : '#a9cade') }, { get on() { return !reflections?.live.on; } });
  return asLand(mat);
}

const clocks = new WeakMap<Clock, Val>();
/**
 * The time, for shaders. Materials with the same key share one, and it goes by the clock of whichever was made first: so there's
 * only one clock in a world, or water would stand still while someone else's does.
 */
export function clockNode(clock: Clock) {
  const node = clocks.get(clock) ?? shared(0).onRenderUpdate(() => clock.value);
  clocks.set(clock, node);
  return node;
}

/** how far ripples move what they mirror, sideways and up and down, for how much they lean */
const SWAY = [0.12, 0.21] as const;
/** by day clouds and haze look bluer in the water than they are; at dusk it keeps all of the sky's glow */
const BLUER = [0.8, 0.93, 1] as const;
/** how far off just right a ripple may lean and still show you the sun: the less, the finer the glitter */
const SPARK = 0.035;
/** seen along the water, each ripple hides the far side of the next, so what you see leans toward you by about this much at least */
const HIDDEN = 0.07;

/** Which way you look at it, how that goes along it, and how much of what you see is mirrored. */
function seen() {
  const look = normalize(positionWorld.sub(cameraPosition)).toVar();
  const away = normalize(look.xz).toVar();
  // the flatter you look along it the more it mirrors, and that's where the ripples show: seen from above they'd be a tangle of thin lines
  const toward = dot(leans, away).mul(length(look.xz)).mul(look.y.add(1)).sub(look.y).toVar();
  // never quite 0, or far water would be as white as the sky above it, and flicker
  const facing = min(toward.add(length(vec2(toward, HIDDEN * 2))).mul(0.5), 1);
  const mirrors = pow(facing.oneMinus(), 4).mul(0.76).add(0.06).mul(shallows.oneMinus()).mul(ruffled.mul(DULLER).oneMinus()).mul(foams.mul(0.9).oneMinus());
  return { look, away, mirrors };
}

/** Without reflections, as on low graphics, one color does for the sky in it, or the ripples wouldn't show. */
const dull = (sky: string) => (light: Val) => mix(light, paint(sky), seen().mirrors.mul(0.55));

/** The ripples break up what's mirrored in the water, and flash where they show you the sun. */
const shining = ({ reflected, sunDir, sun }: Reflections, dusk: boolean) => (light: Val) => {
  const { look, away, mirrors } = seen();
  const tilt = clamp(vec2(dot(sways, vec2(away.y.negate(), away.x)), dot(sways, away)).mul(vec2(...SWAY)), -TILT, TILT);
  const mirrored = reflected(positionWorld, look, tilt);
  const out = mix(light.sub(totalSpecular), dusk ? mirrored : mirrored.mul(vec3(...BLUER)), mirrors).toVar();

  // it flashes where a ripple leans just so, and where they're too small to tell apart all of it does, a little
  const halfway = normalize(sunDir.sub(look)).toVar();
  const off = leans.add(halfway.xz.div(halfway.y)).toVar();
  const spread = roughs.add(SPARK ** 2).toVar();
  const glint = exp(dot(off, off).negate().div(spread.mul(2))).mul(1.4 * SPARK ** 2).div(spread);
  // but not in the shade, of a cloud or anything else, nor on foam
  return mix(out, sun.mul(1.08), clamp(glint.mul(smoothstep(0.35, 0.95, sunReaches)).mul(foams.oneMinus()), 0, 0.9));
};

/** how deep water is so far from its edge, which is negative in it: about the same for them all (m) */
export const deepBy = (edge: number) => -edge * 0.3;

/** how deep it is at a spot (m) */
type Depth = (x: number, z: number) => number;

/**
 * A level surface of it: `pos` has three numbers for each point, `idx` three points for each triangle, and `deep` is how deep
 * it is at each. Running water has a `flow` too, of four numbers for each point: how far along the stream it is
 * and right of the middle (m), and which way that runs there (x, z). `outline` is the same surface in as few triangles as
 * will do, if it has many more: where it shows is worked out from those, for every frame (waterView.ts).
 */
export function waterSurface({ pos, idx, deep, flow, outline }: { pos: number[]; idx: number[]; deep: Depth; flow?: number[]; outline?: number[] }, mat: THREE.Material, shadows: boolean) {
  const g = new THREE.BufferGeometry();
  const starts = Array.from({ length: pos.length / 3 }, (_, i) => i * 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(starts.flatMap(() => [0, 1, 0]), 3));
  g.setAttribute('deep', new THREE.Float32BufferAttribute(starts.map((i) => deep(pos[i], pos[i + 2])), 1));
  if (flow) g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 4));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = shadows;
  m.userData.outline = outline;
  return m;
}

/** the edge of a round one, that share of the way round it, from its middle */
const circle = (r: number) => (share: number) => ({ x: Math.cos(share * Math.PI * 2) * r, z: Math.sin(share * Math.PI * 2) * r });
/** A small lake of it, or a pond, with an edge like that, drawn out to well under its banks: this many times as far. */
export function lakeSurface(l: { x: number; z: number; r: number; level: number }, deep: Depth, mat: THREE.Material, shadows: boolean, rim = circle(l.r), out = 1.28) {
  const [pos, idx, outline]: number[][] = [[l.x, l.level, l.z], [], []];
  const [ROUND, RINGS] = [48, 10];
  const edge = Array.from({ length: ROUND }, (_, i) => rim(i / ROUND));
  for (let k = 0; k < RINGS; k++)
    for (let i = 0; i < ROUND; i++) {
      // close enough together for the bed to come up to the shore as it should
      const far = THREE.MathUtils.lerp(0.45, out, k / (RINGS - 1));
      pos.push(l.x + edge[i].x * far, l.level, l.z + edge[i].z * far);
      const [here, next] = [1 + k * ROUND + i, 1 + k * ROUND + ((i + 1) % ROUND)];
      if (k) idx.push(here - ROUND, next - ROUND, here, next - ROUND, next, here);
      else idx.push(0, next, here);
      if (k === RINGS - 1) outline.push(0, next, here);
    }
  return waterSurface({ pos, idx, deep, outline }, mat, shadows);
}
