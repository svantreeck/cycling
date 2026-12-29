import type { Stage, StageBase } from '../stage';
import type { EmberLand } from './land';
import type { DoorPath } from '../pathPlan';

/** what the parts of the mountain's scenery are built with */
export type EmberStage = Stage<StageBase & { ember: EmberLand; paths: DoorPath[]; /** is there snow at this height? */ snowy: (y: number) => boolean }>;
