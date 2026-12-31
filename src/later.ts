import { createElement, lazy, useState, type ComponentType } from 'react';

/**
 * A part of the app in a file of its own, which comes when the part is first shown, or before, with `fetch`.
 *
 * That's React's `lazy`, but for a file that has come already. `lazy` only finds that out a moment after it has shown that
 * there's nothing yet, and React then keeps the part back until that has been on show for 300 ms, so the page doesn't flicker.
 */
export function later<P extends object>(get: () => Promise<ComponentType<P>>) {
  let come: ComponentType<P> | undefined;
  const fetch = async () => (come = await get());
  const Coming = lazy(async () => ({ default: await fetch() }));
  function Later(props: P) {
    // which of the two is settled when it's first shown: React would start it afresh if that changed
    const [It] = useState<ComponentType<P>>(() => come ?? (Coming as unknown as ComponentType<P>));
    return createElement(It, props);
  }
  return Object.assign(Later, { fetch });
}
