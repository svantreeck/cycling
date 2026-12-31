import { useGame, type Tabs } from '../../store/gameStore';
import { PageTabs } from '../shell/Shell';
import { PlanPart } from './PlanPart';
import { Rides } from './Rides';
import './train.css';
import { Workouts } from './Workouts';

const TABS: [Tabs['challenges'], string][] = [
  ['workouts', 'Workouts'],
  ['plan', 'Plan and fitness'],
  ['rides', 'Rides'],
];

/** Workouts to pick from, the plan they're part of and the fitness they build, and the rides so far. */
export function Train() {
  const tab = useGame((s) => s.tabs.challenges);
  const openTab = useGame((s) => s.openTab);
  return (
    <main className="page train" data-tab={tab}>
      <PageTabs label="Parts of Train" tab={tab} tabs={TABS} onPick={(t) => openTab('challenges', t)} />
      {tab === 'workouts' && <Workouts />}
      {tab === 'plan' && <PlanPart />}
      {tab === 'rides' && <Rides />}
    </main>
  );
}
