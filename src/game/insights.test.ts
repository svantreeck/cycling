import type { Feel, RideLog } from './coach';
import { coachInsights, FTP_NUDGE_SNOOZE_DAYS, rideFeel, type InsightInput } from './insights';
import type { RideMetrics } from './rideMetrics';
import { getRoute } from './routes';

const NOW = new Date(2026, 10, 18, 12).getTime();
const DAY = 86_400_000;

function ride(daysBefore: number, opts: { metrics?: RideMetrics; feel?: Feel; id?: string; workoutFeel?: Feel } & Pick<RideLog, 'best20W' | 'simulated' | 'route'> = {}): RideLog {
  return {
    startedAt: NOW - daysBefore * DAY,
    durationSec: 3600,
    tss: 50,
    zoneSec: [0, 3600, 0, 0, 0, 0, 0],
    challenges: opts.id ? [{ id: opts.id, passed: true, feel: opts.workoutFeel }] : [],
    feel: opts.feel,
    metrics: opts.metrics,
    best20W: opts.best20W,
    simulated: opts.simulated,
    route: opts.route,
  };
}

const input = (rides: RideLog[], extra: Partial<InsightInput> = {}): InsightInput => ({
  ftp: 250,
  ftpHistory: [{ at: NOW - 70 * DAY, ftp: 250 }],
  rides,
  form: 0,
  ...extra,
});

const ids = (i: InsightInput) => coachInsights(i, NOW).map((x) => x.id);
const aer = (hr: number, watts = 170): RideMetrics => ({ aerobic: { sec: 1800, watts, hr } });
/** Zone 2 rides: four 4–7 weeks ago at `then` bpm, three in the last week at `now` bpm, all at 170 W. */
const hrTrend = (then: number, now: number) => [
  ...[49, 42, 35, 28].map((d) => ride(d, { metrics: aer(then) })),
  ...[6, 4, 2].map((d) => ride(d, { metrics: aer(now) })),
];

describe('check-in trends', () => {
  it("uses the ride's own check-in, else its workout's", () => {
    expect(rideFeel(ride(0, { feel: 'hard' }))).toBe('hard');
    expect(rideFeel(ride(0, { id: 'wk-z2-60', workoutFeel: 'easy' }))).toBe('easy');
    expect(rideFeel(ride(0))).toBeUndefined();
  });

  it('notices when the last three rides all felt really hard', () => {
    expect(ids(input([ride(5, { feel: 'hard' }), ride(3, { feel: 'hard' }), ride(1, { feel: 'hard' })]))).toContain('feel-hard');
  });

  it('a single hard ride, or an easier ride since, is not a trend', () => {
    expect(ids(input([ride(1, { feel: 'hard' })]))).not.toContain('feel-hard');
    expect(ids(input([ride(5, { feel: 'hard' }), ride(3, { feel: 'hard' }), ride(1, { feel: 'right' })]))).not.toContain('feel-hard');
  });
});

describe('heart rate at the same power', () => {
  it('suggests the FTP is low when Zone 2 heart rate has dropped', () => {
    const [i] = coachInsights(input(hrTrend(120, 112)), NOW);
    expect(i.id).toBe('ftp-low');
    expect(i.text).toContain('from 120 to 112 bpm');
    expect(i.raiseFtpTo).toBe(255); // +2%
  });

  it('a single low-heart-rate ride is not a trend', () => {
    const rides = [...[49, 42, 35, 28, 6, 4].map((d) => ride(d, { metrics: aer(120) })), ride(2, { metrics: aer(105) })];
    expect(ids(input(rides))).not.toContain('ftp-low');
  });

  it('only compares rides since the FTP was last set', () => {
    expect(ids(input(hrTrend(120, 112), { ftpHistory: [{ at: NOW - 10 * DAY, ftp: 250 }] }))).not.toContain('ftp-low');
  });

  it('reads low heart rate as fatigue when the rider is tired', () => {
    const got = ids(input(hrTrend(120, 112), { form: -25 }));
    expect(got).toContain('tired-hr');
    expect(got).not.toContain('ftp-low');
  });

  it('praises a smaller improvement without suggesting a new FTP', () => {
    expect(ids(input(hrTrend(120, 116)))).toEqual(['aerobic-up']);
  });

  it('"Not now" snoozes the FTP suggestion for a week', () => {
    expect(ids(input(hrTrend(120, 112), { ftpNudgeDismissedAt: NOW - 2 * DAY }))).not.toContain('ftp-low');
    expect(ids(input(hrTrend(120, 112), { ftpNudgeDismissedAt: NOW - (FTP_NUDGE_SNOOZE_DAYS + 1) * DAY }))).toContain('ftp-low');
  });

  it('interval workouts that keep feeling easy also suggest a low FTP, more so with heart rate', () => {
    const easy = [9, 7, 5].map((d) => ride(d, { id: 'wk-ss-2x10', workoutFeel: 'easy' }));
    expect(coachInsights(input(easy), NOW).find((x) => x.id === 'ftp-low')?.raiseFtpTo).toBe(255);
    expect(coachInsights(input([...hrTrend(120, 112), ...easy]), NOW).find((x) => x.id === 'ftp-low')?.raiseFtpTo).toBe(258); // +3%
  });

  it('notices heart rate drifting up on long rides', () => {
    const drift = (d: number) => ride(d, { metrics: { aerobic: { sec: 3000, watts: 170, hr: 125, drift: 7 } } });
    expect(ids(input([drift(8), drift(2)]))).toContain('aerobic-drift');
    expect(ids(input([drift(2)]))).not.toContain('aerobic-drift');
  });
});

