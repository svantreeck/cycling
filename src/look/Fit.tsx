import { useLayoutEffect, useRef } from 'react';

/** the font gets at least this much narrower, as a share of its full width, with each percent of `font-stretch`, down to its narrowest */
const NARROWER = 0.0082;
const NARROWEST = 75;
/** and nothing is set smaller than this share of its size: what's too long even then is cut off */
const SMALLEST = 0.75;

type Set = { stretch: string; size: string };
/** how texts have been set, by where they are and what they look like: all digits are equally wide, so a number that counts is measured once */
const known = new Map<string, Set>();
/** the texts on the screen, to be set anew when it changes size, and once the font is there */
const shown = new Set<() => void>();
const again = () => {
  known.clear();
  for (const set of shown) set();
};
if (typeof window !== 'undefined') {
  window.addEventListener('resize', again);
  document.fonts?.addEventListener('loadingdone', again);
}

/** How to set a text that's to take up this `share` of its width: narrower type first, then smaller. */
export function fitted(share: number): Set {
  if (share >= 1) return { stretch: '', size: '' };
  const stretch = Math.max(NARROWEST, Math.floor(100 - (1 - share) / NARROWER));
  const size = Math.max(SMALLEST, share / (1 - (100 - NARROWEST) * NARROWER));
  return { stretch: `${stretch}%`, size: size < 1 ? `${Math.floor(size * 100)}%` : '' };
}

/**
 * One line of text that never outgrows the block it's in. The blocks are as wide as they are, whatever they say; a text
 * that's too long is set in narrower type, then smaller, and at last cut off.
 */
export function Fit({ as: Tag = 'span', className = '', children: text }: { as?: 'span' | 'b' | 'strong' | 'p' | 'h1' | 'h2'; className?: string; children: string | number }) {
  const line = useRef<HTMLSpanElement>(null);
  const say = String(text);
  useLayoutEffect(() => {
    const el = line.current!;
    const set = () => {
      const key = `${Tag} ${className} ${say.replace(/\d/g, '0')}`;
      let how = known.get(key);
      if (!how) {
        el.style.fontStretch = el.style.fontSize = '';
        const [room, wide] = [el.parentElement!.clientWidth, el.getBoundingClientRect().width];
        // nothing to measure while it's hidden
        if (!room) return;
        known.set(key, (how = fitted(room / wide)));
      }
      el.style.fontStretch = how.stretch;
      el.style.fontSize = how.size;
    };
    set();
    shown.add(set);
    return () => void shown.delete(set);
  }, [Tag, className, say]);
  return (
    <Tag className={`fit ${className}`}>
      <span ref={line}>{say}</span>
    </Tag>
  );
}
