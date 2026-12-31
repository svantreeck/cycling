/** Making the plan, in Train and on the first visit. Every change counts at once. */
import { useState } from 'react';
import { DEFAULT_MINUTES_BY_DAY, type GoalId, type TrainingPlan } from '../../game/coach';
import { useGame } from '../../store/gameStore';

export function usePlan() {
  const plan = useGame((s) => s.profile.plan);
  const updateProfile = useGame((s) => s.updateProfile);
  /** preparing for an event is picked, but not yet which day that is */
  const [undated, setUndated] = useState(false);
  const change = (more: Partial<TrainingPlan>) => {
    // the first thing they pick makes the plan. From then on it keeps its age, which its blocks are counted from
    updateProfile({ plan: { goal: 'fitness', minutesByDay: DEFAULT_MINUTES_BY_DAY, createdAt: Date.now(), ...plan, ...more } });
    setUndated(false);
  };
  return {
    plan,
    undated,
    goal: undated ? ('event' as const) : (plan?.goal ?? null),
    pick: (goal: GoalId) => (goal !== 'event' ? change({ goal, eventDate: undefined }) : setUndated(plan?.goal !== 'event')),
    onDate: (eventDate: string) => change({ goal: 'event', eventDate }),
    onHours: (minutesByDay: number[]) => change({ minutesByDay }),
    remove: () => updateProfile({ plan: undefined }),
  };
}
