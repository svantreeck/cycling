/** The columns of light beside the roads, each with a gem turning in it: at every waystone, and tall ones at the top of a climb. */
import * as THREE from 'three/webgpu';
import { asLight } from './lights';

/** their light shines through the haze, this far (m) */
const SEEN_M = 3000;
/** how high up a gem hangs (m), and how fast it turns (radians a second) */
const GEM_M = 2.2;
const TURN = 1.2;

export interface Beacon {
  /** its foot */
  at: THREE.Vector3;
  color: string;
  /** how tall it is (m) */
  h: number;
}

/** All of them in the world: the light of every one is drawn at once, and so are the gems. */
export class Beacons {
  readonly group = new THREE.Group();
  private light: THREE.InstancedMesh;
  private gems: THREE.InstancedMesh;
  private all: (Beacon & { tint: THREE.Color })[];
  /** which of them are drawn, in order */
  private near: Beacon[] = [];
  private turned = 0;

  constructor(beacons: Beacon[]) {
    this.all = beacons.map((b) => ({ ...b, tint: new THREE.Color(b.color) }));
    const many = (shape: THREE.BufferGeometry, mat: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(shape, mat, Math.max(1, beacons.length));
      // which are near enough changes, and they're all over the world
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color());
      mesh.count = 0;
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    };
    this.light = many(
      new THREE.CylinderGeometry(0.6, 1.1, 1, 12, 1, true).translate(0, 0.5, 0),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    this.gems = many(new THREE.OctahedronGeometry(0.7, 0), asLight(new THREE.MeshBasicMaterial({ fog: false })));
  }

  /** Before each frame, seen from `from`. */
  update(dt: number, from: THREE.Vector3) {
    this.turned += dt * TURN;
    const { light, gems, near } = this;
    const m = new THREE.Matrix4();
    let n = 0;
    let changed = false;
    for (const b of this.all) {
      const { at, h, tint } = b;
      if (at.distanceTo(from) > SEEN_M) continue;
      gems.setMatrixAt(n, m.makeRotationY(this.turned).setPosition(at.x, at.y + GEM_M, at.z));
      if (near[n] !== b) {
        [near[n], changed] = [b, true];
        light.setMatrixAt(n, m.makeScale(1, h, 1).setPosition(at));
        for (const mesh of [light, gems]) mesh.setColorAt(n, tint);
      }
      n++;
    }
    for (const mesh of [light, gems]) {
      mesh.count = n;
      mesh.visible = n > 0;
      if (changed) mesh.instanceColor!.needsUpdate = true;
    }
    if (changed) light.instanceMatrix.needsUpdate = true;
    if (n) gems.instanceMatrix.needsUpdate = true;
  }
}
