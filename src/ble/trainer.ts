export interface TrainerSample {
  /** ms timestamp */
  t: number;
  power: number;
  cadence: number;
  speedKph: number;
  /** this trainer doesn't measure cadence (`cadence` is 0): go by power instead */
  noCadence?: true;
}

/** Is the rider turning the pedals at `rpm` or faster? A trainer that can't say is judged by its power. */
export const pedallingAt = (s: Pick<TrainerSample, 'power' | 'cadence' | 'noCadence'>, rpm: number, minPower = 10) => (s.noCadence ? s.power >= minPower : s.cadence >= rpm);

export interface TrainerCapabilities {
  erg: boolean;
  simulation: boolean;
}

export type Unsubscribe = () => void;

export interface Trainer {
  readonly name: string;
  readonly kind: 'ftms' | 'cps' | 'mock';
  readonly capabilities: TrainerCapabilities;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  onSample(cb: (s: TrainerSample) => void): Unsubscribe;
  onDisconnect(cb: () => void): Unsubscribe;
  /** Hold the given wattage (ERG). No-op if unsupported. */
  setErgPower(watts: number): Promise<void>;
  /**
   * Release ERG: road simulation so the rider controls effort with gears.
   * `gradePct` is the simulated grade; virtual gears shift it (0 = flat road).
   */
  setFreeRide(gradePct?: number): Promise<void>;
}

/** Tiny typed event helper shared by trainer implementations. */
export class Emitter<T> {
  private listeners = new Set<(v: T) => void>();
  on(cb: (v: T) => void): Unsubscribe {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  emit(v: T) {
    for (const l of this.listeners) l(v);
  }
}
