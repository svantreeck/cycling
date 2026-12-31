import type { Screen } from '../../store/gameStore';

/** Where you are once what covered the page is gone. */
export const BACK_TO: Record<Screen, string> = { home: 'back to Home', challenges: 'back to Train', garage: 'back to the garage', settings: 'back to Settings', ride: 'how your ride went' };
