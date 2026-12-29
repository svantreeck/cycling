/** Hollowbrook's airfield, on the land land.ts lays out: the terminal and the hangar, the planes, and all that's going on round them. */
import * as THREE from 'three/webgpu';
import { routeAt } from '../../game/routes';
import { clad } from '../coverings';
import { polished } from '../finishes';
import { Kit } from '../kit';
import { posts } from '../lake/crossings';
import { Houses } from '../lake/houses';
import { moves } from '../scenery';
import { Stage, type StageBase } from '../stage';
import type { Steps } from '../steps';
import { DOWNWIND, gustOn } from '../wind';
import { Flyer } from './flyer';
import { hangar } from './hangar';
import { HANGAR, STANDS, TERMINAL, type Airfield, type Stand } from './land';
import { buildPavement, PAVED_UP_M, type PavementOpts } from './pavement';
import { peopleAt } from './people';
import { airliner, biplane, cub, glider } from './planes';
import { signSheet } from './signs';
import { terminal } from './terminal';
import { fence, FENCE, SOCK, stairs, windsock, yard } from './yard';

export interface AirfieldOpts extends StageBase, Omit<PavementOpts, 'field'> {
  airfield: Airfield;
}

const SOCK_TURN = Math.atan2(DOWNWIND[0], DOWNWIND[1]);

export class AirfieldScene {
  private stage: Stage<AirfieldOpts>;
  private flyer!: Flyer;
  private sock!: THREE.Object3D;

  constructor(o: AirfieldOpts) {
    this.stage = new Stage(o);
  }

  /** Everything on the stage, a part at a time. */
  *build(): Steps {
    const { stage } = this;
    const { airfield: field, grid, land, cover, low } = stage.o;
    buildPavement(stage, { field, grid, land, cover });
    yield;
    const signs = new Kit();
    this.buildHouses(signs);
    yield;
    this.buildYard(signs);
    const { map, mat } = signSheet();
    stage.keep(map);
    stage.put(signs.build(mat), { casts: false });
    yield;
    this.buildPlanes();
    yield;
    const { route, terrain, ground } = stage.o;
    stage.people(peopleAt({ route, terrain, field, ground, liner: this.stand('airliner') }), 61);
    this.flyer = new Flyer(field, polished(0.35), !low);
    stage.group.add(this.flyer.group);
  }

  /** The terminal and the hangar. */
  private buildHouses(signs: Kit) {
    const { stage } = this;
    const { airfield: field, ground, dusk } = stage.o;
    const [walls, house] = [new Kit(), new Houses()];
    const { solid: parts, fine } = house;
    const lit = dusk ? house.lit : parts;
    const at = (kits: Kit[], a: number, l: number, way: number, draw: () => void) => {
      const { x, z } = field.at(a, l);
      const all = new Set(kits);
      all.forEach((k) => k.push(x, ground(x, z) + PAVED_UP_M, z, Math.atan2(field.dx, field.dz) + way));
      draw();
      all.forEach((k) => k.pop());
    };
    at([walls, parts, fine, lit, signs], TERMINAL.a, TERMINAL.l, Math.PI / 2, () => terminal({ walls, parts, fine, lit, signs }, dusk));
    at([parts, lit, signs], HANGAR.a, HANGAR.l, Math.PI, () => hangar(parts, lit, signs, dusk));
    const plaster = clad('plaster');
    plaster.flatShading = false;
    stage.put(walls.build(plaster));
    const { x, z } = field.at((TERMINAL.a + HANGAR.a) / 2, TERMINAL.l);
    stage.putHouses(house, x, z);
  }

