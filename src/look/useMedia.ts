import { useCallback, useSyncExternalStore } from 'react';

/** upright, and too narrow for things to be side by side */
export const PHONE = '(orientation: portrait) and (max-width: 500px)';

/** Is the screen like this now? For what a style sheet can't do: something else in the same place. */
export function useMedia(query: string): boolean {
  const listen = useCallback(
    (onChange: () => void) => {
      const media = matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(listen, () => matchMedia(query).matches);
}
