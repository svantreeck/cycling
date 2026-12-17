/** Quest events as they happen: a small note for a waystone, a banner for a summit. */
import { useEffect, useState } from 'react';
import { useGame, type QuestNotice } from '../../store/gameStore';
import { clock } from './parts';

/** how long each notice stays up (ms) */
const SHOW_MS = 4000;
const SUMMIT_MS = 6000;

function text(e: QuestNotice): { title: string; sub?: string; big: boolean } {
  switch (e.kind) {
    case 'waystone':
      return { title: `Waystone lit · +${e.xp} XP`, big: false };
    case 'lap':
      return { title: `Lap ${e.lap} complete · +${e.xp} XP`, sub: 'The loop carries on', big: true };
    case 'climbStart':
      return { title: `${e.name}: the climb begins`, sub: e.bestSec != null ? `Your best: ${clock(e.bestSec)}` : 'Ride to the summit arch for the time', big: true };
    case 'summit':
      return {
        title: `${e.name} conquered · ${clock(e.sec)}`,
        sub: [
          e.prevBestSec == null ? 'Your first time up: the time to beat' : e.best ? `New best by ${clock(e.prevBestSec - e.sec)}!` : `Best ${clock(e.prevBestSec)}`,
          e.xp > 0 ? `+${e.xp} XP` : e.firstToday ? null : 'Climb XP already earned today',
        ]
          .filter(Boolean)
          .join(' · '),
        big: true,
      };
    case 'climbCancelled':
      return { title: `${e.name}: timing stopped`, sub: 'Pausing on a climb cancels the attempt', big: false };
  }
}

export function QuestToasts() {
  const feed = useGame((s) => s.questFeed);
  const [now, setNow] = useState(Date.now());
  const latest = feed.at(-1);
  const life = latest?.kind === 'summit' ? SUMMIT_MS : SHOW_MS;
  useEffect(() => {
    if (!latest) return;
    setNow(Date.now());
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, latest.at + life - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [latest, life]);
  if (!latest || now - latest.at > life) return null;
  const t = text(latest);
  return (
    <div key={latest.id} className={`rv-toast ${t.big ? 'big' : ''}`} role="status">
      <div className="rv-toast-title">{t.title}</div>
      {t.sub && <div className="rv-toast-sub">{t.sub}</div>}
    </div>
  );
}
