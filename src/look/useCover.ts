import { useEffect, useRef, type RefObject } from 'react';

/**
 * For what covers the whole page: nothing under it can be reached, with the keyboard or a screen reader either, and Escape
 * closes it. Notices are over it. The keyboard starts at what's marked `data-first` in it, without scrolling there, and goes
 * back to where it was after.
 */
export function useCover<T extends HTMLElement>(close: () => void): RefObject<T | null> {
  const cover = useRef<T>(null);
  useEffect(() => {
    const el = cover.current!;
    const root = el.parentElement!;
    const had = document.activeElement;
    el.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    const under = new Set<HTMLElement>();
    const hide = () => {
      for (const o of root.children) {
        if (!(o instanceof HTMLElement) || o === el || o.inert || o.matches('.notices')) continue;
        o.inert = true;
        under.add(o);
      }
    };
    hide();
    // a page may only just be coming
    const more = new MutationObserver(hide);
    more.observe(root, { childList: true });
    return () => {
      more.disconnect();
      for (const o of under) o.inert = false;
      if (had instanceof HTMLElement) had.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [close]);
  return cover;
}
