import { useMemo, useSyncExternalStore } from 'react';
import { useGame, type GameState } from '../../store/gameStore';

/** what depends on the time is worked out this often (ms), and at every change in the store */
const EVERY_MS = 100;

let now = Date.now();
const asks = new Set<() => void>();
let stop: (() => void) | undefined;

function begin() {
  const ask = () => {
    now = Date.now();
    for (const a of [...asks]) a();
  };
  ask();
  const off = useGame.subscribe(ask);
  const timer = setInterval(ask, EVERY_MS);
  return () => {
    off();
    clearInterval(timer);
  };
}

function subscribe(ask: () => void) {
  asks.add(ask);
  stop ??= begin();
  return () => {
    asks.delete(ask);
    if (asks.size) return;
    stop?.();
    stop = undefined;
  };
}

/**
 * What `of` makes of the game at this moment: plain values, or an object of them. The rider rides on between the trainer's
 * readings and notices run out, so it's asked again all the time, but a component is only drawn again when the answer is another.
 */
export function useNow<T>(of: (s: GameState, now: number) => T): T {
  const answer = useSyncExternalStore(subscribe, () => JSON.stringify(of(useGame.getState(), asks.size ? now : (now = Date.now()))) ?? 'null');
  return useMemo(() => JSON.parse(answer) as T, [answer]);
}
