import { useEffect, type ReactNode } from 'react';
import { roman } from '../game/challenges';
import { nextUpgrade, upgradesReached } from '../game/equipment';
import { achievement, type AchievementId } from '../game/achievements';
import { gearOf, gearReached, lookOf, prizeOf, putOn, withNewGear, type Cosmetics } from '../game/look';
import { SYSTEM_INFO } from '../game/stats';
import { MAX_LEVEL } from '../game/xp';
import { useGame } from '../store/gameStore';
import { prizeName } from './Achievements';
import { Avatar } from './Avatar';
import { speedGainText, UpgradeList } from './BikeUpgrades';

/** Mid-ride celebrations close themselves after this long, so they don't cover the ride. */
export const RIDE_AUTO_DISMISS_MS = 5000;

export function CelebrationModal() {
  const { celebrations, dismissCelebration, profile, ride } = useGame();
  const c = celebrations[0];
  const auto = !!c && !!ride;

  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(dismissCelebration, RIDE_AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [c, auto, dismissCelebration]);

  if (!c) return null;
  // Shrinking bar under the button while a mid-ride celebration counts down (re-keyed per celebration).
  const countdown = auto ? <div key={celebrations.length} className="auto-dismiss" style={{ animationDuration: `${RIDE_AUTO_DISMISS_MS}ms` }} /> : null;

  if (c.kind === 'promotion') {
    return (
      <div className="modal-backdrop">
        <div className="modal levelup promotion">
          <div className="big-emoji">🎖️</div>
          <div className="levelup-burst">PROMOTED!</div>
          <div className="levelup-num">Rank {roman(c.rank)}</div>
          <p>
            You completed training block {c.block} and passed your FTP retest.
            {c.newFtp !== c.oldFtp && (
              <>
                {' '}
                FTP {c.oldFtp} W → <strong>{c.newFtp} W</strong>.
              </>
            )}
          </p>
          <p className="muted">Your next block starts now, with targets set from your new FTP. +{c.xp} XP</p>
          <button className="btn primary" onClick={dismissCelebration}>
            Let's go!
          </button>
          {countdown}
        </div>
      </div>
    );
  }

  if (c.kind === 'stat') {
    const info = SYSTEM_INFO[c.system];
    return (
      <div className="modal-backdrop">
        <div className="modal levelup stat-up">
          <div className="big-emoji">{info.icon}</div>
          <div className="levelup-burst" style={{ color: info.color }}>
            {info.name} up!
          </div>
          <div className="levelup-num">Lv {c.level}</div>
          <p className="muted">{info.blurb}</p>
          <button className="btn primary" onClick={dismissCelebration}>
            Nice!
          </button>
          {countdown}
        </div>
      </div>
    );
  }

  if (c.kind === 'star') {
    return (
      <div className="modal-backdrop">
        <div className="modal levelup">
          <div className="big-emoji">⭐</div>
          <div className="levelup-burst">NEW STAR!</div>
          <div className="levelup-num">{c.stars}</div>
          <p className="muted">
            {c.stars === 1 ? 'Your first star' : `${c.stars} stars`} past level {MAX_LEVEL}, shown next to your title.
          </p>
          <button className="btn primary" onClick={dismissCelebration}>
            Onward!
          </button>
          {countdown}
        </div>
      </div>
    );
  }

  if (c.kind === 'earned') return <Earned ids={c.ids} onClose={dismissCelebration} countdown={countdown} />;

  const newLevel = c.levels[c.levels.length - 1];
  const fromLevel = c.levels[0] - 1;
  const upgrades = upgradesReached(fromLevel, newLevel);
  const next = nextUpgrade(newLevel);
  const { cosmetics } = profile;
  return (
    <div className="modal-backdrop">
      <div className="modal levelup">
        <div className="levelup-burst">LEVEL UP!</div>
        <div className="levelup-num">{newLevel}</div>
        {c.cheaper && (
          <p className="muted">
            Levels cost less XP now, so what you've earned so far takes you from level {fromLevel} to {newLevel}.
          </p>
        )}
        <Avatar look={lookOf(withNewGear(cosmetics, fromLevel, newLevel), newLevel)} idleSpin width={300} />
        {c.tiers.map((t) => (
          <div key={t.title} className="tier-unlock">
            <div className="tier-title">New title: {t.title}</div>
            <div className="muted">{t.blurb}</div>
          </div>
        ))}
        <NewGear from={fromLevel} to={newLevel} />
        {upgrades.length > 0 ? (
          <div className="tier-unlock">
            <div className="tier-title">{upgrades.length > 1 ? 'Bike upgrades' : 'Bike upgrade'}</div>
            <UpgradeList upgrades={upgrades} detail />
            <div className="speed-gain">⚡ Same watts, more speed: {speedGainText(profile, fromLevel, newLevel)}</div>
          </div>
        ) : (
          next && (
            <p className="muted">
              Next bike upgrade: {next.icon} {next.name} at level {next.level}
            </p>
          )
        )}
        <button className="btn primary" onClick={dismissCelebration}>
          Awesome!
        </button>
        {countdown}
      </div>
    </div>
  );
}

/** What a level-up brings for the bike and rider to wear. */
function NewGear({ from, to }: { from: number; to: number }) {
  const cosmetics = useGame((s) => s.profile.cosmetics);
  const items = gearReached(from, to);
  if (!items.length) return null;
  return (
    <div className="tier-unlock">
      <div className="tier-title">New in your garage</div>
      <div className="muted">{[...new Set(items.map(({ option }) => option.name))].join(' · ')}</div>
      <PutOn dressed={withNewGear(cosmetics, from, to)} />
    </div>
  );
}

/** Changes the rider into something new, there and then. */
function PutOn({ dressed }: { dressed: Cosmetics }) {
  const { cosmetics, levels } = useGame((s) => s.profile);
  const updateProfile = useGame((s) => s.updateProfile);
  const look = (c: Cosmetics) => JSON.stringify(gearOf(c, levels.level));
  const wearing = look(dressed) === look(cosmetics);
  return (
    <button className="btn small" disabled={wearing} onClick={() => updateProfile({ cosmetics: dressed })}>
      {wearing ? "It's on" : 'Put it on'}
    </button>
  );
}

/** Something achieved, or several things at once: past rides can bring a few the first time. */
function Earned({ ids, onClose, countdown }: { ids: AchievementId[]; onClose: () => void; countdown: ReactNode }) {
  const { cosmetics, levels } = useGame((s) => s.profile);
  const { level } = levels;
  const all = putOn(cosmetics, level, ids.flatMap(prizeOf));
  return (
    <div className="modal-backdrop">
      <div className="modal levelup">
        <div className="levelup-burst">{ids.length > 1 ? 'ACHIEVEMENTS!' : 'ACHIEVEMENT!'}</div>
        <Avatar look={lookOf(all, level)} idleSpin width={300} />
        {ids.map((id) => {
          const a = achievement(id);
          return (
            <div key={id} className="tier-unlock">
              <div className="tier-title">
                {a.icon} {a.name}
              </div>
              <div className="muted">{a.how}</div>
              <div>
                New in your garage: <strong>{prizeName(a)}</strong>
              </div>
              <PutOn dressed={putOn(cosmetics, level, prizeOf(id))} />
            </div>
          );
        })}
        <button className="btn primary" onClick={onClose}>
          Awesome!
        </button>
        {countdown}
      </div>
    </div>
  );
}
