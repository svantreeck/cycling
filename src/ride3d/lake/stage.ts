/** What the parts of the lake route's scenery (town, beach, falls, boats) are built with, and put into. */
import * as THREE from 'three';
import { routeAt, type Route } from '../../game/routes';
import { asLight, WINDOW } from '../lights';
import type { Reflections } from '../reflections';
import type { Terrain } from '../terrain';
import type { Clock } from '../water';
import { Folk, type Person } from './folk';
import type { Houses } from './houses';
import type { LakeLand } from './land';

export interface StageOpts {
  route: Route;
  terrain: Terrain;
  lake: LakeLand;
  dusk: boolean;
  low: boolean;
  reflections?: Reflections;
  /** height of the ground as drawn */
  ground: (x: number, z: number) => number;
}

/** windowsills, doors and shutters are left out beyond this, and on low graphics sooner (m) */
const FINE_M = 300;
const FINE_LOW_M = 170;

export class Stage {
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

  constructor(readonly o: StageOpts) {
    this.fineM = o.low ? FINE_LOW_M : FINE_M;
  }

  /** the spot `l` metres right of the road at distance d, `up` above it */
  side(d: number, l: number, up = 0) {
    const p = routeAt(this.o.route, d);
    return new THREE.Vector3(p.x - p.dz * l, p.y + up, p.z + p.dx * l);
  }

  /** Add what a kit or a sweep has built, if anything. */
  put(mesh: THREE.Mesh | null, { casts = true, within }: { casts?: boolean; within?: { x: number; z: number; m: number } } = {}) {
    if (!mesh) return;
    mesh.castShadow = casts && !this.o.low;
    mesh.receiveShadow = !this.o.low;
    mesh.customDepthMaterial = this.shade;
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
