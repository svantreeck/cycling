/** What the parts of a route's own scenery (a town, a beach, a ski village) are built with, and put into. */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import { nearOnly, type Near } from './far';
import { asLight, WINDOW } from './lights';
import type { Kit } from './kit';
import type { Reflections } from './reflections';
import type { Terrain } from './terrain';
import type { Clock } from './water';
import { Folk, type Person } from './folk';
import type { Placed } from './landmarkPlan';
import { thick } from './sunShadow';
import type { Boathouse } from './lake/boathouses';
import type { Houses } from './lake/houses';
import type { LakeLand } from './lake/land';

export interface StageBase {
  route: Route;
  terrain: Terrain;
  /** the world's own (water.ts) */
  clock: Clock;
  dusk: boolean;
  low: boolean;
  /** does the light of lamps fall on what's round them (lampLight.ts)? */
  lamplit?: boolean;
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
  /** both sides of its faces are drawn, for sails, awnings and railings */
  readonly solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  /** for closed shapes */
  readonly closed = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  readonly glow = asLight(new THREE.MeshBasicMaterial({ vertexColors: true }));
  private windows = asLight(new THREE.MeshBasicMaterial({ vertexColors: true }), WINDOW);
  /** shadows are cast from a little further back than the faces, or those would speckle themselves */
  private folk: Folk[] = [];
  /** when windowsills and the like are there */
  private fine: Near[] = [];
  private textures: THREE.Texture[] = [];

  constructor(readonly o: O) {}

  get clock() {
    return this.o.clock;
  }

  /** the spot `l` meters right of the road at distance d, `up` above it */
  side(d: number, l: number, up = 0) {
    const p = routeAt(this.o.route, d);
    return new THREE.Vector3(p.x - p.dz * l, p.y + up, p.z + p.dx * l);
  }

  /** Add what a kit or a sweep has built, if anything. `within`: it's too small to make out from further off than that. */
  put(mesh: THREE.Mesh | null, { casts = true, within }: { casts?: boolean; within?: { x: number; z: number; m: number } } = {}) {
    if (!mesh) return;
    // and the roofs with it
    mesh.traverse((o) => {
      o.castShadow = casts && !this.o.low;
      o.receiveShadow = !this.o.low;
      thick(o);
    });
    this.group.add(within ? nearOnly(mesh, { x: within.x, z: within.z, within: within.m }) : mesh);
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
    const near = { x, z, within: this.o.low ? FINE_LOW_M : FINE_M };
    this.fine.push(near);
    this.put(nearOnly(mesh, near), { casts: false });
  }

  people(list: Person[], seed: number) {
    const f = new Folk(list, seed);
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
    for (const f of this.folk) f.update(time, x, z);
  }

  /** drop to cheaper rendering, mid-ride */
  setLow() {
    for (const n of this.fine) n.within = FINE_LOW_M;
    this.folk.forEach((f) => f.setLow());
  }

  /** the meshes' own materials go with the world's scene */
  dispose() {
    this.textures.forEach((t) => t.dispose());
  }
}
