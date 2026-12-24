/**
 * The road's surface: the grain of its stones, two lanes polished by wheels, cracks sealed with tar, a repair here and
 * there, and dust along its edges. Like the ground (groundCover.ts, whose picture it reads), it's worked out for every
 * pixel, from how far along and across the road that is.
 */
import * as THREE from 'three';
import { COVER, coverUniform } from './groundCover';
import { extend } from './shaders';

/** wheels run this far to either side of the road's middle (m) */
const TRACKS_M = [0.95, 2.45];
/** there's room for a repair every so far along the road (m), and one in this many of those has it */
const REPAIR_EVERY_M = 34;
const REPAIRS = 0.34;
/** cracks and grain are gone by the second of these distances, before they'd shimmer (m) */
const SEEN_M = [28, 110];

/**
 * `halfM` is from its middle to its edge, and `dust` the color of what blows on to it. Its shape says in `lay` how far
 * across the road and along it each point is (m).
 */
export function asphalt<M extends THREE.Material>(mat: M, halfM: number, dust: string): M {
  return extend(mat, 'asphalt', (sh) => {
    Object.assign(sh.uniforms, coverUniform(), { uDust: { value: new THREE.Color(dust) } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 lay;\nvarying vec2 vLay;\nvarying vec3 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLay = lay;\nvRoad = ( modelMatrix * vec4( position, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vLay;\nvarying vec3 vRoad;\nuniform vec3 uDust;\n${COVER}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
{
  float near = 1.0 - smoothstep( ${SEEN_M[0].toFixed(1)}, ${SEEN_M[1].toFixed(1)}, distance( vRoad, cameraPosition ) );
  float out_ = abs( vLay.x );
  vec4 fine = texture2D( uCover, vRoad.xz / 1.9 );
  vec4 broad = texture2D( uCover, mat2( 0.8, 0.6, -0.6, 0.8 ) * vRoad.xz / 13.0 );
  // darker where wheels have polished it, paler where it's weathered
  vec2 fromTrack = ( vec2( out_ ) - vec2( ${TRACKS_M.map((m) => m.toFixed(2)).join(', ')} ) ) / 0.42;
  float worn = exp( -fromTrack.x * fromTrack.x ) + exp( -fromTrack.y * fromTrack.y );
  float light = 1.06 - 0.11 * worn + 0.34 * ( broad.a - 0.5 ) + near * 0.5 * ( fine.g - 0.5 );
  // a newer, darker square of it, with tar round its edge
  float cell = floor( vLay.y / ${REPAIR_EVERY_M.toFixed(1)} );
  vec3 dice = fract( sin( vec3( cell * 12.99, cell * 78.23, cell * 37.72 ) + 1.7 ) * 4375.85 );
  vec2 size = vec2( 0.7 + dice.y * 0.7, 1.4 + dice.z * 3.6 );
  vec2 from = abs( vec2( vLay.x - ( dice.z - 0.5 ) * 2.6 - sign( dice.y - 0.5 ) * 0.9, mod( vLay.y, ${REPAIR_EVERY_M.toFixed(1)} ) - 8.0 - dice.y * 16.0 ) ) - size;
  float inside = step( dice.x, ${REPAIRS.toFixed(2)} ) * step( max( from.x, from.y ), 0.0 );
  float seam = inside * step( -0.05, max( from.x, from.y ) );
  light = mix( light, 0.82 + 0.12 * ( broad.a - 0.5 ) + near * 0.34 * ( fine.g - 0.5 ), inside );
  // cracks wander along where the clouds are of one height, where there are any
  float wander = texture2D( uCover, vRoad.zx / 8.5 ).a - 0.5;
  float width = 0.009 + fwidth( wander ) * 0.5;
  float crack = ( 1.0 - smoothstep( width * 0.6, width, abs( wander ) ) ) * smoothstep( 0.56, 0.66, broad.a ) * ( 1.0 - inside );
  light *= 1.0 - near * max( 0.3 * crack, 0.42 * seam );
  diffuseColor.rgb *= light;
  // grit blown in from the edge
  float dusty = smoothstep( 0.55, 0.02, ${halfM.toFixed(2)} - out_ + 0.7 * ( broad.a - 0.5 ) + 0.25 * ( fine.a - 0.5 ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, uDust * ( 0.55 + 0.7 * fine.g ), 0.6 * dusty );
}`,
      );
  });
}

/** Paint that's been driven over: thinner here and there, down to the stones. */
export function wornPaint<M extends THREE.Material>(mat: M): M {
  return extend(mat, 'worn paint', (sh) => {
    Object.assign(sh.uniforms, coverUniform());
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoad;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = ( modelMatrix * vec4( position, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRoad;\n${COVER}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
{
  vec4 fine = texture2D( uCover, vRoad.xz / 1.9 );
  float broad = texture2D( uCover, vRoad.xz / 13.0 ).a;
  diffuseColor.rgb *= 1.0 - 0.5 * smoothstep( 0.5, 0.8, fine.a * 0.5 + broad * 0.35 + fine.g * 0.25 );
}`);
  });
}
