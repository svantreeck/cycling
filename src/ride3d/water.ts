/** Water: the river, its lakes and Silvermere. */
import * as THREE from 'three';

/** the time in seconds, shared with the shaders; keep `value` up to date and the water moves */
export interface Clock {
  value: number;
}

/**
 * Water with streaks of light and shade drifting along it at `speed` m/s. Each point carries `flow`: metres along the
 * stream and across it, and 0 in the middle to 1 at the edge.
 */
export function waterMaterial({ speed, dusk, clock, color = dusk ? '#5c7690' : '#4a94bd' }: { speed: number; dusk: boolean; clock: Clock; color?: string }) {
  const mat = new THREE.MeshPhongMaterial({ color, specular: dusk ? '#ff9f68' : '#8fb4c4', shininess: 60 });
  const shallow = new THREE.Color(dusk ? '#8c9a9c' : '#74b7bb');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = clock;
    sh.uniforms.uShallow = { value: shallow };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 flow;\nvarying vec3 vFlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = flow;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vFlow;
uniform float uTime;
uniform vec3 uShallow;
float cell(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// a random shade for each long triangle of the surface
float facet(vec2 p) { vec2 q = vec2(p.x + p.y * 0.5, p.y); vec2 c = floor(q); vec2 f = q - c; return cell(c * 2.0 + step(1.0, f.x + f.y)); }
// 1 where a triangle covers a good few pixels, down to 0 where it's about to be smaller than one
float resolved(vec2 p) { return 1.0 - smoothstep(0.25, 0.8, max(length(dFdx(p)), length(dFdy(p)))); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  // fading out close by, where they'd look like shards, and each kind where it gets smaller than a pixel and would shimmer
  float seen = 0.3 + 0.7 * smoothstep(8.0, 45.0, vViewPosition.z);
  vec2 pa = vFlow.xy / vec2(5.0, 1.5);
  vec2 pb = vFlow.xy / vec2(3.2, 1.1);
  float a = mix(0.5, facet(pa - vec2(uTime * ${(speed / 5).toFixed(3)}, 0.0)), resolved(pa));
  float b = mix(0.1, step(0.9, facet(pb - vec2(uTime * ${((speed * 1.6) / 3.2).toFixed(3)} - 40.0, -9.0))), resolved(pb));
  // broad, faint ones show from further away
  vec2 pc = vFlow.xy / vec2(70.0, 45.0);
  float c = mix(0.5, facet(pc - vec2(uTime * ${(speed / 70).toFixed(4)}, 0.0)), resolved(pc));
  diffuseColor.rgb = mix(diffuseColor.rgb, uShallow, smoothstep(0.55, 1.0, vFlow.z) * 0.75);
  diffuseColor.rgb *= 1.0 + seen * ((a - 0.5) * 0.2 + b * 0.5) + (c - 0.5) * 0.13;
}`,
      );
  };
  // each speed is a shader of its own
  mat.customProgramCacheKey = () => `water ${speed}`;
  return mat;
}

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
