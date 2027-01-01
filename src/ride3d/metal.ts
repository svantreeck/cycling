/**
 * Metal and glossy paint: what's smooth shows the sky over it, the ground below, and the sun where it's seen just right.
 * Bare steel throws that back in its own color, and paint scatters light as anything does, with a gloss on top that grows
 * the flatter you look along it. Which of the two it is, its color says: steel is gray, and neither white nor black.
 */
import * as THREE from 'three/webgpu';
import { sunColor, sunFrom } from './carved';
import { extend } from './shaders';
import type { SkyPaints } from './sky';
import { sunReaches } from './sunShadow';
import { cameraPosition, clamp, diffuseColor, dot, float, length, materialReference, max, min, mix, normalize, normalWorld, positionWorld, pow, reflect, shared, smoothstep, sRGBTransferEOTF, vec3, type Val } from './tsl';

const over = { high: shared(new THREE.Color()), low: shared(new THREE.Color()), ground: shared(new THREE.Color()) };
/** Which sky is over it all, and what color the land is, on average, and how well it's `lit`. */
export function shinesUnder({ skyMid, horizon }: SkyPaints, land: THREE.ColorRepresentation, lit: number) {
  over.high.value = skyMid.value;
  over.low.value = horizon.value;
  over.ground.value.set(land).multiplyScalar(lit);
}

/** the sun's spot is gone from the first of these distances to the second (m) */
const SHINES_M = [150, 400];

function shining(light: Val): Val {
  const own: Val = diffuseColor.rgb;
  const most: Val = max(max(own.x, own.y), own.z).toVar();
  const gray: Val = smoothstep(0.12, 0.35, most.sub(min(min(own.x, own.y), own.z)).div(max(most, 0.001))).oneMinus();
  const bare: Val = materialReference('reflectivity', 'float').mul(gray).mul(smoothstep(0.75, 1, most).oneMinus()).toVar();
  const look: Val = normalize(positionWorld.sub(cameraPosition)).toVar();
  const out: Val = normalize(normalWorld).toVar();
  const way: Val = reflect(look, out).toVar();
  const sky: Val = sRGBTransferEOTF(mix(over.low, over.high, smoothstep(0, 0.6, way.y)));
  const full: Val = mix(over.ground, sky, smoothstep(-0.14, 0.1, way.y)).toVar();
  const seen: Val = mix(vec3(dot(full, vec3(0.3, 0.59, 0.11))), full, 0.45).toVar();
  const slant: Val = pow(clamp(float(1).add(dot(look, out)), 0, 1), 3);
  const metal: Val = own.mul(mix(seen.mul(1.35), light.div(max(own, 0.02)), 0.45));
  const paint: Val = mix(light, seen, slant.mul(0.22));
  const spot: Val = pow(max(dot(way, sunFrom), 0), mix(160, 24, bare)).mul(sunReaches).mul(smoothstep(SHINES_M[0], SHINES_M[1], length(positionWorld.sub(cameraPosition))).oneMinus());
  return mix(paint, metal, bare).add(sunColor.mul(spot).mul(mix(float(0.16), own.mul(0.45), bare)));
}

/** Have a material shine: `steel` says how much bare steel mirrors what's round it, up to 1. */
export function shines<M extends THREE.MeshLambertMaterial>(mat: M, steel = 0.55): M {
  mat.reflectivity = steel;
  mat.userData.glints = true;
  mat.flatShading = false;
  return extend(mat, 'shines', { outgoing: shining });
}
/** in the colors of the shapes themselves */
export const enamel = (steel?: number) => shines(new THREE.MeshLambertMaterial({ vertexColors: true }), steel);
