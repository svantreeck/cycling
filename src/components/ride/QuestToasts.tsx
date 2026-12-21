/** Quest events as they happen: a small note for a waystone, a banner for a summit, a sprint finish or a lap. */
import { useEffect, useState } from 'react';
import { SEGMENT_KINDS } from '../../game/segments';
import { useGame } from '../../store/gameStore';
import type { QuestNotice } from '../../store/rideSlice';
import { convertSpeed, speedLabel, type SpeedUnit } from '../../units';
import { segClock, segGap } from './parts';

/** how long each notice stays up (ms) */
const SHOW_MS = 4000;
const FINISH_MS = 6000;

function text(e: QuestNotice, unit: SpeedUnit): { title: string; sub?: string; big: boolean } {
  switch (e.kind) {
    case 'waystone':
      return { title: `Waystone lit · +${e.xp} XP`, big: false };
    case 'lap':
      return {
        title: `Lap ${e.lap} complete${e.time ? ` · ${segClock(e.time.sec, 'lap')}` : ''}`,
        sub: [
          e.time && (e.time.prevBestSec == null ? 'Your first time: the lap to beat' : e.time.best ? `New best by ${segGap(e.time.prevBestSec - e.time.sec, 'lap')}!` : `Best ${segClock(e.time.prevBestSec, 'lap')}`),
          e.time && e.time.avgW > 0 && `${e.time.avgW} W average`,
          `+${e.xp} XP`,
        ]
          .filter(Boolean)
          .join(' · '),
        big: true,
      };
    case 'segmentStart': {
      const { say } = SEGMENT_KINDS[e.segKind];
      return { title: say.start(e.name), sub: e.bestSec != null ? `Your best: ${segClock(e.bestSec, e.segKind)}` : say.firstTry, big: true };
    }
    case 'segmentFinish': {
      const { say, label, allOut } = SEGMENT_KINDS[e.segKind];
      return {
        title: `${e.name} ${say.finished} · ${segClock(e.sec, e.segKind)}`,
        sub: [
          e.prevBestSec == null ? 'Your first time: the time to beat' : e.best ? `New best by ${segGap(e.prevBestSec - e.sec, e.segKind)}!` : `Best ${segClock(e.prevBestSec, e.segKind)}`,
          allOut && `${convertSpeed(e.kph, unit).toFixed(1)} ${speedLabel(unit)}`,
          allOut && e.peakW > 0 && `peak ${e.peakW} W`,
          e.xp > 0 ? `+${e.xp} XP` : e.firstToday ? null : `${label} XP already earned today`,
        ]
          .filter(Boolean)
          .join(' · '),
        big: true,
      };
    }
    case 'segmentCancelled':
      return { title: `${e.name}: timing stopped`, sub: `Pausing ${SEGMENT_KINDS[e.segKind].say.stopped} cancels the attempt`, big: false };
  }
}

export function QuestToasts() {
  const feed = useGame((s) => s.questFeed);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  // in a workout or ramp test, the line under its readout already says a climb or sprint has started
  const inRun = useGame((s) => !!s.run);
  const [now, setNow] = useState(Date.now());
  const latest = feed.at(-1);
  const life = latest?.kind === 'segmentFinish' || latest?.kind === 'lap' ? FINISH_MS : SHOW_MS;
  useEffect(() => {
    if (!latest) return;
    setNow(Date.now());
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, latest.at + life - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [latest, life]);
  if (!latest || now - latest.at > life) return null;
  if (inRun && latest.kind === 'segmentStart') return null;
  const t = text(latest, unit);
  return (
    <div key={latest.id} className={`rv-toast ${t.big ? 'big' : ''}`} role="status">
      <div className="rv-toast-title">{t.title}</div>
      {t.sub && <div className="rv-toast-sub">{t.sub}</div>}
    </div>
  );
}
