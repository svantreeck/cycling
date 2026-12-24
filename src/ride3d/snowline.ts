/**
 * How the ground changes with height on a mountain: grass, then heath and scree, then snow.
 *
 * It's worked out for every pixel, not every corner of the ground's mesh, so that the edges wander over the hillside
 * instead of following its squares. The heights match `bareness` and `snowiness` in looks.ts, which the trees, rocks
 * and roadside grass go by.
 */
import * as THREE from 'three';
import { COVER, coverUniform } from './groundCover';
import { crisp } from './meadow';

/** heath and scree, crags, and snow, blue enough to look white in the warm light */
export const BARE = '#8b8680';
const CRAG = '#77716c';
export const SNOW = '#dde9ff';

/** smooth noise, 0…1, and three sizes of it together, about -0.5…0.5; the smallest goes where it would only shimmer */
const NOISE = /* glsl */ `
float snowHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float snowNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x), mix(snowHash(i + vec2(0, 1)), snowHash(i + vec2(1, 1)), f.x), f.y);
}
float ragged(vec2 p, float size, float away) {
  float near = 1.0 - smoothstep(size * 6.0, size * 16.0, away);
  return snowNoise(p / size) * 0.5 + snowNoise(p.yx / (size * 0.31) + 7.3) * 0.32 + mix(0.5, snowNoise(p / (size * 0.09) + 3.1), near) * 0.18 - 0.5;
}`;

/** the point's place in the world, for the noise */
const WHERE = /* glsl */ `
vec4 whereAt = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
whereAt = instanceMatrix * whereAt;
#endif
vWhere = (modelMatrix * whereAt).xyz;`;

function patch(mat: THREE.Material, key: string, uniforms: () => Record<string, THREE.IUniform>, vertex: [string, string], fragment: [string, string]) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, renderer) => {
    base.call(mat, sh, renderer);
    Object.assign(sh.uniforms, uniforms());
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWhere;\n${vertex[0]}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${WHERE}\n${vertex[1]}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWhere;\n${NOISE}\n${fragment[0]}`).replace('#include <color_fragment>', `#include <color_fragment>\n${fragment[1]}`);
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * Ground that turns bare, then snowy, between the lowest point of the road and the highest. It needs an attribute
 * `steep`: meters up per meter along, as snow doesn't lie on crags.
 */
export function mountainside<M extends THREE.Material>(mat: M, minY: number, maxY: number): M {
  if (mat.vertexColors) crisp(mat);
  const color = (c: string) => ({ value: new THREE.Color(c) });
  patch(
    mat,
    'mountainside',
    () => ({ ...coverUniform(), uLowY: { value: minY }, uSpanY: { value: maxY - minY }, uBare: color(BARE), uCrag: color(CRAG), uSnow: color(SNOW) }),
    ['attribute float steep;\nvarying float vSteep;', 'vSteep = steep;'],
    [
      `varying float vSteep;\nuniform float uLowY;\nuniform float uSpanY;\nuniform vec3 uBare;\nuniform vec3 uCrag;\nuniform vec3 uSnow;\n${COVER}`,
      /* glsl */ `
float up = (vWhere.y - uLowY) / uSpanY;
if (up > 0.35) {
  float away = length(vViewPosition);
  float wob = ragged(vWhere.xz, 70.0, away);
  float wob2 = ragged(vWhere.zx + 311.0, 38.0, away);
  // heath creeps into the grass in patches, and thickens, with stones lying in it
  vec4 grit = texture2D(uCover, vWhere.xz / 4.3);
  diffuseColor.rgb = mix(diffuseColor.rgb, uBare * (0.94 + 0.3 * wob2) * (1.0 + 0.75 * (grit.b - 0.5) + 0.45 * (grit.g - 0.5)), 0.86 * smoothstep(0.49, 0.68, up + wob * 0.3));
  float crag = smoothstep(0.56, 0.68, vSteep + wob2 * 0.7) * smoothstep(0.56, 0.84, up);
  diffuseColor.rgb = mix(diffuseColor.rgb, uCrag * (0.95 + 0.4 * wob) * rockAt(vWhere), crag);
  // crisper close by, where a soft edge would look out of focus
  float soft = mix(0.004, 0.02, smoothstep(20.0, 500.0, away));
  // snow lies in the hollows first, with a clean edge, and only thinly on the crags
  float lies = smoothstep(0.8 - soft, 0.8 + soft, up + wob * 0.24 + wob2 * 0.08 - 0.3 * max(0.0, vSteep - 0.3) * (1.0 - smoothstep(1.2, 1.8, up)));
  // the ripples in it are bright on the side the light comes from, and blue on the other
  float drift = driftAt(vWhere.xz);
  vec3 snow = uSnow * (1.0 + 0.55 * max(0.0, drift) - vec3(1.5, 1.15, 0.6) * max(0.0, -drift)) * (0.985 + 0.03 * grit.r);
  diffuseColor.rgb = mix(diffuseColor.rgb, snow, lies * (1.0 - 0.8 * crag * (1.0 - smoothstep(1.15, 1.75, up + wob * 1.6))) * 0.97);
}`,
    ],
  );
  return mat;
}

/** A far mountain, modeled 1 high, whose top `snow` of it is white, with tongues of snow running down from there. */
export function snowcapped<M extends THREE.Material>(mat: M, snow: number, white: string): M {
  patch(
    mat,
    'snowcapped',
    () => ({ uFrom: { value: 1 - snow }, uSnow: { value: new THREE.Color(white) } }),
    ['varying float vTall;', 'vTall = position.y;'],
    [
      'varying float vTall;\nuniform float uFrom;\nuniform vec3 uSnow;',
      'float lies = smoothstep(-0.02, 0.02, vTall - uFrom + ragged(vWhere.xz, 130.0, 0.0) * 0.42);\ndiffuseColor.rgb = mix(diffuseColor.rgb, uSnow, lies);',
    ],
  );
  return mat;
}
