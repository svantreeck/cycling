import { vi } from 'vitest';
import { HOLD_MS } from './ble/zwiftClick';
import { listenToKeys } from './keys';

type Listener = (e: KeyboardEvent) => void;

function keyboard() {
  const on: Record<string, Listener> = {};
  const got: string[] = [];
  const stop = listenToKeys(
    (a) => got.push(a),
    () => got.push('close'),
    { addEventListener: (type: string, f: Listener) => void (on[type] = f), removeEventListener: (type: string) => void delete on[type] } as unknown as Window,
  );
  const event = (key: string, more: object) => ({ key, target: null, preventDefault: () => {}, ...more }) as unknown as KeyboardEvent;
  return { got, stop, on, down: (key: string, more = {}) => on.keydown(event(key, more)), up: (key: string) => on.keyup(event(key, {})) };
}

describe('the keyboard', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('does what the buttons do', () => {
    const k = keyboard();
    ['=', '-', ']', '[', 'n', 'p', 'u', 'N', 'x'].forEach((key) => k.down(key));
    expect(k.got).toEqual(['shiftUp', 'shiftDown', 'harder', 'easier', 'skip', 'pause', 'undo', 'skip']);
    k.down('Escape');
    expect(k.got.at(-1)).toBe('close');
  });

  it('tells a press of A from a hold, like the Click', () => {
    const k = keyboard();
    k.down('a');
    expect(k.got).toEqual([]);
    k.up('a');
    expect(k.got).toEqual(['select']);
    k.down('a');
    // a key that's kept down repeats itself
    k.down('a', { repeat: true });
    vi.advanceTimersByTime(HOLD_MS);
    k.down('a', { repeat: true });
    expect(k.got).toEqual(['select', 'hold']);
    k.up('a');
    expect(k.got).toEqual(['select', 'hold']);
  });

  it('forgets about a held A when the window loses it, or it stops listening', () => {
    const k = keyboard();
    k.down('a');
    k.on.blur(null as never);
    vi.advanceTimersByTime(HOLD_MS);
    k.down('a');
    k.stop();
    vi.advanceTimersByTime(HOLD_MS);
    expect(k.got).toEqual([]);
    expect(k.on).toEqual({});
  });

  it("leaves what's typed into a field alone, and the browser's own shortcuts", () => {
    const k = keyboard();
    k.down('n', { target: { tagName: 'INPUT' } });
    k.down('a', { metaKey: true });
    k.up('a');
    expect(k.got).toEqual([]);
  });
});
