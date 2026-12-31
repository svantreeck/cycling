import { ChallengeRun, type Reading, type TrainerCommand } from './challengeEngine';
import { stateOf } from './stepList';
import { isTest, LIBRARY, RAMP_TEST, WORKOUTS, challengeById, riddenName, mainSetStress, totalDurationSec, trainingStress, type Challenge, FIRST_SPIN } from './challenges';

const FTP = 200;

/** Feed the run 1 Hz samples from `fn(elapsedSec, run)` until it's done or maxSec passes. */
function ride(
  run: ChallengeRun,
  fn: (sec: number, run: ChallengeRun) => Partial<Reading>,
  maxSec = 7200,
) {
  const cmds: TrainerCommand[] = [...run.start()];
  for (let sec = 0; sec <= maxSec && !run.done; sec++) {
    const s = { t: sec * 1000, power: 0, cadence: 90, ...fn(sec, run) };
    cmds.push(...run.update(s));
  }
  return cmds;
}

/** Rider who holds whatever the trainer asks (ERG) at 90 rpm. */
const obedient = (_: number, run: ChallengeRun) => ({ power: run.snapshot().targetWatts ?? 0, cadence: 90 });

const simple: Challenge = {
  id: 'test',
  name: 'Test',
  description: '',
  xpReward: 100,
  steps: [
    { label: 'wu', kind: 'warmup', durationSec: 10, mode: 'erg', targetPctFtp: 50 },
    { label: 'w1', kind: 'work', durationSec: 10, mode: 'erg', targetPctFtp: 120 },
    { label: 'r1', kind: 'rest', durationSec: 10, mode: 'erg', targetPctFtp: 50 },
    { label: 'w2', kind: 'work', durationSec: 10, mode: 'erg', targetPctFtp: 120 },
    { label: 'cd', kind: 'cooldown', durationSec: 10, mode: 'erg', targetPctFtp: 40 },
  ],
  workout: { category: 'endurance', focus: 'Zone 2', trains: ['endurance'], tss: 10, rung: 1, rungs: 1 },
};

describe('ChallengeRun: a workout, start to finish', () => {
  it('passes when every interval is completed and emits ERG targets per step', () => {
    const run = new ChallengeRun(simple, FTP);
    const cmds = ride(run, obedient);
    const s = run.snapshot();
    expect(s.result?.passed).toBe(true);
    expect(s.status).toBe('done');
    const ergWatts = cmds.filter((c) => c.type === 'erg').map((c) => (c as { watts: number }).watts);
    expect(ergWatts).toEqual([100, 240, 100, 240, 80]);
    expect(cmds[cmds.length - 1]).toEqual({ type: 'free' });
  });

  it("ending before the last interval doesn't count; ending during the cool-down keeps the pass", () => {
    const a = new ChallengeRun(simple, FTP);
    ride(a, obedient, 15);
    a.abort();
    expect(a.snapshot().result).toMatchObject({ passed: false, aborted: true });

    const b = new ChallengeRun(simple, FTP);
    ride(b, obedient, 42);
    expect(b.snapshot().status).toBe('cooldown');
    expect(b.abort()).toEqual([{ type: 'free' }]);
    expect(b.snapshot().result?.passed).toBe(true);
  });

  it('handles big sample gaps (time warp) without skipping step commands', () => {
    const run = new ChallengeRun(simple, FTP);
    run.start();
    run.update({ t: 0, power: 100, cadence: 90 });
    const cmds = run.update({ t: 5000, power: 100, cadence: 90 });
    expect(cmds).toEqual([]);
    const cmds2 = run.update({ t: 10000, power: 100, cadence: 90 });
    expect(cmds2).toEqual([{ type: 'erg', watts: 240 }]);
  });
});

