/**
 * The lake route's own scenery, on the land land.ts lays out: the lake with its boats, the falls and their bridge, the
 * zigzag's walls, the harbour town with its square, and the beach.
 */
import { RoadBridges } from '../roadBridges';
import { buildBeach } from './beach';
import { buildBoats } from './boats';
import { buildCliffs, buildFalls, buildWater } from './falls';
import { buildSquare } from './square';
import { Stage, type StageOpts } from './stage';
import { buildTown } from './town';
import { buildZigzag } from './zigzag';

export class LakeScene {
  private stage: Stage;
  private bridges: RoadBridges;
  private fall: (time: number) => void;

  constructor(o: StageOpts) {
    this.stage = new Stage(o);
    this.bridges = new RoadBridges(o);
    buildWater(this.stage, this.bridges);
    this.fall = buildFalls(this.stage);
    buildCliffs(this.stage);
    buildZigzag(this.stage);
    buildTown(this.stage);
    buildSquare(this.stage);
    buildBeach(this.stage);
    buildBoats(this.stage);
  }

  get group() {
    return this.stage.group;
  }

  /** `x`, `z` is where the rider is */
  update(time: number, x: number, z: number) {
    this.stage.update(time, x, z);
    this.fall(time);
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
