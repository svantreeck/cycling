import type { Stage, StageBase } from '../stage';
import type { EmberLand } from './land';
import type { SnowPath } from './pathPlan';

/** what the parts of the mountain's scenery are built with */
export type EmberStage = Stage<StageBase & { ember: EmberLand; paths: SnowPath[] }>;
