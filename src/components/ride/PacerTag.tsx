import { useEffect, useRef, useState } from 'react';
import { bikeSetupFor } from '../../game/equipment';
import { savedWatts, wheelGap } from '../../game/pacer';
import { screen } from '../../ride3d/screen';
import { useGame, type GameState } from '../../store/gameStore';
import { pacerWords, type PacerWords } from './pacerWords';

/** your watts are averaged over about this long (ms), as they jump about with every pedal stroke */
const LEGS_MS = 3000;
/** the gap is opening when the pacer goes this much faster than you (m/s) */
const SLIPS_MPS = 0.03;

/** the tag stays this far off the corner, the pacer's watts and the column (points) */
const CLEAR = 8;
/** over a head, its lower end is this far off it (points) */
const OVER = 8;
/** the tag is so wide (points, as in ride.css) */
const WIDE = 232;

/** Their words, from every reading; null while there's nobody to say anything about. */
function usePacerWords(): PacerWords | null {
  const [words, setWords] = useState<PacerWords | null>(null);
  useEffect(() => {
    let legs = { t: 0, watts: 0 };
    const look = ({ ride, pace, profile, sample, virtualKph }: GameState) => {
      if (!ride?.pacer || ride.paused || !sample) return setWords(null);
      if (sample.t !== legs.t) legs = { t: sample.t, watts: legs.t ? legs.watts + (sample.power - legs.watts) * (1 - Math.exp(-Math.max(0, sample.t - legs.t) / LEGS_MS)) : sample.power };
      const { pacer, routeD } = ride;
      const mps = (virtualKph ?? 0) / 3.6;
      const gap = wheelGap(pacer, routeD);
      const saved = savedWatts(mps, gap, profile, bikeSetupFor(profile.levels.level));
      const next = pacerWords({ gap, saved, short: pace.watts - saved - legs.watts, slipping: pacer.mps > mps + SLIPS_MPS, waiting: !!pacer.waiting }, profile.settings.speedUnit);
      setWords((was) => (was && was.big === next.big && was.small === next.small && was.short === next.short ? was : next));
    };
    look(useGame.getState());
    return useGame.subscribe(look);
  }, []);
  return words;
}

/**
 * A tag over the pacer's head: how the two of you are doing. The scene moves it, every frame (ride3d/screen.ts). When they
 * aren't in view, because you've gone past them, it's over your own.
 */
export function PacerTag() {
  const words = usePacerWords();
  const tag = useRef<HTMLDivElement>(null);
  const stem = useRef<HTMLElement>(null);
  const there = !!words;
  useEffect(() => {
    const el = tag.current;
    const over = el?.offsetParent as HTMLElement | null;
    const corner = over?.querySelector<HTMLElement>('.corner');
    const pin = stem.current;
    if (!there || !el || !over || !corner || !pin) return;
    let size = { w: 0, h: 0, tagW: 0, tagH: 0, u: 1, cornerW: 0, cornerH: 0, from: 0, to: 0 };
    const measure = () => {
      const u = el.offsetWidth / WIDE;
      const watts = over.querySelector<HTMLElement>('.pacer-watts');
      const column = over.querySelector<HTMLElement>('.dial');
      const gap = CLEAR * u;
      size = {
        w: over.clientWidth,
        h: over.clientHeight,
        tagW: el.offsetWidth,
        tagH: el.offsetHeight,
        u,
        cornerW: corner.offsetWidth + gap,
        cornerH: corner.offsetHeight + gap,
        from: watts ? watts.offsetTop + watts.offsetHeight + gap : 0,
        to: (column?.offsetLeft ?? over.clientWidth) - gap,
      };
    };
    const ro = new ResizeObserver(measure);
    for (const e of [over, el, corner]) ro.observe(e);
    measure();
    let seenWas: boolean | null = null;
    const place = (x: number, y: number, seen: boolean) => {
      const { w, h, tagW, tagH, u, cornerW, cornerH, from, to } = size;
      const top = Math.max(from, y * h - OVER * u - tagH);
      const left = Math.max(top < cornerH ? cornerW : 0, Math.min(to - tagW, x * w - tagW / 2));
      el.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
      // moved aside, it still has its stem over the head
      const off = Math.min(tagW / 2, Math.max(-tagW / 2, x * w - left - tagW / 2));
      pin.style.transform = `translateX(${off.toFixed(1)}px)`;
      if (seen === seenWas) return;
      el.dataset.seen = String((seenWas = seen));
    };
    screen.tag = place;
    return () => {
      if (screen.tag === place) screen.tag = null;
      ro.disconnect();
    };
  }, [there]);
  if (!words) return null;
  return (
    <div ref={tag} className="tag" role="status">
      <div className={words.short ? 'yellow' : 'black'}>
        <b>{words.big}</b>
        {words.small}
        <i ref={stem} />
      </div>
    </div>
  );
}
