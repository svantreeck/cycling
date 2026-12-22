/**
 * The clouds' shadows on the land. Each frame the clouds overhead are drawn from above into a small picture, and whatever
 * the sun lights looks up in it whether there's one in the way.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { extend } from './shaders';

/** the picture covers this much of the sky each way (m), with this many pixels */
const SPAN_M = 6000;
const SIZE_PX = 512;
/**
 * The clouds are a few kilometres apart, so their true shadows would seldom fall where you can see them. These are this
 * much smaller and closer together, and there are a few more of them. They drift by a little slower for it.
 */
const SMALLER = 3.6;
const MORE = 0.07;
const FASTER = 2.4;
/** how much of the sun a thick cloud keeps off, 0…1 */
const DARK = 0.8;

/** what clouds.ts gives to draw them with: `cloudAt` and what it needs */
export interface CloudSource {
  glsl: string;
  uniforms: Record<string, THREE.IUniform>;
  /** how high their undersides are, and how thick the layer is (m) */
  base: number;
  thick: number;
}

const THROUGH = /* glsl */ `
uniform sampler2D uCloudPicture;
uniform vec3 uCloudMiddle;
uniform vec2 uCloudLean;
/** how much of the sun gets to a place in the world, 0…1 */
float sunThrough( vec3 p ) {
  // straight towards the sun, up to the clouds
  vec2 q = ( p.xz + uCloudLean * ( uCloudMiddle.y - p.y ) - uCloudMiddle.xz ) / ${SPAN_M.toFixed(1)};
  float inside = 1.0 - smoothstep( 0.4, 0.5, max( abs( q.x ), abs( q.y ) ) );
  return 1.0 - ${DARK.toFixed(2)} * inside * texture2D( uCloudPicture, q + 0.5 ).r;
}`;

const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getSunLightInfo( sunLight, directLight );',
  `getSunLightInfo( sunLight, directLight );
		directLight.color *= sunThrough( ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz );`,
);

export class CloudShadow {
  /** off on low graphics */
  readonly live = { on: true };
  private picture = new THREE.WebGLRenderTarget(SIZE_PX, SIZE_PX, { depthBuffer: false });
  private quad: FullScreenQuad;
  private uniforms: Record<string, THREE.IUniform>;
  private time = { value: 0 };
  private done = new WeakSet<THREE.Material>();

  constructor(
    clouds: CloudSource,
    sunDir: THREE.Vector3,
  ) {
    this.uniforms = {
      uCloudPicture: { value: this.picture.texture },
      // in the clouds, a little over their undersides
      uCloudMiddle: { value: new THREE.Vector3(0, clouds.base + clouds.thick * 0.25, 0) },
      uCloudLean: { value: new THREE.Vector2(sunDir.x, sunDir.z).divideScalar(sunDir.y) },
    };
    this.quad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { ...clouds.uniforms, uTime: this.time, uCloudMiddle: this.uniforms.uCloudMiddle },
        vertexShader: 'varying vec2 vAt;\nvoid main() { vAt = position.xy; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
        fragmentShader: /* glsl */ `
${clouds.glsl}
uniform vec3 uCloudMiddle;
varying vec2 vAt;
void main() {
  vec2 at = ( uCloudMiddle.xz + vAt * ${(SPAN_M / 2).toFixed(1)} ) * ${SMALLER.toFixed(1)};
  // straight down through them, not along the sun's rays: low in the sky, it would hardly find a gap
  float thick = 0.0;
  for ( int i = 0; i < 4; i ++ ) thick += cloudAt( vec3( at.x, uBase + ( 0.1 + 0.15 * float( i ) ) * ${clouds.thick.toFixed(1)}, at.y ), uCover + ${MORE.toFixed(2)}, true );
  gl_FragColor = vec4( 1.0 - exp( -1.6 * thick ) );
}`,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
      }),
    );
  }

  get material() {
    return this.quad.material as THREE.Material;
  }

  /** Let them fall on everything the sun lights in `o`. */
  fallOn(o: THREE.Object3D) {
    o.traverse((x) => {
      const mats = (x as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
        const lit = (m as THREE.MeshLambertMaterial).isMeshLambertMaterial || (m as THREE.MeshPhongMaterial).isMeshPhongMaterial;
        if (!lit || this.done.has(m)) continue;
        this.done.add(m);
        extend(
          m,
          'clouded',
          (sh) => {
            Object.assign(sh.uniforms, this.uniforms);
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${THROUGH}`).replace('#include <lights_fragment_begin>', LIGHTS);
          },
          this.live,
        );
      }
    });
  }

  /** Draw the clouds over the land this camera sees, `time` seconds into the ride; before the scene. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, time: number) {
    if (!this.live.on) return;
    this.time.value = time * FASTER;
    const { x, y, z } = camera.position;
    const mid = this.uniforms.uCloudMiddle.value as THREE.Vector3;
    const lean = this.uniforms.uCloudLean.value as THREE.Vector2;
    // in whole pixels, or the edges would crawl as you ride
    const px = SPAN_M / SIZE_PX;
    mid.x = Math.round((x + lean.x * (mid.y - y)) / px) * px;
    mid.z = Math.round((z + lean.y * (mid.y - y)) / px) * px;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(this.picture);
    this.quad.render(renderer);
    renderer.setRenderTarget(was);
  }

  dispose() {
    this.picture.dispose();
    (this.quad.material as THREE.Material).dispose();
    this.quad.dispose();
  }
}
