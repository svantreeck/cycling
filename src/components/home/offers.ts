/** The big block with a ride in it, and the button that starts it: what they say on Home and in Train. */
import { isTest, timeText, type Challenge, type Step } from '../../game/challenges';
import { worth } from '../../game/rewards';
import { STARTS, type StartId } from '../../game/world/trip';
import type { ConnStatus } from '../../store/deviceSlice';
import type { Profile } from '../../store/persistence';

/** What the big block says about a ride. */
export interface Offer {
  title: string;
  facts: string[];
  why: string;
  /** a workout, as bars */
  steps?: readonly Step[];
  /** or the hills there are to a loop */
  round?: StartId;
  /** good news, in white */
  news?: boolean;
}

export const plus = (xp: number) => `+${xp.toLocaleString('en-US')} XP`;

/** A workout in the big block. `bonus`: it's today's ride, and pays more. */
export function workoutOffer(w: Challenge, why: string, { completed }: Pick<Profile, 'completed'>, bonus = false): Offer {
  const xp = plus(worth(w, { previousCompletions: completed[w.id]?.count, isBonus: bonus }));
  return {
    title: w.name,
    // a test ends when you do, so it has no set training load
    facts: [timeText(w), ...(isTest(w) ? [] : [`${w.workout.tss} TSS`]), bonus ? `${xp} today` : xp],
    why,
    steps: w.steps,
  };
}

/** What the big button says, and what it does. */
export interface Go {
  big: string;
  small: string;
  /** `start`: the ride. `connect`: the trainer from last time. `devices`: any trainer. `back`: to the ride that's on */
  does: 'start' | 'connect' | 'devices' | 'back';
  /** not the thing to do */
  quiet?: boolean;
  /** it's being done */
  busy?: boolean;
}

export interface Bike {
  conn: ConnStatus;
  /** the trainer that's connected, or was last time */
  name?: string;
  /** there's Bluetooth to connect it with */
  bluetooth: boolean;
  /** what an automatic reconnect is waiting for */
  looking?: string;
}

export interface Wanted {
  /** null: a ride without one */
  workout: Challenge | null;
  start: StartId;
  /** there's no need to ride today: a day off, or a day that's done */
  anyway?: boolean;
}

export function goFor({ workout, start, anyway }: Wanted, bike: Bike, ride: 'free' | 'workout' | null): Go {
  if (ride) return ride === 'free' && workout ? { big: 'Start', small: 'in this ride', does: 'start' } : { big: 'Back', small: 'to your ride', does: 'back' };
  const { conn, name, bluetooth, looking } = bike;
  // without a trainer it's the Devices window that goes on to start it
  if (anyway && workout) return { big: 'Ride', small: workout.id === 'wk-recovery-30' ? 'anyway, 30 easy minutes' : `anyway: ${workout.name}`, does: conn === 'connected' ? 'start' : 'devices', quiet: true };
  if (conn === 'connected') return { big: 'Start', small: `from ${STARTS[start].name}`, does: 'start' };
  if (conn === 'connecting') return { big: 'Connecting', small: name ?? 'your trainer', does: 'connect', busy: true };
  if (looking) return { big: 'Connect', small: looking, does: 'connect' };
  if (conn === 'lost') return { big: 'Reconnect', small: name ?? 'your trainer', does: 'connect' };
  return name && bluetooth ? { big: 'Connect', small: `${name}, to start`, does: 'connect' } : { big: 'Connect', small: 'a trainer, to start', does: 'devices' };
}
