/** A light wind: gusts cross the land the way the clouds go, and the trees and the grass bend as they pass. */
import * as THREE from 'three';
import { extend } from './shaders';

/** how far a treetop leans in a gust, for each metre of its crown's height, and the tip of a tuft of grass (m) */
const TREE_LEAN = 0.05;
const GRASS_LEAN_M = 0.2;
/** the height of a tuft of grass, or a flower (m) */
const GRASS_M = 0.6;

const BREEZE = /* glsl */ `
uniform float uWind;
/** which way things lean at this spot, and how far, up to 1 */
vec2 breeze( vec2 at ) {
  const vec2 to = vec2( -0.94, -0.34 );
  float along = dot( at, to );
  float gust = 0.5 + 0.5 * sin( along * 0.045 - uWind * 0.62 + sin( dot( at, to.yx ) * 0.021 ) * 1.6 );
  float rock = sin( along * 0.37 + at.y * 0.6 - uWind * 2.3 );
  return to * ( 0.2 + 0.8 * gust ) * ( 0.62 + 0.38 * rock );
}`;

export class Wind {
  /** off on low graphics */
  readonly live = { on: true };
  private time = { value: 0 };

  update(time: number) {
    this.time.value = time;
  }

  /** a treetop, modelled 0…1 high: its foot stays where it is */
  tree<M extends THREE.Material>(mat: M) {
    return this.bend(mat, 'wind tree', `position.y * position.y * ${TREE_LEAN.toFixed(3)} * length( instanceMatrix[ 1 ].xyz )`);
  }

  grass<M extends THREE.Material>(mat: M) {
    return this.bend(mat, 'wind grass', `position.y * position.y * ${(GRASS_LEAN_M / GRASS_M ** 2).toFixed(3)}`);
  }

  /** `lean` is how many metres a point of an instanced shape goes when the breeze is 1 */
  private bend<M extends THREE.Material>(mat: M, key: string, lean: string) {
    return extend(
      mat,
      key,
      (sh) => {
        sh.uniforms.uWind = this.time;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${BREEZE}`).replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
{
  // it blows across the world, and each shape is turned and stretched its own way
  vec3 side = instanceMatrix[ 0 ].xyz, front = instanceMatrix[ 2 ].xyz;
  vec2 b = breeze( instanceMatrix[ 3 ].xz ) * ( ${lean} );
  transformed.x += dot( b, side.xz ) / dot( side, side );
  transformed.z += dot( b, front.xz ) / dot( front, front );
}`,
        );
      },
      this.live,
    );
  }
}
