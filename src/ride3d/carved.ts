/**
 * Walls, paving and roofs with some depth to them (ultra only). Their pictures also say how high each spot stands: its alpha,
 * from the bottom of the joints (0) to the top of the stones (1). From that each pixel gets a way of its own to face, so the
 * sun lights one side of a stone and not the other, and worn stone and slate shine a little toward it.
 */
import * as THREE from 'three/webgpu';
import {
  abs, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, float, length, materialReference, max, mix, normalize, positionView, pow, property, select, shared, smoothstep, vec2, vec3, vec4, type Val,
} from './tsl';
import { sunReaches } from './sunShadow';

/** pixels along a side of these pictures */
export const CARVED_PX = 512;

export interface Carving {
  /** how deep its joints are (m) */
  depth: number;
  /** how much of the sun it throws back where it's seen just right, and how small a spot that is: the higher, the smaller */
  shine: number;
  gloss: number;
}

/** Where the sun is, and its light: world.ts says so. */
export const sunFrom = shared(new THREE.Vector3(0, 1, 0));
export const sunColor = shared(new THREE.Color());
/** off on all levels but ultra, for what's built from then on and, once it's told so (`needsUpdate`), what's there */
export const carvingLive = { on: false };

/** the sky is lightest round the sun: that much of a difference it makes in the shade which way a stone faces */
const SKY = 0.75;
/** shine is gone from the first of these distances to the second (m): further off, things are drawn without */
const SHINES_M = [250, 600];

/** which way the pixel faces, carved: for the camera */
const faces: Val = property('vec3', 'carvedFaces');

/** What's seen of a carved picture at `at`. `flat` is which way the whole face looks, and `of` a material's depth, shine and gloss. */
export function carvedColor(b: THREE.NodeBuilder, at: Val, flat: Val, of: Val): Val {
  const map = materialReference('map', 'texture');
  map.getNodeType(b);

  // how the picture lies: which way its two sides run, and how much of it there is to a meter
  const [dx, dy]: Val[] = [dFdx(at).toVar(), dFdy(at).toVar()];
  const [px, py]: Val[] = [dFdx(positionView).toVar(), dFdy(positionView).toVar()];
  const out: Val = vec3(flat).toVar();
  const [r1, r2]: Val[] = [cross(py, out).toVar(), cross(out, px).toVar()];
  const det: Val = dot(px, r1).toVar();
  const per: Val = select(abs(det).greaterThan(1e-12), float(1).div(det), 0).toVar();
  const u: Val = r1.mul(dx.x).add(r2.mul(dy.x)).mul(per).toVar();
  const v: Val = r1.mul(dx.y).add(r2.mul(dy.y)).mul(per).toVar();

  const seen: Val = map.context({ getUV: () => at, getTextureGradient: () => [dx, dy] }).toVar();
  // how steeply it goes up along either side, looked up a pixel further on
  const step: Val = max(max(length(dx), length(dy)).mul(0.6), 1 / CARVED_PX).toVar();
  const up = (a: number, c: number): Val => map.node.sample(at.add(vec2(step.mul(a), step.mul(c)))).grad(dx, dy).a.sub(seen.a).div(step).mul(of.x);
  const leans: Val = u.mul(up(1, 0)).add(v.mul(up(0, 1))).toVar();
  // no steeper than about 50 degrees
  leans.divAssign(max(length(leans).div(1.2), 1));
  faces.assign(normalize(out.sub(leans)));

  const sun: Val = toSun();
  const light: Val = clamp(dot(faces.sub(out), sun).mul(SKY).add(1), 0.55, 1.4);
  return vec4(seen.rgb.mul(light), 1);
}

const toSun = (): Val => cameraViewMatrix.mul(vec4(sunFrom, 0)).xyz;

export const carvedFaces = (): Val => faces;

/** The light it throws back on top of what it scatters. */
export function carvedShine(light: Val, of: Val): Val {
  const eye: Val = normalize(positionView.negate()).toVar();
  const half: Val = normalize(eye.add(toSun())).toVar();
  const spot = pow(max(dot(faces, half), 0), of.z).mul(of.z.mul(0.04).add(0.3));
  // more of it the flatter you look along something
  const slant = mix(0.35, 1, pow(clamp(dot(eye, half).oneMinus(), 0, 1), 2));
  const there = smoothstep(SHINES_M[0], SHINES_M[1], length(positionView)).oneMinus();
  return light.add(sunColor.mul(spot.mul(slant).mul(of.y).mul(sunReaches).mul(there)));
}
