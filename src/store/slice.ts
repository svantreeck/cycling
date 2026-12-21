/** What every part of the store gets to work with. */
import type { StoreApi } from 'zustand';
import type { GameState } from './gameStore';

export type SetState = StoreApi<GameState>['setState'];
export type GetState = StoreApi<GameState>['getState'];

export function errorMessage(e: unknown): string {
  if (e instanceof DOMException && e.name === 'NotFoundError') return 'No device selected.';
  if (e instanceof Error) return e.message;
  // Some browsers (e.g. Bluefy on iOS) reject with bare codes; say where it came from.
  console.warn('Bluetooth error', e);
  return `Bluetooth error: ${typeof e === 'object' ? JSON.stringify(e) : String(e)}`;
}
