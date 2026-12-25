/** What the parts of a route's own scenery (a town, a beach, a ski village) are built with, and put into. */
import * as THREE from 'three';
import { routeAt, type Route } from '../game/routes';
import { asLight, WINDOW } from './lights';
import type { Kit } from './kit';
import type { Reflections } from './reflections';
import type { Terrain } from './terrain';
import type { Clock } from './water';
import { Folk, type Person } from './folk';
import type { Placed } from './landmarkPlan';
import type { Boathouse } from './lake/boathouses';
import type { Houses } from './lake/houses';
import type { LakeLand } from './lake/land';

export interface StageBase {
  route: Route;
  terrain: Terrain;
  dusk: boolean;
  low: boolean;
  reflections?: Reflections;
  /** height of the ground as drawn */
  ground: (x: number, z: number) => number;
}
export interface StageOpts extends StageBase {
  lake: LakeLand;
  boathouses: Boathouse[];
  waterPark?: Placed;
}

/** windowsills, doors and shutters are left out beyond this, and on low graphics sooner (m) */
const FINE_M = 300;
const FINE_LOW_M = 170;

export class Stage<O extends StageBase = StageOpts> {
  readonly group = new THREE.Group();
  readonly clock: Clock = { value: 0 };
  /** both sides of its faces are drawn, for sails, awnings and railings */
  readonly solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  /** for closed shapes */
  readonly closed = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  readonly glow = asLight(new THREE.MeshBasicMaterial({ vertexColors: true }));
  private windows = asLight(new THREE.MeshBasicMaterial({ vertexColors: true }), WINDOW);
  /** shadows are cast from a little further back than the faces, or those would speckle themselves */
  private shade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 24 });
  private folk: Folk[] = [];
  /** things too small to make out from further than `within` */
  private small: { mesh: THREE.Object3D; x: number; z: number; within: number; fine: boolean }[] = [];
  private textures: THREE.Texture[] = [];
  private fineM: number;

  constructor(readonly o: O) {
    this.fineM = o.low ? FINE_LOW_M : FINE_M;
  }

  /** the spot `l` meters right of the road at distance d, `up` above it */
  side(d: number, l: number, up = 0) {
    const p = routeAt(this.o.route, d);
    return new THREE.Vector3(p.x - p.dz * l, p.y + up, p.z + p.dx * l);
  }

  /** Add what a kit or a sweep has built, if anything. */
  put(mesh: THREE.Mesh | null, { casts = true, within }: { casts?: boolean; within?: { x: number; z: number; m: number } } = {}) {
    if (!mesh) return;
    // and the roofs with it
    mesh.traverse((o) => {
      o.castShadow = casts && !this.o.low;
      o.receiveShadow = !this.o.low;
      o.customDepthMaterial = this.shade;
    });
    this.group.add(mesh);
    if (within) this.small.push({ mesh, x: within.x, z: within.z, within: within.m, fine: false });
  }

  /** lamps and lit windows */
  putLights(mesh: THREE.Mesh | null) {
    if (mesh) this.group.add(mesh);
  }

  /** `x`, `z` is the middle of them */
  putHouses(h: Houses, x: number, z: number) {
    this.put(h.solid.build(this.closed));
    this.putLights(h.lit.build(this.windows));
    const mesh = h.fine.build(this.closed);
    if (!mesh) return;
    this.put(mesh, { casts: false });
    this.small.push({ mesh, x, z, within: 0, fine: true });
  }

  people(list: Person[], seed: number) {
    const f = new Folk(list, seed, !this.o.low);
    if (this.o.low) f.setLow();
    this.folk.push(f);
    this.group.add(f.group);
  }

  /** The same small thing in many places. */
  many(kit: Kit, at: THREE.Matrix4[], { casts = true, mat = this.closed }: { casts?: boolean; mat?: THREE.Material } = {}) {
    const one = kit.build(mat);
    if (!one || !at.length) return null;
    const mesh = new THREE.InstancedMesh(one.geometry, mat, at.length);
    at.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    this.put(mesh, { casts });
    return mesh;
  }

  /** a texture to throw away with the rest */
  keep(tex: THREE.Texture) {
    this.textures.push(tex);
  }

  /** a picture drawn on a canvas */
  picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
    const c = document.createElement('canvas');
    [c.width, c.height] = [w, h];
    draw(c.getContext('2d')!);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(tex);
    return tex;
  }

  /** `x`, `z` is where the rider is */
  update(time: number, x: number, z: number) {
    this.clock.value = time;
    for (const f of this.folk) f.update(time, x, z);
    for (const s of this.small) s.mesh.visible = Math.hypot(s.x - x, s.z - z) < (s.fine ? this.fineM : s.within);
  }

  /** drop to cheaper rendering, mid-ride */
  setLow() {
    this.fineM = FINE_LOW_M;
    this.folk.forEach((f) => f.setLow());
  }

  /** the meshes' own materials go with the world's scene */
  dispose() {
    this.shade.dispose();
    this.textures.forEach((t) => t.dispose());
  }
}
