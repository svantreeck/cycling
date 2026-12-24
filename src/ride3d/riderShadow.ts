/**
 * The rider's own shadow, and the pacer's. Each has a small picture to itself that always just fits them, so it's as
 * sharp in every camera view, and at every level of graphics: it needs nothing of the shadows of everything else
 * (sunShadow.ts).
 */
import * as THREE from 'three';
import { dimSun, litIn } from './shaders';

/** a ball this big, this far above the road, holds the rider and bike whichever way they face (m) */
export const REACH_M = 1.45;
export const MIDDLE_M = 1;
/** 3 mm to a pixel */
const SIZE_PX = 1024;
/** side by side in one picture: the rider, and the pacer */
const RIDERS = 2;
/** the sun isn't a point, so the further a shadow falls the softer it gets: by this much a meter */
const SOFTER = 0.006;
/** past here it fades out (m): nothing says what's in between, such as the deck of a bridge */
const FADE_M = [12, 18];
/** what's drawn into the picture is on this layer as well */
const LAYER = 5;

/** how far out each place it looks is, as a share of how soft it is: spread evenly over a disc */
const TAPS = Array.from({ length: 12 }, (_, i) => Math.sqrt((i + 0.5) / 12));

const LET_BY = /* glsl */ `
uniform highp sampler2DShadow uRiderPicture;
uniform vec3 uRiderAt[ ${RIDERS} ];
/** how much they're there, 0…1 */
uniform float uRiderIs[ ${RIDERS} ];
uniform mat3 uRiderTurn;
/** how much of the sun gets past one of them to a place in the world, 0…1; across is how far apart pixels are there */
float pastOne( vec3 p, vec2 across, vec3 rider, float is, float slot ) {
  // across the sun's rays, and away from it
  vec3 q = ( p - rider ) * uRiderTurn;
  float away = - q.z;
  float there = 1.0 - smoothstep( ${FADE_M.map((m) => m.toFixed(1)).join(', ')}, away );
  if ( max( abs( q.x ), abs( q.y ) ) > ${REACH_M.toFixed(2)} || away < ${(-REACH_M).toFixed(2)} || there * is == 0.0 ) return 1.0;
  vec3 at = vec3( q.xy, min( away, ${REACH_M.toFixed(2)} ) ) / ${(2 * REACH_M).toFixed(2)} + 0.5;
  // no sharper than the picture, or than the screen
  float soft = max( ${((1.5 * 2 * REACH_M) / SIZE_PX).toFixed(5)}, max( ${SOFTER} * away, 0.5 * min( across.x, across.y ) ) ) / ${(2 * REACH_M).toFixed(2)};
  float turn = 6.2832 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  // written out one by one, as Windows complains about it in a loop
  float sun = ${TAPS.map((r, i) => `texture( uRiderPicture, vec3( ( clamp( at.x + soft * ${r.toFixed(4)} * cos( turn + ${(2.39996 * i).toFixed(4)} ), 0.001, 0.999 ) + slot ) / ${RIDERS}.0, at.y + soft * ${r.toFixed(4)} * sin( turn + ${(2.39996 * i).toFixed(4)} ), at.z ) )`).join('\n    + ')};
  return 1.0 - there * is * ( 1.0 - sun / ${TAPS.length}.0 );
}
float pastRider( vec3 p ) {
  vec2 across = fwidth( ( p * uRiderTurn ).xy );
  return pastOne( p, across, uRiderAt[ 0 ], uRiderIs[ 0 ], 0.0 ) * pastOne( p, across, uRiderAt[ 1 ], uRiderIs[ 1 ], 1.0 );
}`;

export class RiderShadow {
  readonly camera = new THREE.OrthographicCamera(-REACH_M, REACH_M, REACH_M, -REACH_M, 0, 2 * REACH_M);
  private picture = new THREE.WebGLRenderTarget(RIDERS * SIZE_PX, SIZE_PX, { format: THREE.RedFormat });
  readonly material = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private casters = new THREE.Scene();
  private riders: THREE.Object3D[] = [];
  private uniforms: Record<string, THREE.IUniform>;
  private done = new WeakSet<THREE.Material>();

  constructor(private sunDir: THREE.Vector3) {
    const depth = (this.picture.depthTexture = new THREE.DepthTexture(RIDERS * SIZE_PX, SIZE_PX, THREE.UnsignedIntType));
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    this.casters.overrideMaterial = this.material;
    this.camera.layers.set(LAYER);
    this.camera.position.copy(sunDir);
    this.camera.lookAt(0, 0, 0);
    this.uniforms = {
      uRiderPicture: { value: depth },
      uRiderAt: { value: Array.from({ length: RIDERS }, () => new THREE.Vector3()) },
      uRiderIs: { value: Array<number>(RIDERS).fill(0) },
      uRiderTurn: { value: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(this.camera.quaternion)) },
    };
  }

  /** Whose shadows they are. Their glow and sparkles cast none. */
  cast(...riders: THREE.Object3D[]) {
    for (const rider of riders)
      rider.traverse((o) => {
        if (((o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined)?.isMeshLambertMaterial) o.layers.enable(LAYER);
      });
    this.riders = riders;
  }

  /** Let it fall on everything the sun lights in `o`. */
  fallOn(o: THREE.Object3D) {
    for (const m of litIn(o, this.done)) dimSun(m, 'ridden', { glsl: LET_BY, uniforms: this.uniforms, by: 'pastRider' });
  }

  /** Fit them round the riders, before the scene is drawn. `there` is how much each of them is there, 0…1. */
  draw(renderer: THREE.WebGLRenderer, there: number[] = [1]) {
    const { picture } = this;
    const was = renderer.getRenderTarget();
    this.riders.forEach((rider, i) => {
      const is = there[i] ?? 0;
      this.uniforms.uRiderIs.value[i] = is;
      if (!is) return;
      const mid = this.uniforms.uRiderAt.value[i] as THREE.Vector3;
      mid.set(0, MIDDLE_M, 0).applyQuaternion(rider.quaternion).add(rider.position);
      this.camera.position.copy(mid).addScaledVector(this.sunDir, REACH_M);
      // it stays where it is in its own scene
      this.casters.children = [rider];
      picture.viewport.set(i * SIZE_PX, 0, SIZE_PX, SIZE_PX);
      picture.scissor.copy(picture.viewport);
      picture.scissorTest = true;
      renderer.setRenderTarget(picture);
      renderer.render(this.casters, this.camera);
    });
    renderer.setRenderTarget(was);
  }

  dispose() {
    this.picture.dispose();
    this.picture.depthTexture?.dispose();
    this.material.dispose();
  }
}
