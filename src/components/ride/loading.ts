import { create } from 'zustand';

/** How far the world is with being built: told by the 3D view, and shown on Home in place of Start, or over a ride that's under way. */
export interface Loading {
  /** 0…1 */
  share: number;
  doing: string;
  done: boolean;
  /** why it's loading again */
  note: string;
}

export const useLoading = create<Loading>(() => ({ share: 0, doing: '', done: false, note: '' }));
