/**
 * The gravel beside a road isn't quite flat (ultra only): its stones catch the light on one side. Near the camera each pixel leans
 * a little, by how high the ground's picture says it stands there. Asphalt doesn't have it: its stones are too fine to show from
 * the saddle, and its cracks fell apart into dots.
 */
import type * as THREE from 'three/webgpu';
import { carvingLive } from './carved';
import { extend } from './shaders';
import { cameraPosition, cameraViewMatrix, distance, length, max, normalize, positionWorld, property, smoothstep, vec2, vec4, type Val } from './tsl';

/** how much higher the ground gets there for each meter along x and z */
const rises: Val = property('vec2', 'groundRises');
/** it's gone by the second of these distances, before it would shimmer (m) */
const SEEN_M = [9, 32];
/** nothing is steeper than this */
const STEEPEST = 0.75;

/** Say how steep a pixel of the ground is, once per pixel, as its color is worked out; `seen` is where that fades, as above. */
export function risesBy(steep: Val, seen = SEEN_M) {
  rises.assign(steep.mul(smoothstep(seen[0], seen[1], distance(positionWorld, cameraPosition)).oneMinus()));
  rises.divAssign(max(length(rises).div(STEEPEST), 1));
}

/** Something lies on it and hides it, by `much`. */
export const buryUneven = (much: Val) => carvingLive.on && rises.mulAssign(much.oneMinus());

/** How steep a picture of heights is at a place: `high` reads it, `here` is what it says there, and `step` is how far on it's read again (m). */
export const steepIn = (high: (by: Val) => Val, here: Val, step: number): Val => vec2(high(vec2(step, 0)).sub(here), high(vec2(0, step)).sub(here)).div(step);

/** Have the light fall on a material as it lies, by what `risesBy` was told. */
export const uneven = <M extends THREE.Material>(mat: M): M =>
  extend(mat, 'uneven', { faces: (way) => normalize(way.sub(cameraViewMatrix.mul(vec4(rises.x, 0, rises.y, 0)).xyz)) }, carvingLive);
