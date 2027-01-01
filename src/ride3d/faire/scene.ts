/** Willow Valley's castle, and the Renaissance faire on the meadow under it, on the land land.ts lays out. */
import * as THREE from 'three/webgpu';
import { clad, cladRound } from '../coverings';
import { Kit, rng } from '../kit';
import { LOOK } from '../looks';
import { Pumpkins } from '../pumpkin';
import { moves } from '../scenery';
import { extend } from '../shaders';
import { slopeOn } from '../slopes';
import { Stage, type StageBase } from '../stage';
import type { Steps } from '../steps';
import type { TerrainGrid } from '../terrain';
import { diffuseColor } from '../tsl';
import { wornEarth, wornPatch } from '../worn';
import { castle } from './castle';
import { Cloth } from './cloth';
import { arch, board, giftShop } from './entrance';
import { danceTurn, green, MAYPOLE, ribbons } from './green';
import { heraldry, PAINTS, signMaterial } from './heraldry';
import { Joust } from './joust';
import { ARCH, CRAG, LISTS, MEADOW, SHOP, WAY_UP, type Faire } from './land';
import { lists, type Put } from './lists';
import { fortunes, stall, STALLS } from './market';
import { paddock, paddockGround } from './paddock';
import { campers, peopleAt } from './people';
import { FORTUNES, STANDS } from './places';
import { torch, type FaireKits } from './props';
import { tent } from './tents';
import { Volley } from './volley';
import { sandOn, troddenOn } from './ways';

export interface FaireOpts extends StageBase {
  faire: Faire;
  /** where the jousters camp */
  paddock?: { x: number; z: number };
  grid: TerrainGrid;
}

/** Canvas, seen from both sides: the light comes through it, by day from the sky and after dark from the lamps inside. */
function canvas(dusk: boolean) {
  const mat = clad('canvas');
  mat.flatShading = false;
  mat.side = THREE.DoubleSide;
  return extend(mat, dusk ? 'canvas dusk' : 'canvas', { outgoing: (light) => light.add(diffuseColor.rgb.mul(dusk ? 0.24 : 0.14)) });
}

/** flags are drawn from this near, and the small things on the counters; what's going on there from this near (m) */
const [CLOTH_M, FINE_M, LIVELY_M] = [1400, 200, 420];
const SAND = '#cdb07c';

export class FaireScene {
  private stage: Stage<FaireOpts>;
  private joust!: Joust;
  private volley!: Volley;
  private ribbons!: THREE.Mesh;
  /** the middle of the jousters' camp, in the faire's own frame */
  private camp?: { a: number; l: number };
  /** what's on the counters: too small to matter in the river's reflection */
  readonly tiny: THREE.Object3D[] = [];
  /** the pumpkins', which are round */
  private skins = new THREE.MeshLambertMaterial({ vertexColors: true });

  constructor(o: FaireOpts) {
    this.stage = new Stage(o);
    this.camp = o.paddock && o.faire.on(o.paddock.x, o.paddock.z);
  }

  /** Everything on the stage, a part at a time. */
  *build(): Steps {
    const { stage } = this;
    const { faire, dusk, low, ground } = stage.o;
    const map = heraldry();
    stage.keep(map);
    const [signs, cloth] = [new Kit(), new Cloth()];
    this.buildCastle(signs, cloth);
    yield;
    yield* this.buildFaire(signs, cloth);
    stage.put(signs.build(signMaterial(map)), { casts: false });
    stage.put(cloth.build(map, stage.clock, dusk), { casts: false, within: { ...faire.at(CRAG.a, CRAG.l), m: CLOTH_M } });
    yield;
    this.buildGround();
    yield;
    [...peopleAt(faire, ground), ...(this.camp ? [campers(faire, ground, this.camp)] : [])].forEach((list, i) => stage.people(list, 71 + i));
    this.joust = new Joust(faire, stage.solid, !low, ground);
    this.volley = new Volley(faire, stage.closed, ground);
    this.ribbons = moves(ribbons().build(stage.solid)!);
    const { x, z } = faire.at(MAYPOLE.a, MAYPOLE.l);
    this.ribbons.position.set(x, ground(x, z), z);
    stage.group.add(this.joust.group, this.volley.mesh, this.ribbons);
  }

  private buildCastle(signs: Kit, cloth: Cloth) {
    const { stage } = this;
    const { faire, dusk } = stage.o;
    const [k, round, cones] = [new Kit(), new Kit(), new Kit()];
    const lit = dusk ? new Kit() : k;
    const { x, z } = faire.at(CRAG.a, CRAG.l);
    const all = [...new Set([k, round, cones, lit, signs])];
    all.forEach((o) => o.push(x, faire.top, z, faire.facing));
    castle({ k, round, cones, lit, signs, cloth }, dusk);
    all.forEach((o) => o.pop());
    stage.put(k.build(stage.closed));
    stage.put(round.build(cladRound('stone')));
    stage.put(cones.build(cladRound('slate')));
    if (dusk) stage.putLights(lit.build(stage.glow));
  }

