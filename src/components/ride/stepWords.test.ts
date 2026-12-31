import { ChallengeRun } from '../../game/challengeEngine';
import { RAMP_TEST, WORKOUTS } from '../../game/challenges';
import { howLong, nextWords, offerFor, runWords, stepFacts } from './stepWords';

const FTP = 220;
/** a run of the workout, `sec` in and ridden as asked */
function at(id: string, sec: number) {
  const run = new ChallengeRun(id === RAMP_TEST.id ? RAMP_TEST : WORKOUTS.find((w) => w.id === id)!, FTP);
  run.start();
  for (let t = 0; t <= sec * 1000; t += 1000) run.update({ t, power: 200, cadence: 90 });
  return run;
}
const step = (run: ChallengeRun, label: string) => run.steps.findIndex((s) => s.label === label);
const next = (run: ChallengeRun) => nextWords({ run, runSnap: run.snapshot() });
// warm-up 10:00, opener 1:00, easy 2:00, then 10:00 at 98% and 5:00 easy
const THRESHOLD = 'wk-thr-3x10';
const WARM = 12 * 60 + 180;

describe('what A does with the picked step', () => {
  it('says where it goes, and how much it passes over', () => {
    const run = at(THRESHOLD, WARM + 30);
    const pick = (label: string) => offerFor(run, step(run, label));
    expect(pick('Recover')).toEqual({ say: 'Skip ahead', why: 'to the easy step' });
    expect(pick('Threshold 3/3')).toEqual({ say: 'Skip ahead', why: 'to threshold 3, passing 3 more' });
    expect(pick('Threshold 1/3')).toEqual({ say: 'Start over', why: 'threshold 1 from the top' });
    expect(pick('Opener')).toEqual({ say: 'Once more', why: 'the opener, then carry on' });
  });

  it('goes back to one that was skipped, but rides a finished one once more', () => {
    const run = at(THRESHOLD, WARM + 30);
    run.goTo(step(run, 'Threshold 2/3'));
    expect(offerFor(run, step(run, 'Threshold 1/3'))).toEqual({ say: 'Go back', why: 'to threshold 1, and on from there' });
    expect(offerFor(run, step(run, 'Opener'))).toMatchObject({ say: 'Once more' });
  });

  it('ends the cool-down after the last one, and offers nothing in a test', () => {
    const run = at(THRESHOLD, 10);
    expect(offerFor(run, run.steps.length)).toBeNull();
    run.goTo(run.steps.length - 1);
    expect(offerFor(run, run.steps.length)).toEqual({ say: 'Finish', why: 'without the rest of the cool-down' });
    expect(offerFor(at(RAMP_TEST.id, 10), 3)).toBeNull();
  });
});

it('a step by itself: how long, and what to ride it at with your own watts added', () => {
  const run = at(THRESHOLD, 10);
  const interval = run.steps[step(run, 'Threshold 2/3')];
  expect(stepFacts(interval, FTP, 0)).toBe('Threshold 2, 10:00 at 216 W');
  expect(stepFacts(interval, FTP, -10)).toBe('Threshold 2, 10:00 at 206 W');
  expect(stepFacts({ ...interval, hadMs: 90_000 }, FTP, 0)).toBe('Threshold 2, 8:30 at 216 W');
  const sprint = at('wk-sprint-6x10', 0);
  expect(stepFacts(sprint.steps[step(sprint, 'Sprint 2/6: seated')], FTP, 5)).toBe('Sprint 2, 0:10 all out');
  expect(runWords({ run, runSnap: run.snapshot() })).toBe(`step 1 of ${run.steps.length}, 1:02:50 to go`);
  const test = at(RAMP_TEST.id, 200);
  expect(runWords({ run: test, runSnap: test.snapshot() })).toBe('Ramp step 1, 0:40 left');
});

describe('what comes next', () => {
  it('is up from five seconds before a step until two after it has begun', () => {
    expect(next(at(THRESHOLD, WARM - 6))).toBeNull();
    expect(next(at(THRESHOLD, WARM - 5))).toMatchObject({ soon: true, say: 'Next, in 5 sec', big: '216 W', shifts: false, spoken: 'Next: 216 watts for 10 minutes' });
    expect(next(at(THRESHOLD, WARM - 1))).toMatchObject({ say: 'Next, in 1 sec' });
    expect(next(at(THRESHOLD, WARM + 1))).toMatchObject({ soon: false, say: 'Go, 10 minutes', big: '216 W' });
    expect(next(at(THRESHOLD, WARM + 2))).toBeNull();
    expect(next(at(THRESHOLD, WARM + 600))).toMatchObject({ say: 'Easy, 5 minutes', big: '121 W' });
  });

  it("isn't up at the very start, after the last step, while paused or after a change by the rider", () => {
    expect(next(at(THRESHOLD, 1))).toBeNull();
    const run = at(THRESHOLD, WARM + 1);
    run.setPaused(true);
    expect(next(run)).toBeNull();
    run.setPaused(false);
    run.skip();
    expect(next(run)).toBeNull();
    const last = at(THRESHOLD, 0);
    last.goTo(last.steps.length - 1);
    const { durationSec } = last.steps.at(-1)!;
    last.resume();
    for (let t = 0; t < (durationSec - 2) * 1000; t += 1000) last.update({ t, power: 100, cadence: 90 });
    expect(last.snapshot().stepRemainingSec).toBeLessThan(5);
    expect(next(last)).toBeNull();
  });

  it('says that the gears are back for a sprint', () => {
    const run = at('wk-sprint-6x10', 0);
    const first = step(run, 'Sprint 1/6: seated');
    run.goTo(first);
    expect(next(at('wk-sprint-6x10', run.steps.slice(0, first).reduce((a, s) => a + s.durationSec, 0) - 3))).toMatchObject({ say: 'Next, in 3 sec', big: 'Sprint', shifts: true, spoken: 'Next: sprint, all out for 10 seconds' });
  });
});

it('how long a step is, in words where there are any', () => {
  expect([240, 60, 30, 1, 150, 90].map(howLong)).toEqual(['4 minutes', '1 minute', '30 seconds', '1 second', '2:30', '1:30']);
});