describe('ChallengeRun: ramp test', () => {
  it('computes FTP as 75% of best minute when the rider cracks', () => {
    const run = new ChallengeRun(RAMP_TEST, FTP);
    // Rider holds ERG until target exceeds 320 W, then cadence collapses.
    ride(run, (_sec, r) => {
      const target = r.snapshot().targetWatts ?? 0;
      return target > 320 ? { power: 150, cadence: 30 } : { power: target, cadence: 90 };
    });
    const res = run.snapshot().result!;
    // Steps: 100,112,...; last held step ≤ 320 is 316 W (50+6*18 = 158% → 316 W).
    expect(res.bestMinutePower).toBe(316);
    expect(res.newFtp).toBe(237);
    expect(res.passed).toBe(true);
    expect(run.snapshot().status).not.toBe('running');
  });

  it('a short dip in cadence is not a crack; 5 s below 50 rpm is, on ramp steps only', () => {
    const dip = (from: number, sec: number) => {
      const run = new ChallengeRun(RAMP_TEST, FTP);
      ride(run, (t, r) => ({ ...obedient(t, r), cadence: t > from && t <= from + sec ? 45 : 90 }), 180 + 60 * 5);
      return run.snapshot();
    };
    expect(dip(400, 4)).toMatchObject({ status: 'running', crackSec: 0 });
    expect(dip(400, 5).status).toBe('cooldown');
    expect(dip(60, 30).status).toBe('running'); // the warm-up
  });

  it("'I'm done' ends the ramp into cooldown with ERG cooldown target", () => {
    const run = new ChallengeRun(RAMP_TEST, FTP);
    ride(run, obedient, 180 + 60 * 5);
    const cmds = run.abort();
    expect(cmds).toEqual([{ type: 'erg', watts: 90 }]);
    expect(run.snapshot().status).toBe('cooldown');
    expect(run.snapshot().result?.newFtp).toBeGreaterThan(0);
  });

  it('stopping before 3 ramp steps fails the test and says the FTP stays as it is', () => {
    const run = new ChallengeRun(RAMP_TEST, FTP);
    ride(run, obedient, 180 + 60 * 1 + 30);
    run.abort();
    const res = run.snapshot().result!;
    expect(res.passed).toBe(false);
    expect(res.reason).toContain(`stays at ${FTP} W`);
    expect(res.reason).not.toContain('new FTP');
  });
});

