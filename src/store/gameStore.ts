/**
 * The app's state, in one zustand store put together from its parts:
 *
 * - profileSlice: the rider's profile, and keeping it saved
 * - deviceSlice: connecting the trainer, a heart-rate monitor and a handlebar controller
 * - rideSlice: the ride, and the workout ridden in it (worked out in rideSession and finishRun)
 * - controlSlice: what the controller's buttons and the keyboard do
 */
import { create } from 'zustand';
import { createControlSlice, createSay, type ControlSlice } from './controlSlice';
import { createDeviceSlice, type DeviceSlice } from './deviceSlice';
import { createProfileSlice, type ProfileSlice } from './profileSlice';
import { createRideSlice, type RideSlice } from './rideSlice';
import { createTrainerLink } from './trainerLink';

export type Screen = 'home' | 'ride' | 'challenges' | 'garage' | 'settings';

/** The parts of the pages that have several. */
export interface Tabs {
  challenges: 'workouts' | 'plan' | 'rides';
  garage: 'looks' | 'levels' | 'achievements';
  settings: 'rider' | 'riding' | 'picture' | 'devices' | 'data' | 'about';
}

/** A workout, or without one a free ride. */
export interface WaitingRide {
  workoutId?: string;
}

interface ScreenSlice {
  screen: Screen;
  /** the part of a page that's open, or was last */
  tabs: Tabs;
  /** something that went wrong, to tell the rider */
  error: string | null;
  /** the Devices window */
  devicesOpen: boolean;
  /** the ride picked before there was a trainer to ride it on, which the Devices window goes on to start */
  rideWaiting: WaitingRide | null;

  /** On opening the app: keep a ride that was cut short last time. */
  recoverRide(): void;
  setScreen(s: Screen): void;
  /** Open a page at one of its parts. */
  openTab<P extends keyof Tabs>(page: P, tab: Tabs[P]): void;
  clearError(): void;
  /** Open or close the Devices window. `waiting`: the ride to start from there. Closing it forgets that ride. */
  setDevicesOpen(open: boolean, waiting?: WaitingRide): void;
  /** Done with the Devices window: close it, and start the ride that was waiting if the trainer is connected. */
  finishDevices(): void;
}

export type GameState = ScreenSlice & ProfileSlice & DeviceSlice & RideSlice & ControlSlice;

export const useGame = create<GameState>((set, get) => {
  const link = createTrainerLink(set, get);
  const say = createSay(set);
  // a tablet may close a page it has hidden without another word
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.addEventListener('pagehide', () => keepNow());
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && keepNow());
  }
  const { slice: profile, ...keep } = createProfileSlice(set, get);
  const { slice: ride, onSample, stand, steer, keepNow, recover } = createRideSlice(set, get, profile.profile, { link, ...keep });
  return {
    ...profile,
    ...ride,
    ...createDeviceSlice(set, get, { link, say, onSample, onNewTrainer: stand }),
    ...createControlSlice(set, get, { link, steer, say }),

    recoverRide: recover,

    screen: 'home',
    tabs: { challenges: 'workouts', garage: 'looks', settings: 'rider' },
    error: null,
    devicesOpen: false,
    rideWaiting: null,
    // the ride's own place is only there with a ride, or the summary of one
    setScreen: (screen) => set((s) => ({ screen: screen === 'ride' && !s.ride && !s.lastRide ? 'home' : screen })),
    openTab: (page, tab) => set((s) => ({ screen: page, tabs: { ...s.tabs, [page]: tab } })),
    clearError: () => set({ error: null }),
    setDevicesOpen: (devicesOpen, waiting) => set({ devicesOpen, rideWaiting: (devicesOpen && waiting) || null }),
    finishDevices: () => {
      const { rideWaiting, conn } = get();
      // the trainer's nearly there: wait for it, rather than forget the ride
      if (rideWaiting && conn === 'connecting') return;
      get().setDevicesOpen(false);
      if (!rideWaiting || conn !== 'connected') return;
      if (rideWaiting.workoutId) return get().startChallenge(rideWaiting.workoutId);
      get().startRide();
      set({ screen: 'ride' });
    },
  };
});

// Dev-only handle for debugging in the console: `game.getState()`.
if (import.meta.env.DEV) (globalThis as unknown as { game: typeof useGame }).game = useGame;
