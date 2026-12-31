import { useEffect, useMemo, useRef, useState } from 'react';
import { routeAt } from '../../game/routes';
import { SEGMENT_KINDS, type SegmentKind } from '../../game/segments';
import { routeOf } from '../../game/world/trip';
import { useLetter, Disc } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import { Icon, Tick } from '../../look/Icon';
import { useGame } from '../../store/gameStore';
import { attemptOf, cornerOf, countWords, goingWords, newsWords, spokenAbout, spokenWords, timedWords, turnWords } from './cornerWords';
import { CornerMap } from './CornerMap';
import { Nearing } from './nearing';
import { Outcome } from './Outcome';
import { cheerWords } from './outcomeWords';
import { Picker, Steps, Undo } from './Steps';
import { StepTip } from './StepTip';
import { Strip } from './Strip';
import { useNow } from './useNow';
import { segClock } from './words';
import { WorldWords } from './WorldMap';

/**
 * Upper left: how far and how long you've ridden, and below it the one thing that matters most now (cornerWords.ts). The two
 * are one piece: the corner has a width, and whatever is in it is exactly that wide.
 */
export function Corner() {
  const about = useNow(cornerOf);
  const world = useGame((s) => s.menu === 'map');
  const closePicker = useGame((s) => s.closePicker);
  // a junction asks first, and by the time it's behind you it's another step you're in
  useEffect(() => {
    if (about === 'turn' || about === 'going') closePicker();
  }, [about, closePicker]);
  return (
    <div className="corner" data-about={about}>
      <Strip />
      {about === 'turn' && <Turn />}
      {about === 'going' && <Going />}
      {about === 'outcome' && <Outcome />}
      {about === 'pick' && <Picker />}
      {about === 'undo' && <Undo />}
      {about === 'news' && <News />}
      {about === 'cheer' && <Cheer />}
      {about === 'steps' && <Steps />}
      {about === 'timed' && <Timed />}
      {about === 'count' && <Count />}
      {about === 'map' && !world && <CornerMap />}
      {about === 'steps' && <StepTip />}
      {world && about !== 'turn' && about !== 'going' && <WorldWords />}
      <Spoken />
    </div>
  );
}

/** For a screen reader: each thing once, as it comes up, and not again with every second it counts. */
function Spoken() {
  const unit = useUnit();
  const about = useNow(spokenAbout);
  const words = useMemo(() => (about ? spokenWords(useGame.getState(), Date.now(), unit) : ''), [about, unit]);
  return (
    <p className="sr-only" role="status">
      {words}
    </p>
  );
}

const useUnit = () => useGame((s) => s.profile.settings.speedUnit);

/** A junction ahead: the other way there, in how many seconds the roads part, and what A does about it. */
function Turn() {
  const unit = useUnit();
  const takeTurn = useGame((s) => s.takeTurn);
  const letter = useLetter('select');
  const [nearing] = useState(() => new Nearing());
  const turn = useNow((s, now) => turnWords(s, now, unit, nearing));
  if (!turn) return null;
  const { n, unit: what } = turn.left;
  return (
    <button key={turn.nth} className={`turn ${turn.chosen ? 'yellow' : 'black'}`} aria-pressed={turn.chosen} aria-label={turn.label} onClick={takeTurn}>
      <span className="turn-in">
        <Icon name={turn.side ? 'turn' : 'ahead'} flip={turn.side > 0} />
        <span className="turn-left">
          <b className={n.length > 2 ? 'far' : undefined}>{n}</b> {what}
        </span>
      </span>
      <Fit as="b" className="turn-place">
        {turn.place}
      </Fit>
      <Fit>{turn.facts}</Fit>
      <span className="turn-act">
        <Disc action="select" />
        <Fit>{letter ? turn.act : `Tap ${turn.act}`}</Fit>
      </span>
    </button>
  );
}

/** It's too late to choose: which way you're going. The arrow and the name stay where they were, and the rest has gone. */
function Going() {
  const going = useNow(goingWords);
  if (!going) return null;
  return (
    <div className="turn going black">
      <span className="turn-in">
        <Icon name={going.side ? 'turn' : 'ahead'} flip={going.side > 0} />
        {going.how}
      </span>
      <Fit as="b" className="turn-place">
        {going.name}
      </Fit>
    </div>
  );
}

/** What you've just finished, in white. */
function News() {
  const news = useNow(newsWords);
  if (!news) return null;
  if (news.off)
    return (
      <div className="news off white">
        <Fit as="b">{news.title}</Fit>
        <p>{news.say}</p>
      </div>
    );
  return (
    <div key={news.id} className="news white">
      <div className="news-of">
        <Tick />
        <Fit>{news.title}</Fit>
      </div>
      <div className="news-big">
        <b>{news.big}</b>
        {news.watts && (
          <span>
            {news.watts} W<small>{news.wattsOf}</small>
          </span>
        )}
      </div>
      <div className="news-row">
        <Fit>{news.say ?? ''}</Fit>
        <span>{news.xp}</span>
      </div>
    </div>
  );
}

/** it's up for as long as other news (ms) */
const CHEER_MS = 6000;