describe('workouts', () => {
  const wk = simple;

  it('never cracks: stopping pedaling pauses the clock, and the workout resumes after', () => {
    const run = new ChallengeRun(wk, FTP);
    // stop for 60 s in the middle of the first work step
    ride(run, (sec, r) => ({ ...obedient(sec, r), cadence: sec >= 12 && sec < 72 ? 0 : 90 }));
    const s = run.snapshot();
    expect(s.result?.passed).toBe(true);
    expect(s.totalElapsedSec).toBeCloseTo(50, 0);
  });

  it('reports paused in the snapshot and does not advance', () => {
    const run = new ChallengeRun(wk, FTP);
    run.start();
    run.update({ t: 0, power: 100, cadence: 90 });
    run.update({ t: 3000, power: 100, cadence: 90 });
    run.update({ t: 6000, power: 0, cadence: 0 });
    expect(run.snapshot()).toMatchObject({ paused: true, stepElapsedSec: 3 });
    run.update({ t: 7000, power: 100, cadence: 85 });
    expect(run.snapshot()).toMatchObject({ paused: false, stepElapsedSec: 4 });
  });

  it('ending early is an abort, not a failure', () => {
    const run = new ChallengeRun(wk, FTP);
    ride(run, obedient, 15);
    run.abort();
    expect(run.snapshot().result).toMatchObject({ passed: false, aborted: true, reason: 'Workout ended early.' });
  });

  it('catalog: unique ids, warm-up first, cool-down last, every step has a target, sensible TSS', () => {
    const ids = new Set(WORKOUTS.map((w) => w.id));
    expect(ids.size).toBe(WORKOUTS.length);
    for (const w of WORKOUTS) {
      expect(challengeById(w.id)).toBe(w);
      expect(w.steps.every((s) => s.targetPctFtp != null)).toBe(true);
      // Only sprints use free resistance, and only for the sprint itself.
      const free = w.steps.filter((s) => s.mode === 'free');
      if (w.workout.category === 'sprint') expect(free.every((s) => s.kind === 'effort')).toBe(true);
      else expect(free).toEqual([]);
      expect(w.steps[0].kind).toBe('warmup');
      expect(w.steps[w.steps.length - 1].kind).toBe('cooldown');
      expect(w.workout.tss).toBe(trainingStress(w.steps));
      expect(w.workout.tss).toBeGreaterThan(5);
      expect(w.workout.tss).toBeLessThan(150);
    }
  });

  it('catalog: work in each category stays in its power zone', () => {
    const band: Partial<Record<string, [number, number]>> = {
      tempo: [76, 90],
      sweetspot: [88, 94],
      threshold: [95, 105],
      vo2max: [106, 120],
      anaerobic: [121, 200],
    };
    for (const w of WORKOUTS) {
      const work = w.steps.filter((s) => s.kind === 'work');
      const b = w.workout.focus === 'Zone 2' ? [56, 75] : band[w.workout.category];
      if (!b) continue;
      for (const s of work) {
        expect(s.targetPctFtp, `${w.id} ${s.label}`).toBeGreaterThanOrEqual(b[0]);
        expect(s.targetPctFtp, `${w.id} ${s.label}`).toBeLessThanOrEqual(b[1]);
      }
    }
  });

  it('catalog: every category is a ladder of 3+ rungs ordered by main-set stress, with a ≤35-min option', () => {
    const cats = new Set(WORKOUTS.map((w) => w.workout.category));
    expect([...cats].sort()).toEqual(['anaerobic', 'endurance', 'sprint', 'sweetspot', 'tempo', 'threshold', 'vo2max']);
    for (const cat of cats) {
      const ladder = WORKOUTS.filter((w) => w.workout.category === cat).sort((a, b) => a.workout.rung - b.workout.rung);
      expect(ladder.length, cat).toBeGreaterThanOrEqual(3);
      expect(ladder.map((w) => w.workout.rung)).toEqual(ladder.map((_, i) => i + 1));
      expect(ladder.every((w) => w.workout.rungs === ladder.length)).toBe(true);
      for (let i = 1; i < ladder.length; i++) expect(mainSetStress(ladder[i].steps)).toBeGreaterThanOrEqual(mainSetStress(ladder[i - 1].steps));
      expect(ladder.some((w) => totalDurationSec(w) <= 35 * 60), `${cat} short option`).toBe(true);
    }
  });

  it('catalog: every fitness system is trained, and sweet spot counts for tempo and threshold', () => {
    const trained = new Set(WORKOUTS.flatMap((w) => w.workout.trains));
    expect([...trained].sort()).toEqual(['anaerobic', 'endurance', 'tempo', 'threshold', 'vo2max']);
    for (const w of WORKOUTS.filter((w) => w.workout.category === 'sweetspot')) expect(w.workout.trains).toEqual(['tempo', 'threshold']);
  });

  it('sprint workouts release the trainer for each sprint and complete', () => {
    const run = new ChallengeRun(challengeById('wk-sprint-6x10')!, FTP);
    const cmds = ride(run, (_, r) => ({ power: r.snapshot().targetWatts ?? 600, cadence: 100 }));
    expect(run.snapshot().result?.passed).toBe(true);
    expect(cmds.filter((c) => c.type === 'free').length).toBeGreaterThanOrEqual(6);
  });

  it('trainingStress: one hour at FTP is 100', () => {
    expect(trainingStress([{ label: '', kind: 'work', durationSec: 3600, mode: 'erg', targetPctFtp: 100 }])).toBe(100);
  });

});

