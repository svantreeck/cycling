/** The yellow plane, which takes off as you come by, flies its round over the road, and lands again (circuit.ts). */
import * as THREE from 'three/webgpu';
import { Kit } from '../kit';
import { moves } from '../scenery';
import { Circuit, itsTime, WAITS_A, type Fix } from './circuit';
import type { Airfield } from './land';
import { PAVED_UP_M } from './pavement';
import { cub, FLOWN_PROP, propeller, type Colors } from './planes';

const PAINT: Colors = { paint: '#f2b632', trim: '#22252b' };
/** its propeller turns so fast while it waits, and at full power (radians a second); past the third you see no blades any more */
const TURNS = { idle: 9, full: 34, blur: 16 };
/** it's drawn so much larger than those beside it, to be made out over the road */
const LARGER = 1.25;
/** it picks up to full power over so much of its way (m/s), and is throttled back coming in */
const FULL_FROM_MS = 3;

export class Flyer {
  readonly group = new THREE.Group();
  private prop = new THREE.Group();
  private blades: THREE.Object3D;
  private disc: THREE.Mesh;
  private circuit: Circuit;
  private fix: Fix = { a: WAITS_A, l: 0, up: 0, way: 0, nose: 0, lean: 0, v: 0 };
  /** how long it has been on its way (s), or that it's waiting */
  private since = -1;
  private turned = 0;
  private x: number;
  private y: number;
  private z: number;
  private turn: number;

  constructor(
    private field: Airfield,
    paint: THREE.Material,
    shaded: boolean,
  ) {
    this.circuit = new Circuit(field);
    // written out here once: it's asked for in every frame
    const { x, z } = field.at(0, 0);
    [this.x, this.y, this.z, this.turn] = [x, field.levelAt(95) + PAVED_UP_M, z, Math.atan2(field.dx, field.dz)];
    const [plane, blades] = [new Kit(), new Kit()];
    cub(plane, PAINT, { flying: true, name: 'N95' });
    propeller(blades, FLOWN_PROP.r, 2, 0, '#6b4a33');
    this.blades = blades.build(paint)!;
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(FLOWN_PROP.r, 24), new THREE.MeshBasicMaterial({ color: '#3a3128', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    this.prop.position.set(0, FLOWN_PROP.y, FLOWN_PROP.z);
    this.prop.add(this.blades, this.disc);
    const body = plane.build(paint)!;
    body.castShadow = body.receiveShadow = shaded;
    this.group.add(body, this.prop);
    this.group.rotation.order = 'YXZ';
    this.group.scale.setScalar(LARGER);
    this.group.traverse((o) => moves(o));
    this.move(0);
  }

  /** `a` is how far along the field the rider is (m from where the way to the station comes out), going at `v` */
  update(dt: number, a: number, v: number) {
    if (this.since < 0) {
      if (itsTime(a, v)) this.since = 0;
    } else {
      this.since += dt;
      if (this.since >= this.circuit.seconds) this.since = -1;
    }
    this.move(dt);
  }

  private move(dt: number) {
    const { group, fix, field, since } = this;
    this.circuit.at(Math.max(0, since), fix);
    const { a, l } = fix;
    group.position.set(this.x + field.dx * a - field.dz * l, this.y + fix.up, this.z + field.dz * a + field.dx * l);
    group.rotation.set(-fix.nose, this.turn + fix.way, -fix.lean);
    const power = since < 0 ? 0 : Math.min(1, 0.25 + fix.v / FULL_FROM_MS);
    const speed = TURNS.idle + (TURNS.full - TURNS.idle) * power;
    this.turned = (this.turned + speed * dt) % (Math.PI * 2);
    this.blades.rotation.z = this.turned;
    this.disc.visible = speed > TURNS.blur;
  }
}