  /** What stands about, the posts at the crosswalk, and the windsock. */
  private buildYard(signs: Kit) {
    const { stage } = this;
    const { airfield: field, ground, dusk, route } = stage.o;
    const k = new Kit();
    const lit = dusk ? new Kit() : k;
    const all = [...new Set([k, lit, signs])];
    const along = Math.atan2(field.dx, field.dz);
    yard(k, lit, signs, (a, l, way, draw) => {
      const { x, z } = field.at(a, l);
      all.forEach((o) => o.push(x, ground(x, z) + PAVED_UP_M, z, along + way));
      draw();
      all.forEach((o) => o.pop());
    }, dusk);
    const { from, to, l, every } = FENCE;
    const n = Math.round((to - from) / every);
    fence(k, Array.from({ length: n + 1 }, (_, i) => field.at(from + ((to - from) * i) / n, l)).map(({ x, z }) => new THREE.Vector3(x, ground(x, z), z)));
    k.push(0, 0, 0);
    k.frame.copy(this.stand('airliner'));
    stairs(k);
    k.pop();
    // x along the road, z to the right of it
    const p = routeAt(route, field.d);
    const both = [...new Set([k, lit])];
    both.forEach((o) => o.push(p.x, p.y, p.z, Math.atan2(-p.dz, p.dx)));
    posts(k, lit, dusk);
    both.forEach((o) => o.pop());
    stage.put(k.build(stage.closed));
    if (dusk) stage.putLights(lit.build(stage.glow));

    const sock = new Kit();
    windsock(sock);
    this.sock = moves(sock.build(stage.solid)!);
    this.sock.castShadow = !stage.o.low;
    const { x, z } = field.at(SOCK.a, SOCK.l);
    this.sock.position.set(x, ground(x, z) + SOCK.high, z);
    this.sock.rotation.order = 'YXZ';
    stage.group.add(this.sock);
  }

  /** The ones that stand there. */
  private buildPlanes() {
    const { stage } = this;
    const { airfield: field, ground } = stage.o;
    const [silver, painted] = [new Kit(), new Kit()];
    const put = (k: Kit, at: Stand, draw: () => void) => {
      k.push(0, 0, 0);
      k.frame.copy(this.stand(at));
      draw();
      k.pop();
    };
    put(silver, 'airliner', () => airliner(silver, '#1f6f78'));
    put(painted, 'biplane', () => biplane(painted, { paint: '#c23a2e', trim: '#f6f0e2' }));
    put(painted, 'blue', () => cub(painted, { paint: '#2f6fb0', trim: '#f4f1e6' }, { name: 'N214' }));
    put(painted, 'green', () => cub(painted, { paint: '#2f6b52', trim: '#f0e6c8' }, { name: 'N68' }));
    put(painted, 'glider', () => glider(painted, '#d8483a', { rests: true }));
    // and one in the hangar, to be looked over
    const { x, z } = field.at(HANGAR.a + 12.5, HANGAR.l + 1.5);
    painted.push(x, ground(x, z) + PAVED_UP_M, z, Math.atan2(field.dx, field.dz) + Math.PI - 0.35);
    cub(painted, { paint: '#f3ede0', trim: '#b23a2e' }, { name: 'N41' });
    painted.pop();
    stage.put(silver.build(polished(0.6)));
    stage.put(painted.build(polished(0.35)));
  }

  /** Where something stands on the field, its front (+z) that way, as upright as the ground is level. */
  private stand(at: Stand) {
    const { airfield: field, ground } = this.stage.o;
    const { a, l, way } = STANDS[at];
    const { x, z } = field.at(a, l);
    const up = new THREE.Vector3(0, 1, 0);
    // it rises away from the road
    const rise = field.levelAt(l + 1) - field.levelAt(l);
    up.add(new THREE.Vector3(field.dz, 0, -field.dx).multiplyScalar(rise)).normalize();
    const turn = Math.atan2(field.dx, field.dz) + way;
    const ahead = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn));
    const left = new THREE.Vector3().crossVectors(up, ahead).normalize();
    ahead.crossVectors(left, up);
    return new THREE.Matrix4().makeBasis(left, up, ahead).setPosition(x, ground(x, z) + (at === 'glider' ? 0 : PAVED_UP_M), z);
  }

  get group() {
    return this.stage.group;
  }

  /** The rider is `d` along the road, going at `v`, and at (x, z). */
  update(dt: number, time: number, d: number, v: number, x: number, z: number) {
    this.stage.update(time, x, z);
    this.flyer.update(dt, d - this.stage.o.airfield.d, v);
    // it fills in a gust, and hangs down and swings about after it
    const { sock } = this;
    const gust = gustOn(sock.position.x, sock.position.z, time);
    sock.rotation.set(0.85 - gust * 0.72 + Math.sin(time * 5.1) * 0.05, SOCK_TURN + Math.sin(time * 0.9) * 0.16 + Math.sin(time * 3.7) * 0.05, 0);
  }

  /** drop to cheaper rendering, mid-ride */
  setLow() {
    this.stage.setLow();
  }

  dispose() {
    this.stage.dispose();
  }
}
