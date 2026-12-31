import { useLayoutEffect, useRef } from 'react';

/** the font gets at least this much narrower, as a share of its full width, with each percent of `font-stretch`, down to its narrowest */
const NARROWER = 0.0082;
const NARROWEST = 75;
/** and nothing is set smaller than this share of its size: what's too long even then is cut off */
const SMALLEST = 0.75;
/** it's set again when it's still too wide, up to so many times, each a percent narrower */
const MORE = 4;

type Set = { stretch: string; size: string };
/** how texts have been set, by which block they're in and what they look like: all digits are equally wide, so a number that counts is measured once */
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
    // to a fraction of a pixel: that's enough to have the end cut off
    const wide = (of = el as Element) => of.getBoundingClientRect().width;
    const put = ({ stretch, size }: Set) => {
      el.style.fontStretch = stretch;
      el.style.fontSize = size;
    };
    const set = () => {
      const { parentElement: block } = el.parentElement!;
      const key = [Tag, className, block!.className, block!.parentElement?.className, say.replace(/\d/g, '0')].join('|');
      const how = known.get(key);
      if (how) return put(how);
      put(fitted(1));
      const { paddingLeft, paddingRight } = getComputedStyle(el.parentElement!);
      const room = wide(el.parentElement!) - parseFloat(paddingLeft) - parseFloat(paddingRight);
      // nothing to measure while it's hidden
      if (!(room > 0)) return;
      const share = room / wide();
      let found = fitted(share);
      put(found);
      // small type on a screen with large pixels doesn't get narrower quite evenly
      for (let less = 1; share < 1 && less <= MORE && wide() > room; less++) put((found = fitted(share * (1 - less / 100))));
      known.set(key, found);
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