describe('rider controls', () => {
  const wk = simple;
  const start = (c: Challenge) => {
    const run = new ChallengeRun(c, FTP);
    run.start();
    for (let sec = 0; sec <= 11; sec++) run.update({ t: sec * 1000, power: 100, cadence: 90 }); // into w1 (120% = 240 W)
    return run;
  };

  it('adjustments move ERG targets by watts, and carry into later steps', () => {
    const run = start(wk);
    expect(run.snapshot().targetWatts).toBe(240);
    expect(run.nudgeWatts(5)).toEqual([{ type: 'erg', watts: 245 }]);
    run.nudgeWatts(5);
    expect(run.snapshot()).toMatchObject({ offsetW: 10, targetWatts: 250 });
    expect(run.skip()).toEqual([{ type: 'erg', watts: 110 }]); // r1: 100 W + 10 W
  });

  it('adjustments are clamped to ±100 W', () => {
    const run = start(wk);
    for (let i = 0; i < 30; i++) run.nudgeWatts(10);
    expect(run.snapshot()).toMatchObject({ offsetW: 100, targetWatts: 340 });
  });

  it('skip jumps to the next step and can finish the workout', () => {
    const run = start(wk);
    expect(run.skip()).toEqual([{ type: 'erg', watts: 100 }]); // r1
    expect(run.snapshot().step.label).toBe('r1');
    run.skip(); // w2
    run.skip(); // cd (last scored step done → passed)
    expect(run.snapshot().result?.passed).toBe(true);
    run.skip();
    expect(run.done).toBe(true);
  });

  it('undo after a skip returns to the exact spot, even after several quick skips', () => {
    const run = start(wk); // 1 s into w1
    run.skip(); // r1
    run.skip(); // w2
    expect(run.snapshot().undo).toEqual({ to: 'w1' });
    expect(run.undo()).toEqual([{ type: 'erg', watts: 240 }]);
    expect(run.snapshot()).toMatchObject({ stepIndex: 1, stepElapsedSec: 1, undo: null });
    expect(run.undo()).toEqual([]); // nothing left to undo
  });

  it('undo re-opens a workout that a skip into the cool-down marked complete', () => {
    const run = start(wk);
    run.goTo(4); // cd: passes over w1, r1, w2
    expect(run.snapshot().result?.passed).toBe(true);
    run.undo();
    expect(run.snapshot()).toMatchObject({ stepIndex: 1, status: 'running', result: null });
  });

  it('undo expires after 20 s of riding, but not while stopped', () => {
    const run = start(wk);
    run.skip();
    for (let sec = 12; sec <= 40; sec++) run.update({ t: sec * 1000, power: 0, cadence: 0 }); // stopped: clock paused
    expect(run.snapshot().undo).not.toBeNull();
    for (let sec = 41; sec <= 62; sec++) run.update({ t: sec * 1000, power: 100, cadence: 90 });
    expect(run.snapshot().undo).toBeNull();
  });

  it('pause releases the trainer and stops the clock until resumed', () => {
    const run = start(wk);
    expect(run.setPaused(true)).toEqual([{ type: 'free' }]);
    const before = run.snapshot().stepElapsedSec;
    for (let sec = 12; sec <= 15; sec++) run.update({ t: sec * 1000, power: 0, cadence: 60 });
    expect(run.snapshot()).toMatchObject({ manualPause: true, paused: true, targetWatts: null, stepElapsedSec: before });
    expect(run.setPaused(false)).toEqual([{ type: 'erg', watts: 240 }]);
    for (let sec = 16; sec <= 17; sec++) run.update({ t: sec * 1000, power: 240, cadence: 90 });
    expect(run.snapshot().stepElapsedSec).toBe(before + 2);
  });

  it('the ramp test stays fixed: no adjustments, skips, jumps or pauses', () => {
    const run = start(RAMP_TEST);
    const { targetWatts } = run.snapshot();
    expect(run.adjustable).toBe(false);
    expect(run.nudgeWatts(5)).toEqual([]);
    expect(run.skip()).toEqual([]);
    expect(run.changeAt(3)).toBeNull();
    expect(run.goTo(3)).toEqual([]);
    expect(run.undo()).toEqual([]);
    expect(run.setPaused(true)).toEqual([]);
    expect(run.snapshot()).toMatchObject({ stepIndex: 0, targetWatts });
  });
});

