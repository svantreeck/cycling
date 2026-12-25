import { useMemo } from 'react';
import { titleFor } from '../game/avatarTiers';
import { roman } from '../game/challenges';
import { trainingLoad, type TrainingLoad } from '../game/coach';
import { useGame } from '../store/gameStore';
import { useLook } from '../store/useLook';
import { Avatar } from './Avatar';
import { ComingUp } from './ComingUp';
import { MockControllerPad, SimControls } from './ConnectPanel';
import type { Mood } from './FlatAvatar';
import { StatsPanel } from './StatsPanel';
import { TodayCard } from './TodayCard';
import { WeekCard } from './WeekCard';
import { XPBar } from './XPBar';

/** Avatar mood and label for each form state. */
const MOOD: Record<TrainingLoad['formLabel'], { mood: Mood; label: string }> = {
  Fresh: { mood: 'fresh', label: '😄 Fresh and ready' },
  Neutral: { mood: 'neutral', label: '🙂 Feeling good' },
  Building: { mood: 'tired', label: '😅 Tired, building fitness' },
  Overreaching: { mood: 'exhausted', label: '🥵 Exhausted: time to rest' },
};

/** Today's ride, and you and your week. */
export function Home() {
  const { profile, setScreen } = useGame();
  const look = useLook();
  const load = useMemo(() => trainingLoad(profile.rides), [profile.rides]);

  // Two columns on wide screens (iPad landscape, laptops): today's ride on the left, you and your week on the right.
  return (
    <div className="home">
      <div className="home-grid">
        {/* today's ride first: it's what a visit is for; devices sit in its Ready strip */}
        <div className="home-col">
          <TodayCard />
          <ComingUp />
        </div>
        <div className="home-col">
          <section className="hero card">
            <div className="hero-avatar">
              <button
                className="hero-rider"
                aria-label="Change your look in the garage"
                onClick={() => setScreen('garage')}
              >
                <Avatar look={look} idleSpin width={210} mood={MOOD[load.formLabel].mood} />
              </button>
              <span className="pill mood-pill" title={`Form ${load.form}: fitness minus fatigue from your recent rides.`}>
                {MOOD[load.formLabel].label}
              </span>
            </div>
            <div className="hero-id">
              <div className="hero-name">{profile.name}</div>
              <div className="hero-title">{titleFor(profile.levels)}</div>
              <div className="hero-stats">
                <span title={profile.ftpHistory.length ? undefined : 'Estimated from your weight until the Ramp Test finds it'}>
                  FTP <strong>{profile.ftp} W</strong>
                  {!profile.ftpHistory.length && ' (estimate)'}
                </span>
                {profile.promotions.length > 0 && (
                  <span title={`${profile.promotions.length} training blocks completed`}>
                    Rank <strong>{roman(profile.promotions.length)}</strong>
                  </span>
                )}
                <span>Rides <strong>{profile.rides.length}</strong></span>
              </div>
            </div>
            <div className="hero-xp">
              <XPBar levels={profile.levels} />
            </div>
            <div className="hero-sys">
              <StatsPanel compact />
            </div>
          </section>
          <WeekCard />
        </div>
      </div>
      <SimControls />
      <MockControllerPad />
    </div>
  );
}
