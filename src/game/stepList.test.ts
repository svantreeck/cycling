import { WORKOUTS, type Step } from './challenges';
import { listOf, onceMore, restOf, skipTo, stateOf, stepName, stepTitle, toTheEnd } from './stepList';

const by = (id: string) => listOf(WORKOUTS.find((w) => w.id === id)!.steps);
/** the labels of what's put in to ride `pick` once more at `at` */
const added = (id: string, pick: string, at: string) => {
  const steps = by(id);
  const find = (label: string) => steps.findIndex((s) => s.label === label);
  const next = onceMore(steps, find(pick), find(at));
  expect(next.filter((s) => !s.extra)).toEqual(steps);
  expect(new Set(next.map((s) => s.id)).size).toBe(next.length);
  return next.filter((s) => s.extra).map((s) => `${s.label} ${s.durationSec}`);
};

describe("a step ridden once more", () => {
  it('brings its easy step along before another hard one, as long as the workout has it', () => {
    expect(added('wk-thr-3x10', 'Threshold 1/3', 'Threshold 3/3')).toEqual(['Threshold 1/3 600', 'Recover 300']);
    expect(added('wk-sprint-6x10', 'Sprint 1/6: seated', 'Sprint 3/6: seated')).toEqual(['Sprint 1/6: seated 10', 'Recover, then shift to a big gear 180']);
    // a warm-up's easy step has another name for what it is
    expect(added('wk-thr-3x10', 'Opener', 'Threshold 1/3')).toEqual(['Opener 60', 'Easy 120']);
  });

  it('and none where nothing hard follows, or where the workout itself rides on', () => {
    expect(added('wk-thr-3x10', 'Threshold 1/3', 'Recover')).toEqual(['Threshold 1/3 600']);
    expect(added('wk-z2-60', 'Endurance 1/2', 'Endurance 2/2')).toEqual(['Endurance 1/2 1380']);
    expect(added('wk-thr-ou', 'Block 1/3 · under', 'Block 2/3 · over 2/3')).toEqual(['Block 1/3 · under 120']);
    expect(added('wk-tempo-45', 'Tempo 1/3', 'Tempo 3/3')).toEqual(['Tempo 1/3 900']);
  });
});

it('the time to go counts what is put in, and only the rest of a step that was left', () => {
  const steps = listOf([1, 2, 3].map((n): Step => ({ label: `${n}`, kind: 'work', durationSec: 60 * n, mode: 'erg', targetPctFtp: 60 })));
  expect(toTheEnd(steps, 0, 20)).toBe(20 + 120 + 180);
  steps[2].hadMs = 45_000;
  expect([restOf(steps[2]), toTheEnd(steps, 0, 20)]).toEqual([135, 20 + 120 + 135]);
});

it('a skipped step is only hollow behind you', () => {
  const steps = skipTo(by('wk-thr-3x10'), 2, 4);
  expect([1, 2, 3, 4, 5].map((i) => stateOf(steps, 4, i))).toEqual(['done', 'skipped', 'skipped', 'now', 'todo']);
});

it('steps have names that fit in a sentence', () => {
  const name = (label: string, kind: Step['kind'] = 'work') => stepName({ label, kind, durationSec: 60, mode: 'erg' });
  expect(name('Threshold 2/3')).toBe('threshold 2');
  expect(name('Sweet spot 1/4')).toBe('sweet spot 1');
  expect(name('VO₂max 5/6')).toBe('VO₂max 5');
  expect(name('Sprint 3/9: from 60 rpm, big gear', 'effort')).toBe('sprint 3');
  expect(name('Spin-up: 100+ rpm')).toBe('spin-up');
  expect(name('Block 1/3 · over 2/3')).toBe('block 1, over 2');
  expect(name('Block 1/3 · 88%')).toBe('block 1, 88%');
  expect(name('Set 2/3 · 11/13')).toBe('set 2, number 11');
  expect(name('Recover, then shift to a big gear', 'rest')).toBe('the easy step');
  expect(name('Warm up', 'warmup')).toBe('the warm-up');
  expect(name('Opener', 'warmup')).toBe('the opener');
  expect(name('Easy', 'warmup')).toBe('the easy step');
  expect(name('Cool down', 'cooldown')).toBe('the cool-down');
  expect(stepTitle({ label: 'Float', kind: 'rest', durationSec: 15, mode: 'erg' })).toBe('Easy step');
  expect(stepTitle({ label: 'VO₂max 5/6', kind: 'work', durationSec: 180, mode: 'erg' })).toBe('VO₂max 5');
  // none of the app's own is left with a slash or a dot in it
  for (const { steps } of WORKOUTS) for (const s of steps) expect(stepTitle(s)).toMatch(/^[A-Z][^/·:]*$/);
});
