/** Willow Valley's balloon festival, on the land land.ts lays out. */
import { canvas } from '../cloth';
import { Kit } from '../kit';
import { LOOK } from '../looks';
import { slopeOn } from '../slopes';
import { Stage, type StageBase } from '../stage';
import type { Steps } from '../steps';
import type { TerrainGrid } from '../terrain';
import { wornEarth, wornPatch, type Worn } from '../worn';
import { Fleet } from './fleet';
import { grounds, type FiestaKits, type Put } from './grounds';
import { ARCH, FILLING, LAUNCH, LINE, STANDING, TETHERED, VAN, type Fiesta } from './land';
import { peopleAt } from './people';
import { signSheet } from './signs';

export interface FiestaOpts extends StageBase {
  fiesta: Fiesta;
  grid: TerrainGrid;
}
/** small things aren't drawn from further than this (m) */
const FINE_M = 260;

export class FiestaScene {
  private stage: Stage<FiestaOpts>;
  private fleet?: Fleet;

  constructor(o: FiestaOpts) {
    this.stage = new Stage(o);
  }

  /** Everything on the stage, a part at a time. */
  *build(): Steps {
    const { stage } = this;
    const { fiesta, dusk, ground } = stage.o;
    const [k, c, fine, signs] = [new Kit(), new Kit(), new Kit(), new Kit()];
    const lit = dusk ? new Kit() : fine;
    const kits: FiestaKits = { k, c, fine, lit, signs };
    const all = [...new Set(Object.values(kits))];
    const put: Put = (a, l, way, draw) => {
      const { x, z } = fiesta.at(a, l);
      all.forEach((kit) => kit.push(x, ground(x, z), z, fiesta.turn(way)));
      draw();
      all.forEach((kit) => kit.pop());
    };
    grounds(kits, fiesta, ground, put, dusk);
    const middle = { ...fiesta.at(75, 25), m: FINE_M };
    stage.put(k.build(stage.closed));
    stage.put(c.build(canvas(dusk)));
    stage.put(fine.build(stage.closed), { casts: false, within: middle });
    if (dusk) stage.putLights(lit.build(stage.glow));
    const { map, mat } = signSheet();
    stage.keep(map);
    stage.put(signs.build(mat), { casts: false });
    yield;
    this.fleet = new Fleet(stage as unknown as Stage<StageBase>, fiesta);
    yield;
    this.buildGround();
    stage.people(peopleAt(fiesta, ground), 97);
  }

  /** Where the grass is worn: the way in, along the line and the stalls, and round the baskets. */
  private buildGround() {
    const { stage } = this;
    const { fiesta, grid, dusk, low, ground, route } = stage.o;
    const slope = slopeOn(grid);
    const earth = wornEarth(LOOK[route.land][dusk ? 'dusk' : 'day'].earth);
    const at = (a: number, l: number) => fiesta.at(a, l);
    const worn: Worn[] = [
      { rounds: [{ ...at(ARCH.a, 27), r: 2.6 }], ways: [{ from: at(ARCH.a, 5), to: at(ARCH.a, 27), half: 1.3 }, { from: at(ARCH.a, 25), to: at(110, 25), half: 1.2 }, { from: at(ARCH.a, 27), to: at(44, 30.5), half: 0.8 }] },
      { rounds: [], ways: [{ from: at(72, 15.6), to: at(VAN.a + 4, 15.6), half: 1 }] },
      { rounds: [], ways: [{ from: at((LINE.gate[0] + LINE.gate[1]) / 2, 26), to: at(LAUNCH.a - 2, LAUNCH.l - 4), half: 0.9 }] },
      ...[...STANDING, ...TETHERED, LAUNCH, FILLING].map(({ a, l }): Worn => ({ rounds: [{ ...at(a, l), r: 2.6 }] })),
    ];
    for (const w of worn) stage.group.add(wornPatch(w, earth, ground, slope, !low));
  }

  get group() {
    return this.stage.group;
  }

  update(dt: number, time: number, _d: number, _v: number, x: number, z: number) {
    this.stage.update(time, x, z);
    this.fleet?.update(dt, time, this.stage.o.fiesta, x, z);
  }

  /** drop to cheaper rendering, mid-ride */
  setLow() {
    this.stage.setLow();
  }

  dispose() {
    this.stage.dispose();
  }
}
