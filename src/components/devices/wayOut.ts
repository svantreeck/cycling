/** The big button of the Devices window: on to the ride that's been waiting for a trainer, or back to where you came from. */
import { challengeById } from '../../game/challenges';
import type { GameState } from '../../store/gameStore';
import type { Go } from '../home/offers';
import { BACK_TO } from '../shell/backTo';

export function wayOut({ rideWaiting: waiting, conn, screen }: Pick<GameState, 'rideWaiting' | 'conn' | 'screen'>, riding: boolean): Go {
  const back: Go = riding ? { big: 'Back', small: 'to your ride', does: 'back' } : { big: 'Done', small: BACK_TO[screen], does: 'back' };
  if (!waiting) return back;
  const workout = waiting.workoutId && challengeById(waiting.workoutId)?.name;
  // a free ride that has lost its trainer
  if (riding && !workout) return conn === 'connected' ? back : { ...back, quiet: true };
  const what = workout || 'your free ride';
  if (conn === 'connected') return { big: 'Start', small: what, does: 'start' };
  if (conn === 'connecting') return { big: 'Connecting', small: `for ${what}`, does: 'connect', busy: true };
  return { big: 'Not now', small: `${what} needs a trainer`, does: 'back', quiet: true };
}
