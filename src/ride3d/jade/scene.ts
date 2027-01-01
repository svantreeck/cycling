/** Jadewater's own scenery, on the land land.ts lays out. */
import { RoadBridges } from '../roadBridges';
import { Stage } from '../stage';
import { partOf, type Steps } from '../steps';
import { buildBoats } from './boats';
import { buildCamp, buildWatchers } from './camp';
import { buildPaddies, buildTeaHouse } from './fields';
import { buildCarpGarden, buildCranes, buildLanternRoad, buildRiders, buildSpring, buildStreamers } from './gardens';
import { buildPalace } from './palace';
import { buildPandas } from './pandas';
import { buildParade } from './parade';
import type { JadeStage, Move } from './stage';
import { buildStreet } from './street';
import { buildGates, buildTemple } from './temple';
import { buildTorrent } from './torrent';
import { buildWater } from './water';

export class JadeScene {
  private stage: JadeStage;
  private bridges: RoadBridges;
  private moving: Move[] = [];

  constructor(o: JadeStage['o']) {
    this.stage = new Stage(o);
    this.bridges = new RoadBridges(o);
  }

  /** Everything on the stage, a part at a time. */
  *build(): Steps {
    const parts: ((s: JadeStage) => void | Move | Steps<void | Move>)[] = [(s) => buildWater(s, this.bridges), buildTorrent, buildStreet, buildParade, buildPandas, buildGates, buildTemple, buildCamp, buildWatchers, buildPaddies, buildBoats, buildPalace, buildTeaHouse, buildRiders, buildCarpGarden, buildStreamers, buildSpring, buildCranes, buildLanternRoad];
    for (const part of parts) {
      yield;
      const move = yield* partOf<void | Move>(part(this.stage));
      if (move) this.moving.push(move);
    }
  }

  get group() {
    return this.stage.group;
  }

  /** `x`, `z` is where the rider is */
  update(time: number, x: number, z: number) {
    this.stage.update(time, x, z);
    for (const move of this.moving) move(time, x, z);
  }

  /** drop to cheaper rendering, mid-ride */
  setLow() {
    this.stage.setLow();
  }

  dispose() {
    this.stage.dispose();
    this.bridges.dispose();
  }
}
