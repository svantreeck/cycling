/** Willow Valley's stone circle, on the land land.ts lays out: the stones, the burial mounds behind them, and those who have come to see them. */
import * as THREE from 'three/webgpu';
import { sheep } from '../animals';
import { cladRound } from '../coverings';
import { torch } from '../faire/props';
import { BLOB, BOX, Kit, SLAB } from '../kit';
import { LANTERN } from '../lights';
import { LOOK } from '../looks';
import { parkedBike } from '../parkedBike';
import { gable } from '../roofs';
import { picture, write } from '../signs';
import { slopeOn } from '../slopes';
import { Stage, type StageBase } from '../stage';
import type { Steps } from '../steps';
import type { TerrainGrid } from '../terrain';
import { wornEarth, wornShape, type Worn } from '../worn';
import { AVENUE, RING, type Henge } from './land';
import { BOARD, FLOCK, peopleAt, WALK } from './people';
import { avenue, circle, doors, sarsen, tombs, type Put } from './stones';

export interface HengeOpts extends StageBase {
  henge: Henge;
  grid: TerrainGrid;
}

/** fires stand in the gaps of the horseshoe, by how far round from its open side, and along the avenue, so far out and to its right (m) */
const FIRES = { r: 6.5, turns: [1.69, -1.69, 2.655, -2.655] };
const TORCHES: [far: number, right: number][] = [[AVENUE.from + 5.5, 2.1], [AVENUE.from + 16.5, -2.1], [AVENUE.to, 2.1]];
/** sheep are so many times 1 m high */
const SHEEP = 1.15;
const OAK = '#6b4c34';

export class HengeScene {
  private stage: Stage<HengeOpts>;

  constructor(o: HengeOpts) {
    this.stage = new Stage(o);
  }

  /** Everything on the stage, a part at a time. */
  *build(): Steps {
    const { stage } = this;
    const { henge, dusk, ground } = stage.o;
    const [stones, k, dark] = [new Kit(), new Kit(), new Kit()];
    const lit = dusk ? new Kit() : k;
    const all = [...new Set([stones, k, dark, lit])];
    const put: Put = (a, l, way, draw) => {
      const { x, z } = henge.at(a, l);
      all.forEach((kit) => kit.push(x, ground(x, z), z, henge.turn(way)));
      draw();
      all.forEach((kit) => kit.pop());
    };
    circle(stones, henge, put);
    avenue(henge, AVENUE).forEach(({ a, l, h }, i) => put(a, l, 0.9 + i, () => stones.add(sarsen([0.85, h + 0.4, 0.6], 200 + i, { taper: 0.25 }), i % 3 ? '#cfc7b7' : '#bdb6a8', { y: -0.4 })));
    yield;
    tombs(stones, dark, put);
    for (const turn of FIRES.turns) {
      const { a, l } = henge.out(Math.cos(turn) * FIRES.r, Math.sin(turn) * FIRES.r);
      put(a, l, 0, () => torch(k, lit, 1.5, dusk));
    }
    for (const [far, right] of TORCHES) {
      const { a, l } = henge.out(far, right);
      put(a, l, 0, () => torch(k, lit, 1.4, dusk));
    }
    // candles burn in the way into each mound
    for (const { a, l, way } of doors)
      put(a, l, way, () => {
        for (const [x, z, h] of [[-0.45, 0.35, 0.3], [-0.25, 0.6, 0.2], [0.4, 0.4, 0.34], [0.2, 0.7, 0.16]]) {
          k.add(BOX, '#efe6cf', { x, z, sx: 0.09, sy: h, sz: 0.09 });
          lit.add(BLOB, dusk ? '#ffcf6b' : '#f1e3b8', { x, y: h + 0.08, z, sx: 0.07, sy: 0.14, sz: 0.07 });
        }
        if (dusk) lit.lamp(0, 0.7, 0.4, LANTERN);
      });
    for (const [a, l, way, pose] of FLOCK)
      put(a, l, way, () => {
        k.push(0, 0, 0, 0, 0, SHEEP);
        sheep(k, pose, '#3a332f');
        k.pop();
      });
    put(BOARD.a, BOARD.l, BOARD.way, () => this.board(k, lit));
    // and the bikes of those who came on one
    ['#2f6f8f', '#c8553d', '#e0b34c'].forEach((color, i) => put(BOARD.a - 0.4 + i * 0.55, BOARD.l + 3 + i * 0.7, BOARD.way + 1.2, () => parkedBike(k, 0, 0, 0, 0.2, color)));
    stage.put(stones.build(cladRound('rock')));
    stage.put(k.build(stage.closed));
    stage.put(dark.build(stage.closed), { casts: false });
    if (dusk) stage.putLights(lit.build(stage.glow));
    yield;
    this.buildGround();
    stage.people(peopleAt(henge, ground), 83);
  }