/** A new level, a star or an achievement. What to do with what it brings can wait until after the ride. */
function Cheer() {
  const of = useGame((s) => s.celebrations[0]);
  const done = useGame((s) => s.dismissCelebration);
  useEffect(() => {
    const t = setTimeout(done, CHEER_MS);
    return () => clearTimeout(t);
  }, [of, done]);
  const words = of && cheerWords(of);
  if (!words) return null;
  return (
    <button className="news cheer white" onClick={done}>
      <span className="news-of">
        <span className="disc tick">
          <Icon name="star" />
        </span>
        <Fit>{words.title}</Fit>
      </span>
      <span className={words.name ? 'news-big name' : 'news-big'}>
        <Fit as="b">{words.big}</Fit>
        {words.aside && <span>{words.aside}</span>}
      </span>
      <span className="news-row">
        <Fit>{words.say}</Fit>
      </span>
    </button>
  );
}

/** The last three seconds to a start line. Its name, the number and what to do are where the finish will have the name, the time and the best. */
function Count() {
  const count = useNow(countWords);
  if (!count) return null;
  return (
    <div className="count black">
      <Fit as="strong">{count.name}</Fit>
      <span className="count-sec">
        <b key={count.sec}>{count.sec}</b> sec
      </span>
      <Fit>{count.say}</Fit>
    </div>
  );
}

/** the drawing of a climb is so big (points), and has so many points */
const [W, H] = [304, 62];
const POINTS = 60;
/** the road is drawn over so much of its height, and one that hardly rises isn't drawn as if it were steep (m) */
const RISES_M = 20;
/** a sprint is a bar this high */
const BAR = 16;

/** What a climb looks like from the side, or for a sprint just a bar. Gives the outline, and how high the road is `k` of the way along. */
function useShape(kind: SegmentKind, startM: number, endM: number) {
  const route = useGame((s) => routeOf(s.ride!));
  return useMemo(() => {
    if (!SEGMENT_KINDS[kind].uphill) return { path: `M0 ${H - BAR}H${W}V${H}H0Z`, at: () => H - BAR / 2 };
    const ys = Array.from({ length: POINTS + 1 }, (_, i) => routeAt(route, startM + ((endM - startM) * i) / POINTS).y);
    const low = Math.min(...ys);
    const rises = Math.max(RISES_M, Math.max(...ys) - low);
    const top = (y: number) => H - 6 - ((y - low) / rises) * (H - 16);
    const at = (k: number) => {
      const i = Math.min(POINTS - 1, Math.floor(k * POINTS));
      return top(ys[i] + (ys[i + 1] - ys[i]) * (k * POINTS - i));
    };
    return { path: `M0 ${H}L${ys.map((y, i) => `${((i / POINTS) * W).toFixed(1)} ${top(y).toFixed(1)}`).join('L')}L${W} ${H}Z`, at };
  }, [route, kind, startM, endM]);
}

/** The climb or sprint you're in: your time, how far ahead of your best you are, and where that one was by now. */
function Timed() {
  const unit = useUnit();
  const ghost = useGame((s) => s.profile.settings.ghost);
  const on = useNow((s) => timedWords(s, unit, ghost));
  return on && <TimedOn {...on} />;
}

function TimedOn({ name, kind, startM, endM, k, ghost, gap, note, say, why }: NonNullable<ReturnType<typeof timedWords>>) {
  const { path, at } = useShape(kind, startM, endM);
  const x = Math.round(k * W);
  return (
    <div className="timed black">
      <div className="timed-now">
        <Clock kind={kind} name={name} />
        {gap ? (
          <span className={`gap ${gap.ahead ? 'ahead' : 'behind'}`}>
            <b>
              <Icon name={gap.ahead ? 'up' : 'down'} />
              {gap.say}
            </b>
            <Fit>{gap.ahead ? 'ahead of your best' : 'behind your best'}</Fit>
          </span>
        ) : (
          <span className="note">{note}</span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <path d={path} fill="#3a3f4a" />
        <svg width={x} height={H}>
          <path d={path} fill={SEGMENT_KINDS[kind].uphill ? 'var(--climb)' : 'var(--sprint)'} />
        </svg>
        {ghost != null && <rect x={Math.round(ghost * (W - 3))} y={0} width={3} height={58} fill="var(--ghost)" />}
        <circle cx={x} cy={at(k)} r={9} fill="var(--yellow)" stroke="var(--block)" strokeWidth={4} />
      </svg>
      <Fit as="p">{why ?? say}</Fit>
    </div>
  );
}

/** without a reading it runs on for no longer than this (s) */
const RUNS_ON_SEC = 0.5;

/** Your time. It runs on between the trainer's readings, so its tenths tick evenly, and is written straight to the page: only when it reads differently. */
function Clock({ kind, name }: { kind: SegmentKind; name: string }) {
  const text = useRef<HTMLElement>(null);
  useEffect(() => {
    let raf = 0;
    let shown = '';
    let sec = -1;
    let since = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const s = useGame.getState();
      const on = attemptOf(s);
      if (!on || !s.ride) return;
      const at = s.ride.elapsedSec - on.attempt.startSec;
      if (at !== sec) [sec, since] = [at, now];
      const runs = s.ride.paused ? 0 : Math.min(RUNS_ON_SEC, (now - since) / 1000);
      const say = segClock(at + runs, kind);
      if (say !== shown && text.current) text.current.textContent = shown = say;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [kind]);
  return <b ref={text} role="timer" aria-label={`${name}, your time`} />;
}
