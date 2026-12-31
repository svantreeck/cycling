import { useState } from 'react';
import { GOALS } from '../game/coach';
import { useGame } from '../store/gameStore';
import { ChallengeBoard } from './ChallengeBoard';
import { ComingUp } from './ComingUp';
import { PlanSetup } from './PlanSetup';
import { RideLog } from './RideLog';
import { Segmented } from './Segmented';
import { StatsPanel } from './StatsPanel';
import { WeekCard } from './WeekCard';

const TABS = [
  { value: 'workouts', label: 'Workouts' },
  { value: 'plan', label: 'Plan & fitness' },
  { value: 'rides', label: 'Rides' },
] as const;

/** Workouts to pick from, the plan they're part of and the fitness they build, and the rides so far. */
export function TrainScreen() {
  const tab = useGame((s) => s.tabs.challenges);
  const openTab = useGame((s) => s.openTab);
  return (
    <div className="train">
      <Segmented label="Train sections" value={tab} options={[...TABS]} onPick={(t) => openTab('challenges', t)} />
      {tab === 'workouts' && <ChallengeBoard />}
      {tab === 'plan' && <Plan />}
      {tab === 'rides' && <RideLog />}
    </div>
  );
}

function Plan() {
  const profile = useGame((s) => s.profile);
  const [editingPlan, setEditingPlan] = useState(false);
  return (
    <>
      <WeekCard />
      <ComingUp />
      <div className="card">
        <h3>Training plan</h3>
        <p className="muted small">
          {profile.plan
            ? `${GOALS[profile.plan.goal].name} · ${profile.plan.minutesByDay.filter((m) => m > 0).length} riding days a week`
            : 'No plan yet. The coach uses sensible defaults until you set one.'}
        </p>
        <button className="btn" onClick={() => setEditingPlan(true)}>
          {profile.plan ? 'Edit plan' : 'Set up my plan'}
        </button>
        {editingPlan && <PlanSetup onClose={() => setEditingPlan(false)} />}
      </div>

      <div className="card">
        <h3>Fitness stats</h3>
        <p className="muted small">Every ride adds to the systems it trains, based on your time in each power zone. Stats never go down.</p>
        <StatsPanel />
      </div>
    </>
  );
}
