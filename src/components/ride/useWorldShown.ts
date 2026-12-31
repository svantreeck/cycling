import { useEffect } from 'react';
import { useGame } from '../../store/gameStore';

/** Tell a ride that's waiting for it that the world is in view, or that there won't be one. */
export function useWorldShown(shown: boolean) {
  const setWorldShown = useGame((s) => s.setWorldShown);
  useEffect(() => {
    if (!shown) return;
    setWorldShown(true);
    return () => setWorldShown(false);
  }, [shown, setWorldShown]);
}
