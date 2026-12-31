/**
 * The lake route's own scenery, on the land land.ts lays out: the lake with its boats, the falls and their bridge, the
 * zigzag's walls, the harbor town with its square, the beach, and the boathouses along the shore.
 */
import { RoadBridges } from '../roadBridges';
import { buildBeach } from './beach';
import { buildBoathouses } from './boathouses';
import { buildWaterPark } from './waterPark';
import { buildBoats } from './boats';
import { buildCliffs, buildFalls, buildWater } from './falls';
import { buildCrossings } from './crossings';
import { buildFootbridge } from './footbridge';
import { buildHarbor } from './harbor';
import { buildSquare } from './square';
import { buildStreetLife } from './streetLife';
import { partOf, type Steps } from '../steps';
import { Stage, type StageOpts } from '../stage';
import { buildTown } from './town';
import { buildZigzag } from './zigzag';

export class LakeScene {
  private stage: Stage;
  private bridges: RoadBridges;
  private fall?: (time: number) => void;

  constructor(o: StageOpts) {
    this.stage = new Stage(o);
    this.bridges = new RoadBridges(o);
  }

  /** Everything on the stage, a part at a time. */
  *build(): Steps {
    yield* buildWater(this.stage, this.bridges);
    this.fall = buildFalls(this.stage);
    for (const part of [buildCliffs, buildZigzag, buildTown, buildSquare, buildStreetLife, buildBeach, buildCrossings, buildFootbridge, buildHarbor, buildBoats, (s: Stage) => buildBoathouses(s, s.o.boathouses), (s: Stage) => s.o.waterPark && buildWaterPark(s, s.o.waterPark)]) {
      yield;
      yield* partOf(part(this.stage));
    }
  }

  get group() {
    return this.stage.group;
  }

  /** `x`, `z` is where the rider is */
  update(time: number, x: number, z: number) {
    this.stage.update(time, x, z);
    this.fall?.(time);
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
