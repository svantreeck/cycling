import { useEffect, useState } from 'react';
import { GEAR_COUNT } from '../../game/gears';
import { ERG_STEP_W } from '../../store/controlSlice';
import { useGame, type GameState } from '../../store/gameStore';
import { turnNow } from '../../store/rideSlice';
import { Hints, type Hint, type Riding } from './hints';

/** Something else has the rider's attention, or there's nothing to press for. */
const busy = (s: GameState, now: number) =>
  !s.ride || !s.sample || s.held || s.ride.paused || s.runSnap?.manualPause || (!!s.popup && !s.popup.seen) || !!s.menu || !!s.workoutMap || !!s.outcome || s.devicesOpen || s.celebrations.length > 0 || !!turnNow(s, now);

/** What the trainer holds, if it does and the rider may change it. */
const heldWatts = ({ run, runSnap, freeErg }: GameState) => (run ? (run.adjustable && run.ergActive ? (runSnap?.targetWatts ?? null) : null) : freeErg.on ? freeErg.watts : null);

/** When a press of + or B would help now, that. */
export function useHint(click: boolean): Hint | null {
  const [hint, setHint] = useState<Hint | null>(null);
  useEffect(() => {
    const hints = new Hints(ERG_STEP_W);
    /** what the rider has chosen, and since when: a change needs a moment to be felt */
    let chosen = '';
    let since = 0;
    const look = (s: GameState) => {
      const now = Date.now();
      const target = heldWatts(s);
      const choice = `${target} ${s.gear}`;
      if (choice !== chosen) {
        [chosen, since] = [choice, now];
        hints.hush();
      }
      if (busy(s, now)) {
        hints.hush();
        return setHint(null);
      }
      const { power, cadence, noCadence } = s.sample!;
      const riding: Riding = {
        rpm: noCadence ? null : cadence,
        watts: power,
        ftp: s.run?.ftp ?? s.profile.ftp,
        // with a Click a shift is a press away, and it's only felt where the trainer follows it
        gear: click && s.shifting && target == null ? s.gear : null,
        most: GEAR_COUNT,
        target,
        since: Math.min((now - since) / 1000, s.runSnap && s.run ? s.runSnap.stepElapsedSec : Infinity),
        everyStep: !!s.run,
      };
      setHint(hints.update(riding, now));
    };
    return useGame.subscribe(look);
  }, [click]);
  return hint;
}
