/** Every title and bike upgrade there is, one after another: which levels bring them, how far that is, and how much faster you'd be. */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { followLevel, lookOf } from '../../game/look';
import { levelProgress } from '../../game/xp';
import { Column } from '../../look/Column';
import { Fit } from '../../look/Fit';
import { useGame } from '../../store/gameStore';
import { usePresses } from '../../store/pagePresses';
import { levelStops, stopName, stopWords, toNext, wayAlong, type Stop } from './levelStops';
import { Rider } from './Rider';
import { speedWords } from './speedWords';

export function Levels() {
  const profile = useGame((s) => s.profile);
  const riding = useGame((s) => !!s.ride);
  const { levels, cosmetics } = profile;
  const own = levels.level;
  const stops = useMemo(() => levelStops(own), [own]);
  const [picked, setPicked] = useState(own);
  // their own level may have moved on since, on a ride
  const at = Math.max(0, stops.findIndex((s) => s.level === picked) >= 0 ? stops.findIndex((s) => s.level === picked) : stops.findIndex((s) => s.you));
  const stop = stops[at];
  const to = (i: number) => setPicked(stops[Math.max(0, Math.min(stops.length - 1, i))].level);
  const [next, back] = [() => to(at + 1), () => to(at - 1)];
  usePresses(riding ? {} : { shiftUp: next, shiftDown: back });
  const { when, name, about } = stopWords(stop, own, levelProgress(levels).stars);
  const [speed, unit, against] = speedWords(profile, stop.level);
  return (
    <>
      <div className="lv-rider">
        {/* you as you are, and further on in what comes with the level */}
        <Rider look={stop.you ? lookOf(cosmetics, own) : lookOf(followLevel(cosmetics), stop.level)} turned={0.25} />
      </div>
      <section className="lv-about" aria-live="polite">
        <Fit as="p" className="lv-when">
          {stop.you && profile.name ? `${when}, ${profile.name}` : when}
        </Fit>
        <b className="lv-nr">{stop.level}</b>
        <h1 data-long={name.length > 24 ? 'very' : name.length > 13 || undefined}>{name}</h1>
        <p>{about}</p>
      </section>
      <p className="lv-speed black">
        <b>{speed}</b>
        <span>{unit}</span>
        <span>{against}</span>
      </p>
      <div className="lv-column">
        <Column
          label="Level"
          value={stop.level}
          unit="level"
          letters={!riding}
          up={{ say: 'Next', label: 'The next one', mark: '+', onPress: next, off: at === stops.length - 1 }}
          down={{ say: 'Back', label: 'The one before', mark: '−', onPress: back, off: at === 0 }}
        />
      </div>
      <section className="lv-way black" aria-label="All levels">
        <header>
          <h2>{toNext(levels)}</h2>
          <p>
            {`${Math.floor(levels.totalXp).toLocaleString('en-US')} XP so far`}
            {profile.promotions.length > 0 && `, ${profile.promotions.length} training ${profile.promotions.length === 1 ? 'block' : 'blocks'} done`}
          </p>
        </header>
        <Way stops={stops} at={at} along={wayAlong(stops, levels)} onPick={to} />
      </section>
    </>
  );
}

/** The line they're all on, yellow as far as the rider has come. It can be swiped along; the one that's picked goes to its middle. */
function Way({ stops, at, along, onPick }: { stops: Stop[]; at: number; along: number; onPick(i: number): void }) {
  const box = useRef<HTMLOListElement>(null);
  const there = useRef(false);
  useLayoutEffect(() => {
    const to = box.current!.querySelector<HTMLElement>('[aria-pressed="true"]')!.parentElement!;
    const left = to.offsetLeft - (box.current!.clientWidth - to.offsetWidth) / 2;
    box.current!.scrollTo({ left, behavior: there.current && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' });
    there.current = true;
  }, [at]);
  return (
    <ol ref={box} className="lv-stops" style={{ '--along': along, '--stops': stops.length }}>
      {stops.map((s, i) => (
        <li key={s.level} data-is={i === at ? 'picked' : s.level <= stops[Math.floor(along)].level ? 'had' : undefined}>
          <button aria-pressed={i === at} onClick={() => onPick(i)}>
            <b>{s.level}</b>
            <span>{stopName(s)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
