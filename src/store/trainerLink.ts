/** Tells the trainer what to do: hold a wattage, or feel like the road in the current virtual gear. */
import type { TrainerCommand } from '../game/challengeEngine';
import { simGrade } from '../game/gears';
import { routeAt } from '../game/routes';
import { routeOf } from '../game/world/trip';
import type { GetState, SetState } from './slice';

/** re-send the gear's grade at most this often as speed changes */
const GRADE_REFRESH_MS = 1000;

export function createTrainerLink(set: SetState, get: GetState) {
  /** what the trainer was last told, and when the grade was last sent */
  let mode: TrainerCommand['type'] = 'free';
  let lastGrade: number | null = null;
  let lastGradeAt = 0;

  /**
   * Free ride: send the grade that makes the trainer feel like the current virtual gear at the current speed.
   * Called on shifts (`force`) and on every reading, throttled, since the right grade changes with speed.
   */
  const followRoad = (force = false) => {
    const { trainer, sample, gear, ride, profile } = get();
    if (!trainer || mode !== 'free') return;
    // On a route, the road's gradient (softened by Climb feel) comes through the gear; off a ride, the road is flat.
    const road = ride ? routeAt(routeOf(ride), ride.routeD).grade : 0;
    const grade = simGrade(gear, sample?.speedKph ?? 0, road, profile.settings.climbFeel);
    const now = Date.now();
    if (!force && (grade === lastGrade || now - lastGradeAt < GRADE_REFRESH_MS)) return;
    lastGrade = grade;
    lastGradeAt = now;
    trainer.setFreeRide(grade).catch((e) => console.warn('Trainer command failed', 'free', e));
  };

  const send = (cmds: TrainerCommand[]) => {
    const { trainer } = get();
    if (!trainer) return;
    for (const c of cmds) {
      mode = c.type;
      set({ shifting: c.type === 'free' && !!trainer.capabilities.simulation });
      if (c.type === 'free') followRoad(true);
      else trainer.setErgPower(c.watts).catch((e) => console.warn('Trainer command failed', c, e));
    }
  };

  return {
    send,
    followRoad,
    /** can the virtual gear set this trainer's resistance now? */
    canShift: () => mode === 'free' && !!get().trainer?.capabilities.simulation,
  };
}
export type TrainerLink = ReturnType<typeof createTrainerLink>;
