/**
 * New levels, stars and achievements, all on one page: what they are, the rider in what's new to wear, and what that does for
 * the bike. It comes before anything else, after a ride also before how that went. A closes it.
 */
import { useMemo, useState } from 'react';
import { nextUpgrade, upgradesReached } from '../../game/equipment';
import { gearOf, sameGear, type Look } from '../../game/look';
import { Fit } from '../../look/Fit';
import { Tick } from '../../look/Icon';
import { useCover } from '../../look/useCover';
import { useGame, type Screen } from '../../store/gameStore';
import type { Profile } from '../../store/persistence';
import { together } from '../../store/rideSession';
import { PartCard } from '../garage/PartCard';
import { gained, perSpeed, speedAtFtp } from '../garage/speedWords';
import { Stage } from '../garage/Stage';
import { GoButton } from '../home/Offer';
import { flip, newGear, newParts, oldGear } from './newGear';
import './news.css';
import { newsBlocks, type NewsBlock } from './newsWords';

const BACK: Record<Screen, string> = { home: 'back to Home', challenges: 'back to Train', garage: 'back to the garage', settings: 'back to Settings', ride: 'how your ride went' };

export function BigNews() {
  const all = useGame((s) => s.celebrations);
  const profile = useGame((s) => s.profile);
  const screen = useGame((s) => s.screen);
  const { dismissCelebration, updateProfile } = useGame.getState();
  const news = useMemo(() => together(all), [all]);
  const { cosmetics, levels } = profile;
  const [[old, first]] = useState(() => [oldGear(cosmetics, levels.level, news), newGear(cosmetics, levels.level, news)]);
  const [gear, setGear] = useState(first);
  const parts = newParts(news);
  const look: Look = { ...gear, ...cosmetics.self };
  const many = parts.filter((p) => gear[p.slot] === p.option.id).length;
  const on = sameGear(gear, gearOf(cosmetics, levels.level));
  const up = news.find((n) => n.kind === 'levelUp');
  const blocks = newsBlocks(news, levels);
  const cover = useCover<HTMLElement>(dismissCelebration);
  return (
    <main ref={cover} className="big-news" role="dialog" aria-modal="true" aria-label={[blocks[0].title, blocks[0].big].filter(Boolean).join(', ')} data-bike={!!up || undefined} data-long={parts.length > 4 || blocks.length > 1 || undefined}>
      <div className="news-room">
        <Stage look={look} />
      </div>
      <div className="news-what">
        {blocks.map((b, i) => (
          <What key={b.title} block={b} first={i === 0} />
        ))}
      </div>
      {parts.length > 0 && (
        <section className="news-parts black" data-rows={Math.ceil(parts.length / 2)} aria-label="New in your garage">
          <h2>New in your garage</h2>
          <div className="news-cards">
            {parts.map((p) => (
              <PartCard key={p.name} card={{ ...p, locked: false, on: gear[p.slot] === p.option.id }} name={p.name} look={look} onPick={() => setGear(flip(gear, old, p))} />
            ))}
          </div>
          {many > 0 && (
            <button className="press" disabled={on} onClick={() => updateProfile({ cosmetics: { ...cosmetics, gear } })}>
              {on && <Tick />}
              {on ? (many > 1 ? "They're on" : "It's on") : many > 1 ? 'Put them on' : 'Put it on'}
            </button>
          )}
        </section>
      )}
      {up && <Bike profile={profile} from={up.levels[0] - 1} to={levels.level} />}
      <div className="news-go">
        <GoButton go={{ big: screen === 'ride' ? 'Next' : 'Done', small: BACK[screen], does: 'back' }} letter first onPress={dismissCelebration} />
      </div>
    </main>
  );
}

function What({ block: { title, big, name, about, list }, first }: { block: NewsBlock; first: boolean }) {
  return (
    <section className={first ? 'white' : 'black'} data-big={big !== undefined || undefined}>
      <div>
        <p className="news-title">{title}</p>
        {big !== undefined && <b className="news-nr">{big}</b>}
      </div>
      <div>
        {name && <Fit as="h1">{name}</Fit>}
        {about && <p>{about}</p>}
        {list && (
          <div className="news-list">
            {list.map((l) => (
              <div key={l.name} className="news-one">
                <Fit as="h2">{l.name}</Fit>
                <p>{l.about}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** What a level brings to the bike: the same watts go faster. Without an upgrade, when the next one comes. */
function Bike({ profile, from, to }: { profile: Profile; from: number; to: number }) {
  const upgrades = upgradesReached(from, to);
  const next = nextUpgrade(to);
  const [{ name, blurb }] = upgrades.length ? upgrades : next ? [next] : [{ name: 'Every upgrade there is', blurb: 'Your bike is as fast as it gets.' }];
  return (
    <section className="news-bike black">
      {upgrades.length > 0 && (
        <p className="news-gain">
          <b>+{gained(speedAtFtp(profile, to) - speedAtFtp(profile, from))}</b>
          <span>
            {perSpeed(profile)}
            <small>for the same {profile.ftp} W</small>
          </span>
        </p>
      )}
      <div>
        <p>{upgrades.length > 1 ? `${upgrades.length} upgrades for your bike` : upgrades.length ? 'An upgrade for your bike' : next ? `Next for your bike, at level ${next.level}` : 'Your bike has'}</p>
        {upgrades.length > 1 ? (
          <h2 className="news-many">{upgrades.map((u) => u.name).join(', ')}</h2>
        ) : (
          <>
            <Fit as="h2">{name}</Fit>
            <p>{blurb}</p>
          </>
        )}
      </div>
    </section>
  );
}
