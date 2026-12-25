/**
 * The sky: its colors from the horizon up, the sun with its glow, and the clouds (clouds.ts). It's one shape drawn around
 * the camera after everything solid, so only the pixels that show it cost anything.
 */
import * as THREE from 'three';
import { Clouds } from './clouds';
import { CloudShadow } from './cloudShadow';
import type { SceneLook } from './looks';
import type { Quality } from './quality';
import { pictureOf } from './shaders';

const RAD = Math.PI / 180;

/** The direction of a point in the sky, `az` degrees round from +z toward +x and `el` up from the horizon. */
export const skyDir = (az: number, el: number) => new THREE.Vector3(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), Math.cos(az * RAD) * Math.cos(el * RAD));

/** the sun from its middle to its edge (degrees): several times life size, as painters do */
export const SUN_R = 1.5;

/** the sky without its clouds or the sun itself, for any shader: the colors from the horizon up, and the glow round the sun */
export const SKY_AT = /* glsl */ `
uniform vec3 uTop, uMid, uHorizon, uSunDir, uSun;
uniform float uSunGlow;
vec3 skyAt( vec3 dir ) {
  float up = degrees( asin( clamp( dir.y, -1.0, 1.0 ) ) );
  vec3 sky = mix( uHorizon, uMid, smoothstep( -2.0, 17.0, up ) );
  sky = sRGBTransferEOTF( vec4( mix( sky, uTop, smoothstep( 10.0, 42.0, up ) ), 1.0 ) ).rgb;
  float off = degrees( acos( clamp( dot( dir, uSunDir ), -1.0, 1.0 ) ) );
  float halo = uSunGlow * ( 0.55 * exp( -off / 5.0 ) + 0.4 * exp( -off / 20.0 ) );
  return mix( sky, uSun, min( halo, 0.9 ) );
}`;

/** what SKY_AT needs */
export function skyUniforms(look: SceneLook) {
  /** as painted, for blending the way a paint program does */
  const painted = (hex: string) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
  return {
    uTop: { value: painted(look.skyTop) },
    uMid: { value: painted(look.skyMid) },
    uHorizon: { value: painted(look.horizon) },
    uSunDir: { value: skyDir(look.sunAz, look.sunEl) },
    uSun: { value: new THREE.Color(look.sun) },
    uSunGlow: { value: look.sunGlow },
  };
}

export class Sky {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** the clouds' shadows; none on low graphics */
  readonly shadow?: CloudShadow;
  private clouds: Clouds;

  /** `lowestY` is the height of the lowest point of the road */
  constructor(look: SceneLook, lowestY: number, quality: Quality) {
    const sunDir = skyDir(look.sunAz, look.sunEl);
    this.clouds = new Clouds(look.cloudCover, sunDir, lowestY, quality);
    if (quality !== 'low') this.shadow = new CloudShadow(this.clouds.source, sunDir);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...skyUniforms(look),
        uLit: { value: new THREE.Color(look.cloud) },
        uShade: { value: new THREE.Color(look.cloudShade) },
        uClouds: { value: null },
        uTexel: { value: new THREE.Vector2() },
        uPart: { value: new THREE.Vector4(0, 0, 1, 1) },
      },
      vertexShader: /* glsl */ `
varying vec3 vDir;
varying vec4 vAt;
void main() {
  vDir = position;
  // as far away as can be, wherever the camera is
  gl_Position = ( projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ) ).xyww;
  vAt = gl_Position;
}`,
      fragmentShader: /* glsl */ `
${SKY_AT}
uniform vec3 uLit, uShade;
uniform sampler2D uClouds;
uniform vec2 uTexel;
uniform vec4 uPart;
varying vec3 vDir;
varying vec4 vAt;

void main() {
  vec3 dir = normalize( vDir );
  float off = degrees( acos( clamp( dot( dir, uSunDir ), -1.0, 1.0 ) ) );
  vec3 clear = skyAt( dir ), sky = clear;
  float edge = max( fwidth( off ), 0.02 );
  sky = mix( sky, uSun * 1.6 + 0.9, 1.0 - smoothstep( ${SUN_R.toFixed(2)} - edge, ${SUN_R.toFixed(2)} + edge, off ) );

  if ( dir.y > 0.02 ) {
    vec4 c = texture2D( uClouds, uPart.xy + uPart.zw * ( vAt.xy / vAt.w * 0.5 + 0.5 ) - 0.5 * uTexel );
    if ( c.a > 0.002 ) {
      float lit = c.r / c.a;
      vec3 color = mix( uShade * 0.9, uLit, clamp( ( lit - 0.06 ) / 0.8, 0.0, 1.0 ) );
      // the sun shines through the thin edges near it
      color += uSun * exp( -off / 13.0 ) * ( 0.22 + 0.5 * ( 1.0 - c.a ) );
      // never past white: only the sun glows; and paler the further off
      color = mix( min( color, vec3( 0.96 ) ), clear, 0.75 * smoothstep( 0.12, 0.95, c.g / c.a ) );
      sky = mix( sky, color, c.a * smoothstep( 0.02, 0.09, dir.y ) );
    }
  }
  gl_FragColor = vec4( sky, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 2), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** what the clouds and their shadows are drawn with, to have their shaders ready */
  get passes() {
    return [...this.clouds.materials, ...(this.shadow ? [this.shadow.material] : [])].map(pictureOf);
  }

  setQuality(q: Quality) {
    this.clouds.setQuality(q);
  }

  /**
   * Get the clouds ready for this camera, `time` seconds into the ride: call it before drawing the scene. `mirrored`: for
   * the reflection in the water.
   */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, time: number, mirrored = false) {
    const picture = this.clouds.draw(renderer, camera, time, mirrored);
    const { uClouds, uTexel } = this.mesh.material.uniforms;
    uClouds.value = picture.texture;
    uTexel.value.set(1 / picture.width, 1 / picture.height);
  }

  /** Until the next call only these pixels of a picture `w` by `h` are drawn; or all of it. */
  drawPart(p = new THREE.Vector4(0, 0, 1, 1), w = 1, h = 1) {
    this.mesh.material.uniforms.uPart.value.set(p.x / w, p.y / h, p.z / w, p.w / h);
  }

  /** the mesh goes with the world's scene */
  dispose() {
    this.clouds.dispose();
    this.shadow?.dispose();
  }
}