  /** What it's called, on a board with a little roof. */
  private board(k: Kit, lit: Kit) {
    const { stage } = this;
    const [w, h] = [3.1, 1.75];
    for (const e of [-1, 1]) k.add(BOX, OAK, { x: e * (w / 2 + 0.16), y: -0.8, sx: 0.22, sy: 3.75, sz: 0.22 });
    k.add(SLAB, OAK, { y: 1.75, z: -0.05, sx: w + 0.2, sy: h + 0.2, sz: 0.1 });
    gable(k, { of: 'thatch', color: '#b99a5f' }, { w: w + 0.7, d: 0.9, h: 0.5, y: 2.85, over: 0.18, eaves: 0.18 });
    const map = picture(512, 290, (g) => {
      const [W, H] = [512, 290];
      g.fillStyle = '#3f3024';
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#d9c79c';
      g.lineWidth = 5;
      g.strokeRect(13, 13, W - 26, H - 26);
      // the ring as it was, from above
      const [cx, cy, r] = [92, 146, 50];
      g.fillStyle = '#d9c79c';
      for (let i = 0; i < 16; i++) {
        g.save();
        g.translate(cx + Math.cos((i / 16) * Math.PI * 2) * r, cy + Math.sin((i / 16) * Math.PI * 2) * r);
        g.rotate((i / 16) * Math.PI * 2);
        g.fillRect(-4, -7, 8, 14);
        g.restore();
      }
      for (const t of [-1.9, -0.95, 0, 0.95, 1.9]) {
        g.save();
        g.translate(cx + Math.cos(t) * 25, cy + Math.sin(t) * 25);
        g.rotate(t);
        g.fillRect(-4, -10, 8, 20);
        g.restore();
      }
      write(g, 'WILLOW', 330, 84, 62, 300, 800, '#f4ead0');
      write(g, 'HENGE', 330, 148, 62, 300, 800, '#f4ead0');
      write(g, 'about 2500 BC', 330, 202, 27, 300, 600, '#d9c79c');
      write(g, 'please don’t climb the stones', 330, 240, 22, 300, 500, '#d9c79c');
    });
    stage.keep(map);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: stage.o.dusk ? 0.45 : 0.15 }));
    k.frame.decompose(sheet.position, sheet.quaternion, sheet.scale);
    sheet.position.add(new THREE.Vector3(0, 1.75, 0.01).applyQuaternion(sheet.quaternion));
    stage.put(sheet, { casts: false });
    lit.add(BOX, stage.o.dusk ? '#ffcf6b' : '#f1e3b8', { x: w / 2 + 0.34, y: 2.05, z: 0.1, sx: 0.18, sy: 0.26, sz: 0.18 });
    if (stage.o.dusk) lit.lamp(w / 2 + 0.2, 2.1, 0.5, LANTERN);
  }

  /** The earth that's bare: up the avenue, round the stones, and where the druids go round the altar. */
  private buildGround() {
    const { stage } = this;
    const { henge, grid, dusk, low, ground, route } = stage.o;
    const slope = slopeOn(grid);
    const earth = wornEarth(LOOK[route.land][dusk ? 'dusk' : 'day'].earth);
    const at = (far: number, right = 0) => {
      const { a, l } = henge.out(far, right);
      return henge.at(a, l);
    };
    const round = (r: number, n: number, half: number) =>
      Array.from({ length: n }, (_, i) => {
        const [from, to] = [i, i + 1].map((j) => at(Math.cos((j / n) * Math.PI * 2) * r, Math.sin((j / n) * Math.PI * 2) * r));
        return { from, to, half };
      });
    const worn: Worn[] = [
      { rounds: [{ ...at(14.8), r: 1.8 }], ways: [{ from: at(91), to: at(6), half: 0.95 }] },
      // from the board, too
      { rounds: [{ ...henge.at(BOARD.a + 3, BOARD.l - 0.4), r: 2 }], ways: [{ from: henge.at(BOARD.a + 3, 4.6), to: henge.at(RING.a - 8.4, RING.l - 13.3), half: 0.8 }] },
      { rounds: [], ways: [...round(RING.r + 3.3, 26, 0.55), ...round(WALK.r, 14, 0.6)] },
    ];
    for (const w of worn) {
      const mesh = new THREE.Mesh(wornShape(w, ground, slope), earth);
      mesh.receiveShadow = !low;
      // before anything else that's seen through
      mesh.renderOrder = -2;
      stage.group.add(mesh);
    }
  }

  get group() {
    return this.stage.group;
  }

  update(_dt: number, time: number, _d: number, _v: number, x: number, z: number) {
    this.stage.update(time, x, z);
  }

  /** drop to cheaper rendering, mid-ride */
  setLow() {
    this.stage.setLow();
  }

  dispose() {
    this.stage.dispose();
  }
}
