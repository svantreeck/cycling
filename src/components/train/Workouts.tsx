/** Workouts to pick from: a kind, how long you have, and then how far up its ladder. Start is where Home has it. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LIBRARY, totalDurationSec, timeText, type Challenge } from '../../game/challenges';
import { Bars } from '../../look/Bars';
import { Choices } from '../../look/Choices';
import { Column } from '../../look/Column';
import { Disc, useLetter } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import { Tick } from '../../look/Icon';
import { useGame } from '../../store/gameStore';
import { usePresses } from '../../store/pagePresses';
import { GoButton, OfferBlock } from '../home/Offer';
import { workoutOffer } from '../home/offers';
import { dayFor, ladderOf, type Day } from '../home/today';
import { useGo } from '../home/useGo';
import { buildsWords, KINDS, kindOf, LENGTHS, pickKind, pickLength, riddenWords, rungsOf, step, wattsOf, type Picked } from './ladders';

/** what was picked last, for when you come back to this page. It's forgotten once the coach has something else in mind */
let last: { today: string; picked: Picked } | null = null;

function usePicked({ workout: today }: Day) {
  const profile = useGame((s) => s.profile);
  const [picked, set] = useState<Picked>(() => (last?.today === today.id ? last.picked : LIBRARY.includes(today) ? { workout: today, length: 'any' } : pickKind(profile, today, today.workout.category, 'any')));
  const setPicked = (picked: Picked) => {
    last = { today: today.id, picked };
    set(picked);
  };
  return [picked, setPicked] as const;
}

/** Why you'd ride it: what the coach has to say about today's, or what it is. */
function whyOf(w: Challenge, { workout, off, free, swapped, suggestion }: Day) {
  if (w.id !== workout.id || off) return w.description;
  return `Today's ${free ? 'workout' : 'ride'}. ${swapped ? w.description : (suggestion.brief ?? suggestion.reason)}`;
}

export function Workouts() {
  const profile = useGame((s) => s.profile);
  const todayPick = useGame((s) => s.todayPick);
  const start = useGame((s) => s.tripStart);
  const riding = useGame((s) => !!s.ride);
  const day = useMemo(() => dayFor(profile, todayPick), [profile, todayPick]);
  const [picked, setPicked] = usePicked(day);
  const { workout, length } = picked;
  const { go, press, byClick } = useGo({ workout, start });

  const kind = kindOf(workout);
  const at = KINDS.indexOf(kind);
  const rungs = rungsOf(kind.id, length);
  const [harder, easier] = [step(picked, 1), step(picked, -1)];
  const toKind = (i: number) => KINDS[i] && setPicked(pickKind(profile, day.workout, KINDS[i].id, length));
  const to = (w: Challenge | null) => w && setPicked({ workout: w, length });
  usePresses(riding ? {} : { select: () => byClick && press(), shiftUp: () => to(harder), shiftDown: () => to(easier), harder: () => toKind(at - 1), easier: () => toKind(at + 1) });
  const clicks = !!useLetter('harder') && !riding;

  const why = whyOf(workout, day);
  const offer = workoutOffer(workout, why, profile, day.bonus && day.workout.id === workout.id);
  const [builds, ridden] = [buildsWords(workout), riddenWords(profile.completed[workout.id]?.count)];
  const watts = wattsOf(kind, profile.ftp);
  const { at: rung, of } = ladderOf(workout);
  const longest = Math.max(...rungsOf(kind.id).map(totalDurationSec));
  return (
    <>
      <div className="wk-kinds choices" role="group" aria-label="Kinds of workout">
        {KINDS.map((k, i) => {
          const n = rungsOf(k.id, length).length;
          return (
            <button key={k.id} aria-pressed={i === at} aria-label={`${k.name}, ${n} ${n === 1 ? 'workout' : 'workouts'}`} style={{ '--zone': k.color }} onClick={() => toKind(i)}>
              <Fit>{k.name}</Fit>
              {clicks && Math.abs(i - at) === 1 ? <Disc action={i < at ? 'harder' : 'easier'} /> : <small>{n}</small>}
            </button>
          );
        })}
      </div>
      <p className="wk-about">
        {watts && <b>{watts}</b>} {kind.about}
      </p>
      <div className="wk-long black">
        <span className="wk-long-q">How long</span>
        <Choices label="How long" value={length} options={LENGTHS} onPick={(l) => setPicked(pickLength(picked, l))} />
        <p className="wk-builds">
          <span>{builds}</span>
          <span>{ridden}</span>
        </p>
      </div>
      <div className="wk-ladder" role="group" aria-label={`${kind.name}, the hardest on top`}>
        {rungs.map((w) => (
          <Rung key={w.id} w={w} on={w.id === workout.id} today={w.id === day.workout.id && !day.off} ridden={!!profile.completed[w.id]?.count} share={totalDurationSec(w) / longest} onPick={() => to(w)}>
            {why} {builds}. {ridden}.
          </Rung>
        ))}
        {!rungs.length && <p className="wk-none">Nothing of that length here. Try another.</p>}
      </div>
      <div className="wk-column">
        <Column
          label="How hard"
          value={rung}
          unit={of}
          letters={!riding}
          up={{ say: 'Harder', label: harder ? `Harder: ${harder.name}` : 'Harder', mark: '+', onPress: () => to(harder), off: !harder }}
          down={{ say: 'Easier', label: easier ? `Easier: ${easier.name}` : 'Easier', mark: '−', onPress: () => to(easier), off: !easier }}
        />
      </div>
      <div className="wk-do">
        <OfferBlock offer={offer} more={<span className="wk-more">{`${builds}. ${ridden}.`}</span>} />
        <GoButton go={go} letter={byClick && !riding} onPress={press} />
      </div>
    </>
  );
}

/** One workout on the ladder. `children`: more about it, where there's no other room for that. */
function Rung({ w, on, today, ridden, share, onPick, children }: { w: Challenge; on: boolean; today: boolean; ridden: boolean; /** how long it is, next to the longest */ share: number; onPick(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef(on);
  // where the page is longer than the screen it may be out of view, once the Click has gone up to it
  useEffect(() => {
    if (on && !was.current) box.current!.scrollIntoView({ block: 'nearest' });
    was.current = on;
  }, [on]);
  return (
    <div ref={box} className={`rung ${on ? 'white' : ''}`}>
      <button aria-pressed={on} onClick={onPick}>
        <span className="rung-nr">{w.workout.rung}</span>
        <span className="rung-name">
          {/* the class is for Fit: names that are set the same share their room, too */}
          <Fit as="b" className={`${today ? 'by-today' : ''}${ridden ? ' by-tick' : ''}`}>
            {w.name}
          </Fit>
          {today && <em>today</em>}
          {ridden && <Tick />}
          {ridden && <span className="sr-only">ridden</span>}
        </span>
        <span className="rung-bars">
          <span style={{ width: `${(share * 100).toFixed(1)}%` }}>
            <Bars steps={w.steps} />
          </span>
        </span>
        <span className="rung-long">{timeText(w)}</span>
      </button>
      {on && <p className="rung-more">{children}</p>}
    </div>
  );
}
