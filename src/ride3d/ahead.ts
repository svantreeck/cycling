/**
 * What the graphics card is to know for a ride can take it half a minute to work out, the first time. So it's told what
 * will be asked of it while the rider is still on another page, from a list made when the app was built (bake.ts).
 * Whatever isn't ready by the time they ride, the scene waits for, as it does for anything that's not in the list.
 */
import { isIOS } from '../device';
import type { Settings } from '../settings';
import { openCard } from './card';
import type { Ways } from './known';
import { levelFor } from './quality';

/** where the lists are, by what they're called. In development there are none: what they say would soon be out of date. */
const LISTS: Record<string, string> = import.meta.env.PROD ? import.meta.glob<string>('/baked/ways-*.bin', { query: '?url', import: 'default', eager: true }) : {};

/** Have the graphics card work out all that a ride will need, until it's `stopped`. */
export async function workOutAhead({ sky, graphics }: Pick<Settings, 'sky' | 'graphics'>, stopped: () => boolean) {
  const list = LISTS[`/baked/ways-${isIOS() ? 'ios' : 'other'}-${sky}-${levelFor(graphics)}.bin`];
  if (!list) return;
  const { ok, body } = await fetch(list, { cache: 'force-cache' });
  if (!ok || !body) return;
  const text = await new Response(body.pipeThrough(new DecompressionStream('gzip'))).text();
  if (stopped()) return;
  // all it says is the same everywhere, but for how a canvas likes its colors
  const ways = JSON.parse(text.replaceAll('bgra8unorm', navigator.gpu.getPreferredCanvasFormat())) as Ways;
  await (await openCard()).known.ahead(ways, stopped);
}
