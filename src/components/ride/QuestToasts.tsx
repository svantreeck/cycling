/** Quest events as they happen: a small note for a waystone, a banner for a summit or a sprint finish. */
import { useEffect, useState } from 'react';
import { useGame } from '../../store/gameStore';
import type { QuestNotice } from '../../store/rideSlice';
import type { SpeedUnit } from '../../store/persistence';
import { convertSpeed, speedLabel } from '../../units';
import { segClock, segGap } from './parts';

/** how long each notice stays up (ms) */
const SHOW_MS = 4000;
const FINISH_MS = 6000;

function text(e: QuestNotice, unit: SpeedUnit): { title: string; sub?: string; big: boolean } {
  switch (e.kind) {
    case 'waystone':
      return { title: `Waystone lit · +${e.xp} XP`, big: false };
    case 'lap':
      return { title: `Lap ${e.lap} complete · +${e.xp} XP`, sub: 'The loop carries on', big: true };
    case 'climbStart':
      return { title: `${e.name}: the climb begins`, sub: e.bestSec != null ? `Your best: ${segClock(e.bestSec, 'climb')}` : 'Ride to the summit arch for the time', big: true };
    case 'sprintStart':
      return { title: `GO! ${e.name}`, sub: e.bestSec != null ? `Your best: ${segClock(e.bestSec, 'sprint')}` : 'Flat out to the finish line', big: true };
    case 'summit':
    case 'sprintFinish': {
      const kind = e.kind === 'summit' ? 'climb' : 'sprint';
      return {
        title: `${e.name} ${kind === 'climb' ? 'conquered' : 'done'} · ${segClock(e.sec, kind)}`,
        sub: [
          e.prevBestSec == null ? 'Your first time: the time to beat' : e.best ? `New best by ${segGap(e.prevBestSec - e.sec, kind)}!` : `Best ${segClock(e.prevBestSec, kind)}`,
          kind === 'sprint' && `${convertSpeed(e.kph, unit).toFixed(1)} ${speedLabel(unit)}`,
          kind === 'sprint' && e.peakW > 0 && `peak ${e.peakW} W`,
          e.xp > 0 ? `+${e.xp} XP` : e.firstToday ? null : `${kind === 'climb' ? 'Climb' : 'Sprint'} XP already earned today`,
        ]
          .filter(Boolean)
          .join(' · '),
        big: true,
      };
    }
    case 'climbCancelled':
      return { title: `${e.name}: timing stopped`, sub: 'Pausing on a climb cancels the attempt', big: false };
    case 'sprintCancelled':
      return { title: `${e.name}: timing stopped`, sub: 'Pausing in a sprint cancels the attempt', big: false };
  }
}

export function QuestToasts() {
  const feed = useGame((s) => s.questFeed);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  // in a workout or ramp test, the line under its readout already says a climb or sprint has started
  const inRun = useGame((s) => !!s.run);
  const [now, setNow] = useState(Date.now());
  const latest = feed.at(-1);
  const life = latest?.kind === 'summit' || latest?.kind === 'sprintFinish' ? FINISH_MS : SHOW_MS;
  useEffect(() => {
    if (!latest) return;
    setNow(Date.now());
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, latest.at + life - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [latest, life]);
  if (!latest || now - latest.at > life) return null;
  if (inRun && (latest.kind === 'sprintStart' || latest.kind === 'climbStart')) return null;
  const t = text(latest, unit);
  return (
    <div key={latest.id} className={`rv-toast ${t.big ? 'big' : ''}`} role="status">
      <div className="rv-toast-title">{t.title}</div>
      {t.sub && <div className="rv-toast-sub">{t.sub}</div>}
    </div>
  );
}
