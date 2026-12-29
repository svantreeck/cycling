import { useEffect, type ReactNode } from 'react';
import { roman } from '../game/challenges';
import { nextUpgrade, upgradesReached } from '../game/equipment';
import { achievement, type AchievementId } from '../game/achievements';
import { gearOf, gearReached, lookOf, prizeOf, putOn, withNewGear, type Cosmetics } from '../game/look';
import { SYSTEM_INFO } from '../game/stats';
import { MAX_LEVEL } from '../game/xp';
import { useGame } from '../store/gameStore';
import type { Celebration } from '../store/rideSession';
import { prizeName } from './Achievements';
import { Avatar } from './Avatar';
import { speedGainText, UpgradeList } from './BikeUpgrades';

/** Mid-ride celebrations close themselves after this long, so they don't cover the ride. */
export const RIDE_AUTO_DISMISS_MS = 5000;

export function CelebrationModal() {
  const { celebrations, dismissCelebration, ride } = useGame();
  const c = celebrations[0];
  const auto = !!c && !!ride;

  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(dismissCelebration, RIDE_AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [c, auto, dismissCelebration]);

  switch (c?.kind) {
    case undefined:
      return null;
    case 'promotion':
      return (
        <Celebrated kind="promotion" button="Let's go!">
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
        </Celebrated>
      );
    case 'stat': {
      const info = SYSTEM_INFO[c.system];
      return (
        <Celebrated kind="stat-up" button="Nice!">
          <div className="big-emoji">{info.icon}</div>
          <div className="levelup-burst" style={{ color: info.color }}>
            {info.name} up!
          </div>
          <div className="levelup-num">Lv {c.level}</div>
          <p className="muted">{info.blurb}</p>
        </Celebrated>
      );
    }
    case 'star':
      return (
        <Celebrated button="Onward!">
          <div className="big-emoji">⭐</div>
          <div className="levelup-burst">NEW STAR!</div>
          <div className="levelup-num">{c.stars}</div>
          <p className="muted">
            {c.stars === 1 ? 'Your first star' : `${c.stars} stars`} past level {MAX_LEVEL}, shown next to your title.
          </p>
        </Celebrated>
      );
    case 'earned':
      return <Earned ids={c.ids} />;
    case 'levelUp':
      return <LevelUp {...c} />;
  }
}

/** The frame of every celebration, with a button that stays in view however much there is to scroll through. */
function Celebrated({ kind = '', button, children }: { kind?: string; button: string; children: ReactNode }) {
  const { celebrations, dismissCelebration, ride } = useGame();
  return (
    <div className="modal-backdrop">
      <div className={`modal levelup ${kind}`}>
        {children}
        <div className="modal-foot">
          <button className="btn primary" onClick={dismissCelebration}>
            {button}
          </button>
          {/* shrinks while a mid-ride celebration counts down (re-keyed per celebration) */}
          {ride && <div key={celebrations.length} className="auto-dismiss" style={{ animationDuration: `${RIDE_AUTO_DISMISS_MS}ms` }} />}
        </div>
      </div>
    </div>
  );
}

function LevelUp({ levels, tiers, cheaper }: Extract<Celebration, { kind: 'levelUp' }>) {
  const profile = useGame((s) => s.profile);
  const newLevel = levels[levels.length - 1];
  const fromLevel = levels[0] - 1;
  const upgrades = upgradesReached(fromLevel, newLevel);
  const next = nextUpgrade(newLevel);
  const title = tiers.at(-1);
  return (
    <Celebrated button="Awesome!">
      <div className="levelup-cols">
        <div className="levelup-rider">
          <div className="levelup-burst">LEVEL UP!</div>
          <div className="levelup-num">{newLevel}</div>
          {cheaper && (
            <p className="muted">
              Levels cost less XP now, so what you've earned so far takes you from level {fromLevel} to {newLevel}.
            </p>
          )}
          <Avatar look={lookOf(withNewGear(profile.cosmetics, fromLevel, newLevel), newLevel)} idleSpin width={300} />
        </div>
        <div className="levelup-gains">
          {title && (
            <div className="tier-unlock">
              <div className="tier-title">New title: {title.title}</div>
              <div className="muted">{title.blurb}</div>
            </div>
          )}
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
        </div>
      </div>
    </Celebrated>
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
function Earned({ ids }: { ids: AchievementId[] }) {
  const { cosmetics, levels } = useGame((s) => s.profile);
  const { level } = levels;
  const all = putOn(cosmetics, level, ids.flatMap(prizeOf));
  return (
    <Celebrated button="Awesome!">
      <div className="levelup-cols">
        <div className="levelup-rider">
          <div className="levelup-burst">{ids.length > 1 ? 'ACHIEVEMENTS!' : 'ACHIEVEMENT!'}</div>
          <Avatar look={lookOf(all, level)} idleSpin width={300} />
        </div>
        <div className="levelup-gains">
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
        </div>
      </div>
    </Celebrated>
  );
}
