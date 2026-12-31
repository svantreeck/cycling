/** The ghost's body: your rider and bike, see-through, without the glow, wings, sparkles and trail. */
import * as THREE from 'three/webgpu';
import type { Look } from '../game/look';
import { bending, Jointed } from './joints';
import { RiderModel } from './rider';

/** how solid the ghost is at its most visible */
const GHOST_OPACITY = 0.5;
/** your kit, paled toward moonlight and faintly lit from within, so it stands out from the dark road */
const PALE = new THREE.Color('#d8ecff');
const PALE_SHARE = 0.45;
const GLOW = new THREE.Color('#5f8fc4');

export class GhostModel {
  private rider: RiderModel;
  private materials = new Set<THREE.Material>();
  /** the first frame draws it fully clear, so its shaders are ready before it's needed */
  private warm = false;

  constructor(look: Look) {
    this.rider = new RiderModel(look, true);
    const meshes = () => {
      const found: THREE.Mesh[] = [];
      this.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) found.push(o as THREE.Mesh);
      });
      return found;
    };
    // materials are shared between parts: change each once
    for (const mat of new Set(meshes().map((m) => m.material as THREE.MeshLambertMaterial))) {
      mat.transparent = true;
      mat.opacity = 0;
      mat.color.lerp(PALE, PALE_SHARE);
      // wheels of light are lit already
      mat.emissive?.copy(GLOW);
    }
    this.rider.fuse();
    // Its nearest surfaces are marked in the depth buffer first, then colored in: otherwise the far leg, the frame
    // and the inside of the body would all show through each other.
    const depth = () => new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const [stiff, bent] = [depth(), bending(depth())];
    for (const m of meshes()) {
      this.materials.add(m.material as THREE.Material);
      m.renderOrder = 2;
      const mask = m instanceof Jointed ? new Jointed(m.geometry, bent, m.joints) : new THREE.Mesh(m.geometry, stiff);
      mask.renderOrder = 1;
      m.add(mask);
    }
  }

  get group() {
    return this.rider.group;
  }

  update(dt: number, cadence: number, speed: number) {
    this.rider.update(dt, cadence, speed);
  }

  face(...how: Parameters<RiderModel['face']>) {
    this.rider.face(...how);
  }

  /** 0 (hidden) … 1 (as solid as a ghost gets) */
  setOpacity(o: number) {
    this.group.visible = o > 0 || !this.warm;
    this.warm = true;
    for (const m of this.materials) m.opacity = o * GHOST_OPACITY;
  }
}
