/** Settings: the rider, how rides feel and look, their devices, and their saved data. Only what's picked is explained. */
import type { ComponentType } from 'react';
import { useGame, type Tabs } from '../../store/gameStore';
import { useLook } from '../../store/useLook';
import { DeviceRows } from '../devices/DeviceRows';
import { StartPicture } from '../home/StartPicture';
import { PageTabs } from '../shell/Shell';
import { About } from './About';
import { SavedData } from './SavedData';
import { PictureRows, RiderRows, RidingRows } from './groups';
import './settings.css';

type Group = Tabs['settings'];
const GROUPS: [Group, string][] = [
  ['rider', 'Rider'],
  ['riding', 'Riding'],
  ['picture', 'Picture'],
  ['devices', 'Devices'],
  ['data', 'Data'],
  ['about', 'About'],
];
const ROWS: Record<Group, ComponentType> = { rider: RiderRows, riding: RidingRows, picture: PictureRows, devices: DeviceRows, data: SavedData, about: About };

export function SettingsPage() {
  const group = useGame((s) => s.tabs.settings);
  const start = useGame((s) => s.tripStart);
  const sky = useGame((s) => s.profile.settings.sky);
  const { openTab } = useGame.getState();
  const look = useLook();
  const Rows = ROWS[group];
  return (
    <main className="page settings">
      {/* the sky changes right there */}
      <div className="set-view">
        <StartPicture start={start} sky={sky} look={look} mood="neutral" phase={null} onRider={() => openTab('garage', 'looks')} />
      </div>
      <PageTabs label="Groups of settings" tab={group} tabs={GROUPS} onPick={(g) => openTab('settings', g)} />
      <div key={group} className="set-panel">
        <Rows />
      </div>
    </main>
  );
}
