import { Emitter, type Trainer, type TrainerSample } from './trainer';

const TICK_MS = 250;
const CADENCE = 90;
/** how long power takes to follow a new wattage */
const LAG_SEC = 1.5;

/** A trainer for riding without one: its rider turns the pedals at 90 rpm and holds the watts asked for, in ERG the target. */
export class MockTrainer implements Trainer {
  readonly name = 'Simulator';
  readonly kind = 'mock' as const;
  readonly capabilities = { erg: true, simulation: true };

  private ergTarget: number | null = null;
  private samples = new Emitter<TrainerSample>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private t = 0;
  private power = 0;

  /** `riderWatts` is asked at every reading; at 0 the rider doesn't pedal, in ERG either */
  constructor(private riderWatts: () => number) {}

  async connect() {
    this.t = Date.now();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  async disconnect() {
    clearInterval(this.timer);
  }

  onSample(cb: (s: TrainerSample) => void) {
    return this.samples.on(cb);
  }

  /** It never drops out. */
  onDisconnect() {
    return () => {};
  }

  async setErgPower(watts: number) {
    this.ergTarget = Math.round(watts);
  }

  async setFreeRide() {
    this.ergTarget = null;
  }

  private tick() {
    this.t += TICK_MS;
    const rider = this.riderWatts();
    const pedaling = rider > 0;
    const target = pedaling ? this.ergTarget ?? rider : 0;
    this.power += (target - this.power) * (TICK_MS / 1000 / LAG_SEC);
    const noise = (Math.random() - 0.5) * 0.04 * target;
    const power = Math.max(0, Math.round(this.power + noise));
    const speedKph = Math.cbrt(power / 0.25) * 3.6;
    this.samples.emit({ t: this.t, power, cadence: pedaling ? CADENCE : 0, speedKph: Math.round(speedKph * 10) / 10 });
  }
}
