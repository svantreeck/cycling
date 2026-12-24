import type { Stage, StageBase } from '../stage';
import type { EmberLand } from './land';

/** what the parts of the mountain's scenery are built with */
export type EmberStage = Stage<StageBase & { ember: EmberLand }>;
