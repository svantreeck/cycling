import { useEffect, useState } from 'react';

/** what's new has come in over what was there after this long (ms): `.layers` in home.css, and a little */
const IN_MS = 300;

export interface Layer {
  key: string;
  /** it's there to be seen */
  ready: boolean;
}

/** The pictures to have on the page for `key`: on top the new one, from when it's needed, and what's seen until then. */
export function next(layers: Layer[], key: string): Layer[] {
  if (layers.at(-1)?.key === key) return layers;
  const seen = layers.filter((l) => l.ready);
  return [...seen.filter((l) => l.key !== key), seen.find((l) => l.key === key) ?? { key, ready: false }];
}

/** What to show for `key`, where it takes a while to be ready. What was shown before stays under it until it has come in. */
export function useLayers(key: string) {
  const [layers, setLayers] = useState<Layer[]>(() => next([], key));
  const now = next(layers, key);
  if (now !== layers) setLayers(now);
  const covered = now.length > 1 && now.at(-1)!.ready;
  useEffect(() => {
    if (!covered) return;
    const t = setTimeout(() => setLayers((l) => l.slice(-1)), IN_MS);
    return () => clearTimeout(t);
  }, [covered, key]);
  const ready = (of: string) => setLayers((ls) => ls.map((l) => (l.key === of && !l.ready ? { ...l, ready: true } : l)));
  return { layers: now, ready };
}
