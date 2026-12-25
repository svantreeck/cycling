/** Things to try before they're for everyone. */
const WORLD_KEY = 'cyclingquest.world';

/**
 * The four routes joined up, with a fifth land (game/world), is offered only where the app was once opened with `?world` at the end of its
 * address; `?world=0` puts it away again.
 */
export function worldOffered(): boolean {
  try {
    const q = new URLSearchParams(location.search).get('world');
    if (q === '0') localStorage.removeItem(WORLD_KEY);
    else if (q != null) localStorage.setItem(WORLD_KEY, '1');
    return localStorage.getItem(WORLD_KEY) === '1';
  } catch {
    return false;
  }
}
