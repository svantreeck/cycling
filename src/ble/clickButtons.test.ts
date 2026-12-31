import { describe, expect, it } from 'vitest';
import { clickButtonFor, clickSides, mustHold, NO_SIDES } from './clickButtons';
import { BUTTON_ACTIONS, type PodInfo } from './zwiftClick';

const pod = (side: PodInfo['side'], state: PodInfo['state'] = 'connected'): PodInfo => ({
  id: side + state,
  name: 'Zwift Click',
  side,
  state,
  lock: 'unknown',
  battery: null,
  lastButtonAt: null,
});

describe('clickSides', () => {
  it('no pods: no sides', () => {
    expect(clickSides([])).toEqual(NO_SIDES);
  });
  it('one pod: its side; an unidentified one counts as the right', () => {
    expect(clickSides([pod('right')])).toEqual({ left: false, right: true });
    expect(clickSides([pod('left')])).toEqual({ left: true, right: false });
    expect(clickSides([pod('unknown')])).toEqual({ left: false, right: true });
  });
  it('two live pods: both sides, even before they are identified', () => {
    expect(clickSides([pod('unknown'), pod('unknown', 'reconnecting')])).toEqual({ left: true, right: true });
  });
  it('a locked left side does not count while the right is there, but is all there is without it', () => {
    const locked: PodInfo = { ...pod('left'), lock: 'locked' };
    expect(clickSides([pod('right'), locked])).toEqual({ left: false, right: true });
    expect(clickSides([pod('right'), { ...locked, lock: 'unlocked' }])).toEqual({ left: true, right: true });
    expect(clickSides([pod('right', 'reconnecting'), locked])).toEqual({ left: false, right: true });
    expect(clickSides([locked])).toEqual({ left: true, right: false });
  });
  it('lost pods do not count', () => {
    expect(clickSides([pod('right'), pod('left', 'lost')])).toEqual({ left: false, right: true });
  });
});

describe('clickButtonFor', () => {
  const both = { left: true, right: true };
  const right = { left: false, right: true };
  const left = { left: true, right: false };

  it('both sides: the natural button for each action', () => {
    expect(clickButtonFor('shiftDown', both)).toBe('b'); // as on the right side alone, so it's always the same one
    expect(clickButtonFor('harder', both)).toBe('y');
    expect(clickButtonFor('skip', both)).toBe('right');
  });
  it('right side only: B shifts down, A held down pauses, and nothing skips', () => {
    expect(clickButtonFor('shiftDown', right)).toBe('b');
    expect(clickButtonFor('skip', right)).toBeNull();
    expect(clickButtonFor('pause', right)).toBe('a');
    expect(mustHold('pause', 'a')).toBe(true);
    expect(mustHold('select', 'a')).toBe(false);
    expect(mustHold('pause', clickButtonFor('pause', both)!)).toBe(false);
    expect(clickButtonFor('undo', right)).toBe('a');
  });
  it('left side only: the D-pad, and nothing shifts up', () => {
    expect(clickButtonFor('shiftDown', left)).toBe('shiftUpLeft'); // −
    expect(clickButtonFor('harder', left)).toBe('up');
    expect(clickButtonFor('easier', left)).toBe('down');
    expect(clickButtonFor('shiftUp', left)).toBeNull();
    expect(clickButtonFor('undo', left)).toBeNull();
  });
  it('no controller: no hints', () => {
    expect(clickButtonFor('harder', NO_SIDES)).toBeNull();
  });
  it('every hinted button really does that action', () => {
    for (const a of ['shiftUp', 'shiftDown', 'harder', 'easier', 'skip', 'pause', 'resume', 'select'] as const) {
      for (const sides of [both, right, left]) {
        const b = clickButtonFor(a, sides);
        if (b && !mustHold(a, b)) expect(BUTTON_ACTIONS[b]).toBe(a === 'resume' ? 'pause' : a); // ◀ "pause" toggles, so it resumes too
      }
    }
  });
});
