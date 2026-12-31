import { useState } from 'react';
import { useGame, type Tabs } from '../../store/gameStore';
import { PageTabs } from '../shell/Shell';
import { Achievements } from './Achievements';
import './garage.css';
import { Levels } from './Levels';
import { FITTING, Looks } from './Looks';

const TABS: [Tabs['garage'], string][] = [
  ['looks', 'Looks'],
  ['levels', 'Levels and speed'],
  ['achievements', 'Achievements'],
];

/** The rider and bike: how they look, what makes the bike fast and the titles along the way, and what else there is to earn. */
export function Garage() {
  const tab = useGame((s) => s.tabs.garage);
  const openTab = useGame((s) => s.openTab);
  // what's being tried on stays on while they look at the other parts
  const [fitting, setFitting] = useState(FITTING);
  return (
    <main className="page garage-page" data-tab={tab}>
      <PageTabs label="Parts of the garage" tab={tab} tabs={TABS} onPick={(t) => openTab('garage', t)} />
      {tab === 'looks' && <Looks fitting={fitting} onFitting={(change) => setFitting({ ...fitting, ...change })} />}
      {tab === 'levels' && <Levels />}
      {tab === 'achievements' && <Achievements />}
    </main>
  );
}
