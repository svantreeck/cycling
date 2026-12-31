import { useEffect, useState } from 'react';
import { useGame } from '../../store/gameStore';

/** A ride that's been picked waits for the world, with Home still up around the loading (`held`). Then it begins, and Home goes (`leaving`). */
export type Phase = 'held' | 'leaving' | null;

/** what goes slowest on Home takes this long, and a little (ms) */
const LEAVING_MS = 550;

export function usePhase(): Phase {
  const held = useGame((s) => !!s.ride && s.held);
  const riding = useGame((s) => !!s.ride && s.screen === 'ride');
  const [phase, setPhase] = useState<Phase>(null);
  // while it's drawn, not after, or Home would be gone for a moment
  const next = held ? 'held' : phase && riding ? 'leaving' : null;
  if (next !== phase) setPhase(next);
  useEffect(() => {
    if (phase !== 'leaving') return;
    const t = setTimeout(() => setPhase(null), LEAVING_MS);
    return () => clearTimeout(t);
  }, [phase]);
  return next;
}