describe('cadence against the rider’s own normal', () => {
  const cad = (c: RideMetrics['cadence']): RideMetrics => ({ cadence: c });
  const normal = (rpm: number) => [40, 35, 30, 26, 23].map((d) => ride(d, { metrics: cad({ easy: rpm }) }));

  it('flags grinding on hard efforts relative to the rider’s normal', () => {
    const rides = [...normal(90), ...[5, 3].map((d) => ride(d, { metrics: cad({ easy: 90, hard: 80 }) }))];
    const i = coachInsights(input(rides), NOW).find((x) => x.id === 'cadence-grind');
    expect(i?.text).toContain('usual 90');
  });

  it('the same cadence is fine for a rider whose normal is lower', () => {
    const rides = [...normal(84), ...[5, 3].map((d) => ride(d, { metrics: cad({ easy: 84, hard: 80 }) }))];
    expect(ids(input(rides))).not.toContain('cadence-grind');
  });

  it('flags cadence fading late in rides', () => {
    const rides = [...normal(88), ...[5, 3].map((d) => ride(d, { metrics: cad({ easy: 88, early: 89, late: 81 }) }))];
    expect(ids(input(rides))).toContain('cadence-fade');
  });

  it('flags easy-ride cadence slipping over weeks', () => {
    const rides = [...normal(90), ...[6, 4, 2].map((d) => ride(d, { metrics: cad({ easy: 83 }) }))];
    expect(ids(input(rides))).toContain('cadence-drop');
  });

  it('stays quiet for a week after a spin-ups workout', () => {
    const rides = [...normal(90), ...[5, 3].map((d) => ride(d, { metrics: cad({ easy: 90, hard: 80 }) })), ride(1, { id: 'wk-z2-cadence' })];
    expect(ids(input(rides))).not.toContain('cadence-grind');
  });
});

describe('power held for 20 minutes', () => {
  const held = (best20W: number, daysBefore = 0, simulated = false) => ride(daysBefore, { best20W, simulated });
  const power = (rides: RideLog[], extra: Partial<InsightInput> = {}) => coachInsights(input(rides, extra), NOW).find((x) => x.id === 'ftp-power');

  it('puts the FTP at 95% of it', () => {
    expect(power([held(275)])).toMatchObject({ raiseFtpTo: 261, text: 'You held 275 W for 20 minutes today. That puts your FTP at about 261 W, up from 250 W.' });
  });

  it('goes by the best effort of the last three weeks', () => {
    expect(power([held(275, 9), held(240, 2)])?.raiseFtpTo).toBe(261);
    expect(power([held(275, 25), held(240, 2)])).toBeUndefined();
  });

  it('an easier effort says nothing: the FTP never goes down', () => {
    expect(power([held(262)])).toBeUndefined();
    expect(power([held(150)])).toBeUndefined();
  });

  it("leaves out the simulator's", () => {
    expect(power([held(900, 0, true)])).toBeUndefined();
  });

  it('is settled once the FTP is set, or by "Not now", until a new effort', () => {
    const set = { ftpHistory: [{ at: NOW - DAY, ftp: 250 }] };
    expect(power([held(275, 2)], set)).toBeUndefined();
    expect(power([held(275, 2)], { ftpNudgeDismissedAt: NOW - DAY })).toBeUndefined();
    expect(power([held(275, 2), held(278)], { ftpNudgeDismissedAt: NOW - DAY })?.raiseFtpTo).toBe(264);
  });

  it('asks whether it was you after a big jump', () => {
    expect(power([held(275)])?.text).not.toContain('if that was you');
    expect(power([held(320)])?.text).toContain('if that was you');
  });

  it("takes the place of the guess from heart rate, and counts when you're tired", () => {
    expect(ids(input([...hrTrend(120, 112), held(275)]))).not.toContain('ftp-low');
    expect(power([held(275)], { form: -25 })?.raiseFtpTo).toBe(261);
  });
});

describe('the same climb, week by week', () => {
  const climb = getRoute('emberwood').segments.find((s) => s.kind === 'climb')!;
  const up = (daysBefore: number, avgW: number, simulated = false) => ride(daysBefore, { simulated, route: { id: 'emberwood', segments: [{ id: climb.id, kind: 'climb', sec: 1400, avgW }] } });

  it('says how much harder you rode it than the time before', () => {
    const got = coachInsights(input([up(7, 233), up(0, 242)]), NOW).find((x) => x.id === 'climb-up');
    const before = new Date(NOW - 7 * DAY).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    expect(got?.text).toBe(`You rode ${climb.name} at 242 W today, up 9 W on the time before (233 W on ${before}).`);
  });

  it('keeps quiet about an easier one, a first one, and the simulator', () => {
    for (const rides of [[up(7, 233), up(0, 225)], [up(0, 242)], [up(7, 233), up(0, 900, true)], [up(7, 233), up(0, 242), ride(0)]]) expect(ids(input(rides))).not.toContain('climb-up');
  });
});