describe('going to another step', () => {
  /** two intervals with an easy step between them, a minute each */
  const plan: Challenge = { ...simple, steps: simple.steps.map((s) => ({ ...s, durationSec: 60 })) };
  /** a run at `sec`, ridden as asked */
  const at = (sec: number) => {
    const run = new ChallengeRun(plan, FTP);
    ride(run, obedient, sec);
    return run;
  };
  let t = 0;
  /** and `sec` more, as asked */
  const on = (run: ChallengeRun, sec: number) => {
    // the clock starts anew, so that the time in between doesn't count
    run.resume();
    for (let i = 0; i <= sec && !run.done; i++) run.update({ t: (t += 1000), power: run.snapshot().targetWatts ?? 0, cadence: 90 });
  };
  /** the list as the bars show it: the step you're in, then done, skipped (hollow) and still to do */
  const list = (run: ChallengeRun) => run.steps.map((s, i) => `${s.label}${{ now: '*', done: '+', skipped: '-', todo: '' }[stateOf(run.steps, run.snapshot().stepIndex, i)]}`).join(' ');
  const place = (run: ChallengeRun) => [run.snapshot().step.label, run.snapshot().stepElapsedSec];

  it('ahead: what is passed over is hollow, but not one that was all but done', () => {
    const run = at(80); // 20 s into w1
    expect(run.changeAt(4)).toBe('skip');
    run.goTo(4);
    expect(list(run)).toBe('wu+ w1- r1- w2- cd*');
    const late = at(116); // 4 s to go
    late.goTo(3);
    expect(list(late)).toBe('wu+ w1+ r1- w2* cd');
    expect(late.snapshot().stepElapsedSec).toBe(0);
  });

  it('starts one over', () => {
    const run = at(80);
    expect(run.changeAt(1)).toBe('over');
    expect(run.goTo(1)).toEqual([{ type: 'erg', watts: 240 }]);
    expect(place(run)).toEqual(['w1', 0]);
    expect(list(run)).toBe('wu+ w1* r1 w2 cd');
  });

  it('back to one that was skipped, and on from there', () => {
    const run = at(80);
    run.goTo(3);
    on(run, 70); // w2, then into the cool-down
    expect(list(run)).toBe('wu+ w1- r1- w2+ cd*');
    expect(run.snapshot()).toMatchObject({ status: 'cooldown', result: { passed: true } });
    expect(run.changeAt(1)).toBe('back');
    run.goTo(1);
    // w2 as well: it comes after the ones that were left out
    expect(list(run)).toBe('wu+ w1* r1 w2 cd');
    expect(run.snapshot()).toMatchObject({ status: 'running', result: null, stepElapsedSec: 0 });
  });

  it('once more, and then the easy step from its beginning', () => {
    const run = at(130); // 10 s into r1
    expect(run.changeAt(1)).toBe('again');
    expect(run.goTo(1)).toEqual([{ type: 'erg', watts: 240 }]);
    expect(list(run)).toBe('wu+ w1+ w1* r1 w2 cd');
    expect(place(run)).toEqual(['w1', 0]);
    on(run, 60);
    expect(place(run)).toEqual(['r1', 0]);
    expect(list(run)).toBe('wu+ w1+ w1+ r1* w2 cd');
  });

  it('once more out of the middle of a hard one: an easy step comes along, then that one goes on where it was', () => {
    const run = at(200); // 20 s into w2
    run.goTo(1);
    expect(list(run)).toBe('wu+ w1+ r1+ w1* r1 w2 cd');
    on(run, 60);
    expect(place(run)).toEqual(['r1', 0]);
    on(run, 60);
    expect(place(run)).toEqual(['w2', 20]);
    on(run, 40);
    expect(run.snapshot()).toMatchObject({ status: 'cooldown', result: { passed: true } });
    // the last seconds of one aren't worth coming back for
    const late = at(236);
    late.goTo(1);
    expect(list(late)).toBe('wu+ w1+ r1+ w2+ w1* cd');
    on(late, 60);
    expect(late.snapshot().step.label).toBe('cd');
  });

  it('a workout that is complete stays so with one more, also when that one is cut short', () => {
    const run = at(250); // into the cool-down
    run.goTo(3);
    expect(list(run)).toBe('wu+ w1+ r1+ w2+ w2* cd');
    expect(run.snapshot()).toMatchObject({ result: { passed: true } });
    on(run, 5);
    run.abort();
    expect(run.snapshot().result).toMatchObject({ passed: true, aborted: false });
  });

  it('going back leaves out what was put in after it', () => {
    const run = at(80);
    run.goTo(3); // over w1 and r1
    on(run, 70);
    run.goTo(3); // w2 once more, out of the cool-down
    expect(list(run)).toBe('wu+ w1- r1- w2+ w2* cd');
    run.goTo(1);
    expect(list(run)).toBe('wu+ w1* r1 w2 cd');
  });

  it('can end in the cool-down, and only there', () => {
    const run = at(130);
    expect([run.lastPick, run.changeAt(5)]).toEqual([4, null]);
    on(run, 120); // into the cool-down
    expect([run.lastPick, run.changeAt(5)]).toEqual([5, 'finish']);
    expect(run.goTo(5)).toEqual([{ type: 'free' }]);
    expect(run.done).toBe(true);
    expect(run.snapshot().result).toMatchObject({ passed: true });
  });

  it('can always be undone: the list, the place and the time are as they were', () => {
    for (const to of [1, 2, 3, 4]) {
      const run = at(200);
      const [was, before] = [run.steps, run.snapshot()];
      run.goTo(to);
      expect(run.snapshot().undo).toEqual({ to: 'w2' });
      on(run, 5);
      run.undo();
      expect(run.steps, `after going to ${to}`).toBe(was);
      expect(run.snapshot()).toMatchObject({ stepIndex: before.stepIndex, stepElapsedSec: before.stepElapsedSec, status: 'running', result: null, undo: null });
    }
  });

  it('is the way on for someone who has paused', () => {
    const run = at(80);
    run.setPaused(true);
    expect(run.goTo(3)).toEqual([{ type: 'erg', watts: 240 }]);
    expect(run.snapshot()).toMatchObject({ manualPause: false, paused: false, targetWatts: 240 });
  });
});