  /** All that stands on the meadow, a stretch of it at a time. */
  private *buildFaire(signs: Kit, cloth: Cloth): Steps {
    const { dusk } = this.stage.o;
    const rand = rng(4201);
    const cloths = canvas(dusk);
    const stretch = (mid: number, draw: (o: FaireKits, put: Put) => void) => this.stretch(mid, { signs, cloth }, cloths, draw);
    const stalls = (o: FaireKits, put: Put, from: number, to: number) => {
      for (const { of, a, l, way } of STANDS) if (a > from && a < to) put(a, l, way, () => stall(o, STALLS[of], dusk, rand));
    };
    // the jousters' camp, and the way in
    stretch(-10, (o, put) => {
      if (this.camp) paddock(o, this.camp, put, this.spot, rng(5113));
      put(MEADOW.from + 3, 9.5, -Math.PI / 2 + 0.3, () => board(o, dusk));
      put(SHOP.a, SHOP.l, SHOP.way, () => giftShop(o, dusk));
      put(ARCH.a, ARCH.l, -Math.PI / 2, () => arch(o));
      // torches along the way up to the castle
      WAY_UP.slice(0, -1).forEach(([a, l], i) => {
        const [b, m] = WAY_UP[i + 1];
        const long = Math.hypot(b - a, m - l);
        const n = Math.max(1, Math.round(long / 14));
        for (let j = 0; j < n; j++) put(a + ((b - a) * (j + 0.5)) / n + ((m - l) / long) * 1.9, l + ((m - l) * (j + 0.5)) / n - ((b - a) / long) * 1.9, 0, () => torch(o.k, 1.75));
      });
    });
    yield;
    // the lists, and the market behind them
    stretch((LISTS.from + LISTS.to) / 2, (o, put) => {
      lists(o, put, this.spot, dusk);
      stalls(o, put, ARCH.a, LISTS.to);
      put(FORTUNES.a, FORTUNES.l, FORTUNES.way, () => {
        tent(o, { r: 2, wall: 2.1, roof: 2.7, stripes: [PAINTS.purple, PAINTS.gold] });
        const kits = [...new Set([o.fine, o.lit, signs])];
        kits.forEach((kit) => kit.push(0.2, 0, 3.9, 0));
        fortunes(o, dusk);
        kits.forEach((kit) => kit.pop());
      });
    });
    yield;
    // the green, and the archers
    stretch((LISTS.to + MEADOW.to) / 2, (o, put) => {
      green(o, put, this.spot, dusk);
      stalls(o, put, LISTS.to, MEADOW.to);
    });
  }

  /** where something stands that's this far along, and to the left */
  private spot = (a: number, l: number) => {
    const { faire, ground } = this.stage.o;
    const { x, z } = faire.at(a, l);
    return new THREE.Vector3(x, ground(x, z), z);
  };

  /** Part of the meadow, about `mid` along it, in meshes of its own: what the rider has passed is behind them, and isn't drawn. */
  private stretch(mid: number, { signs, cloth }: Pick<FaireKits, 'signs' | 'cloth'>, cloths: THREE.Material, draw: (o: FaireKits, put: Put) => void) {
    const { stage } = this;
    const { faire, dusk } = stage.o;
    const [k, c, fine, crop] = [new Kit(), new Kit(), new Kit(), new Pumpkins()];
    const lit = dusk ? new Kit() : k;
    const all = [...new Set([k, c, fine, lit, signs])];
    draw({ k, c, fine, crop, lit, signs, cloth }, (a, l, way, put) => {
      const { x, y, z } = this.spot(a, l);
      all.forEach((kit) => kit.push(x, y, z, faire.facing + way));
      put();
      all.forEach((kit) => kit.pop());
    });
    stage.put(k.build(stage.closed));
    stage.put(c.build(cloths));
    const goods = fine.build(stage.closed);
    stage.put(goods, { casts: false, within: { ...faire.at(mid, MEADOW.near), m: FINE_M } });
    if (goods) this.tiny.push(goods);
    stage.put(crop.build(this.skins), { within: { ...faire.at(mid, MEADOW.near), m: FINE_M } });
    if (dusk) stage.putLights(lit.build(stage.glow));
  }

  /** The earth that's trodden bare, and the sand where the knights ride. */
  private buildGround() {
    const { stage } = this;
    const { faire, grid, dusk, low, ground, route } = stage.o;
    const slope = slopeOn(grid);
    const [earth, sand] = [wornEarth(LOOK[route.land][dusk ? 'dusk' : 'day'].earth), wornEarth(SAND)];
    const trodden = [...troddenOn(faire), ...(this.camp ? paddockGround(faire, this.camp) : [])];
    for (const [worn, mat] of [...trodden.map((w) => [w, earth] as const), [sandOn(faire), sand] as const]) stage.group.add(wornPatch(worn, mat, ground, slope, !low));
  }

  get group() {
    return this.stage.group;
  }

  /** The rider is `d` along the road, going at `v`, and at (x, z). */
  update(dt: number, time: number, d: number, v: number, x: number, z: number) {
    const { stage } = this;
    stage.update(time, x, z);
    const { faire } = stage.o;
    const near = Math.abs(d - faire.d - CRAG.a) < LIVELY_M;
    this.joust.group.visible = this.volley.mesh.visible = this.ribbons.visible = near;
    if (!near) return;
    this.joust.update(dt, d - faire.d, v);
    this.volley.update(time);
    this.ribbons.rotation.y = danceTurn(time);
  }

  /** drop to cheaper rendering, mid-ride */
  setLow() {
    this.stage.setLow();
  }

  dispose() {
    this.stage.dispose();
  }
}
