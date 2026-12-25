/**
 * Emberpeak's own scenery, on the land land.ts lays out: the switchbacks' walls and signs, the gorge with its bridge and
 * waterfall, the huts and ibex above the trees, and the ski village at the top.
 */
import { RoadBridges } from '../roadBridges';
import { Stage } from '../stage';
import type { Steps } from '../steps';
import { buildClimbBoards } from './boards';
import { buildGorge } from './gorge';
import { buildHeights } from './heights';
import { buildPaths } from './paths';
import { buildSlopes } from './slopes';
import { buildSnowbanks } from './snow';
import type { EmberStage } from './stage';
import { buildSwitchbacks } from './switchbacks';
import { buildVillage } from './village';

export class EmberScene {
  private stage: EmberStage;
  private bridges: RoadBridges;
  /** what moves, by the time in seconds and where the rider is */
  private moving: ((time: number, x: number, z: number) => void)[] = [];

  constructor(o: EmberStage['o']) {
    this.stage = new Stage(o);
    this.bridges = new RoadBridges(o);
  }

  /** Everything on the stage, a part at a time. */
  *build(): Steps {
    const parts: ((s: EmberStage) => void | ((time: number, x: number, z: number) => void))[] = [buildSwitchbacks, buildClimbBoards, (s) => buildGorge(s, this.bridges), buildHeights, buildVillage, buildSlopes, buildSnowbanks, buildPaths];
    for (const part of parts) {
      yield;
      const move = part(this.stage);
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