describe('the FTP test in the workout list', () => {
  it('sits in its own category, after the workouts, and is the only test', () => {
    expect(LIBRARY.filter((c) => c.workout.category === 'ftp')).toEqual([RAMP_TEST]);
    expect(LIBRARY.filter(isTest)).toEqual([RAMP_TEST]);
    expect(LIBRARY).toHaveLength(WORKOUTS.length + 1);
  });
});

describe('retired challenges', () => {
  it("can't be started, but past rides still name them", () => {
    expect(challengeById('tabata')).toBeUndefined();
    expect(riddenName('tabata')).toBe('Twenty-Tens');
    expect(riddenName('wk-z2-60')).toBe('Endurance 60');
    expect(riddenName('ramp-test')).toBe('Ramp Test');
    expect(riddenName('no-such-ride')).toBeUndefined();
  });
});

describe("a trainer that doesn't measure cadence", () => {
  const blind = (_: number, run: ChallengeRun) => ({ power: run.snapshot().targetWatts ?? 0, cadence: 0, noCadence: true as const });

  it('rides a workout by its power, and still pauses when that stops', () => {
    const run = new ChallengeRun(simple, FTP);
    ride(run, (sec, r) => (sec >= 5 && sec < 10 ? { power: 0, cadence: 0, noCadence: true } : blind(sec, r)), 12);
    expect(run.snapshot().totalElapsedSec).toBe(7);
    expect(run.snapshot().paused).toBe(false);
    ride(run, blind);
    expect(run.snapshot().result?.passed).toBe(true);
  });

  it('ends a ramp test when the rider stops, not as it starts', () => {
    const run = new ChallengeRun(RAMP_TEST, FTP);
    ride(run, (sec, r) => (sec < 600 ? blind(sec, r) : { power: 20, cadence: 0, noCadence: true }), 620);
    expect(run.snapshot()).toMatchObject({ status: 'cooldown', result: { passed: true } });
  });
});

it('the tips are short enough to be read while riding', () => {
  for (const { tip } of [...FIRST_SPIN.steps, ...RAMP_TEST.steps]) if (tip) expect(tip.length, tip).toBeLessThanOrEqual(100);
  expect(FIRST_SPIN.steps.every((s) => s.tip)).toBe(true);
});
