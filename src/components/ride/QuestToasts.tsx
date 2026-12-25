/** Quest events as they happen: a banner for a summit, a sprint finish or a lap. A waystone only flashes in the quest log. */
import { useEffect, useState } from 'react';
import { SEGMENT_KINDS } from '../../game/segments';
import { useGame } from '../../store/gameStore';
import type { QuestNotice } from '../../store/rideSlice';
import { convertSpeed, speedLabel, type SpeedUnit } from '../../units';
import { segClock, segGap } from './parts';

/** how long each notice stays up (ms) */
const SHOW_MS = 4000;
const FINISH_MS = 6000;

/** instead of how it compares with your best */
const DRAFTED = "In the pacer's draft, so it isn't one of your times";

function text(e: Exclude<QuestNotice, { kind: 'waystone' }>, unit: SpeedUnit): { title: string; sub?: string; big: boolean } {
  switch (e.kind) {
    case 'lap':
      return {
        title: `Lap ${e.lap} complete${e.time ? ` · ${segClock(e.time.sec, 'lap')}` : ''}`,
        sub: [
          e.time && (e.time.drafted ? DRAFTED : e.time.prevBestSec == null ? 'Your first time: the lap to beat' : e.time.best ? `New best by ${segGap(e.time.prevBestSec - e.time.sec, 'lap')}!` : `Best ${segClock(e.time.prevBestSec, 'lap')}`),
          e.time && e.time.avgW > 0 && `${e.time.avgW} W average`,
          `+${e.xp} XP`,
        ]
          .filter(Boolean)
          .join(' · '),
        big: true,
      };
    case 'segmentStart': {
      const { say } = SEGMENT_KINDS[e.segKind];
      return { title: say.start(e.name), sub: e.drafted ? "In the pacer's draft: this time won't count" : e.bestSec != null ? `Your best: ${segClock(e.bestSec, e.segKind)}` : say.firstTry, big: true };
    }
    case 'segmentFinish': {
      const { say, label, allOut } = SEGMENT_KINDS[e.segKind];
      return {
        title: `${e.name} ${say.finished} · ${segClock(e.sec, e.segKind)}`,
        sub: [
          e.drafted ? DRAFTED : e.prevBestSec == null ? 'Your first time: the time to beat' : e.best ? `New best by ${segGap(e.prevBestSec - e.sec, e.segKind)}!` : `Best ${segClock(e.prevBestSec, e.segKind)}`,
          allOut && `${convertSpeed(e.kph, unit).toFixed(1)} ${speedLabel(unit)}`,
          allOut && e.peakW > 0 && `peak ${e.peakW} W`,
          e.xp > 0 ? `+${e.xp} XP` : e.firstToday ? null : `${label} XP already earned today`,
        ]
          .filter(Boolean)
          .join(' · '),
        big: true,
      };
    }
    case 'segmentCanceled':
      return { title: `${e.name}: timing stopped`, sub: `Pausing ${SEGMENT_KINDS[e.segKind].say.stopped} cancels the attempt`, big: false };
  }
}

/** The one that's up now, if any. */
export function useNotice() {
  const feed = useGame((s) => s.questFeed);
  // in a workout or ramp test, the line under its readout already says a climb or sprint has started
  const inRun = useGame((s) => !!s.run);
  const [now, setNow] = useState(Date.now());
  const latest = feed.filter((e) => e.kind !== 'waystone').at(-1);
  const life = latest?.kind === 'segmentFinish' || latest?.kind === 'lap' ? FINISH_MS : SHOW_MS;
  useEffect(() => {
    if (!latest) return;
    setNow(Date.now());
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, latest.at + life - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [latest, life]);
  if (!latest || now - latest.at > life) return null;
  return inRun && latest.kind === 'segmentStart' ? null : latest;
}

export function QuestToasts() {
  const latest = useNotice();
  const unit = useGame((s) => s.profile.settings.speedUnit);
  if (!latest) return null;
  const t = text(latest, unit);
  return (
    <div key={latest.id} className={`rv-toast ${t.big ? 'big' : ''}`} role="status">
      <div className="rv-toast-title">{t.title}</div>
      {t.sub && <div className="rv-toast-sub">{t.sub}</div>}
    </div>
  );
}
