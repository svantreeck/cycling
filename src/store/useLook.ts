import { useMemo } from 'react';
import { lookOf, type Look } from '../game/look';
import { useGame } from './gameStore';

/** What the rider has on right now. */
export function useLook(): Look {
  const cosmetics = useGame((s) => s.profile.cosmetics);
  const level = useGame((s) => s.profile.levels.level);
  return useMemo(() => lookOf(cosmetics, level), [cosmetics, level]);
}
