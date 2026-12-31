import { next, type Layer } from './useLayers';

const ready = (key: string): Layer => ({ key, ready: true });
const coming = (key: string): Layer => ({ key, ready: false });

describe('the pictures on Home', () => {
  it('come in on top of the last one that was there', () => {
    expect(next([], 'a')).toEqual([coming('a')]);
    expect(next([ready('a')], 'b')).toEqual([ready('a'), coming('b')]);
  });

  it('leave out one that never got there', () => {
    expect(next([ready('a'), coming('b')], 'c')).toEqual([ready('a'), coming('c')]);
  });

  it("don't load one again that's still there", () => {
    expect(next([ready('a'), coming('b')], 'a')).toEqual([ready('a')]);
    expect(next([ready('a'), ready('b')], 'a')).toEqual([ready('b'), ready('a')]);
  });

  it('stay as they are when nothing has changed', () => {
    const layers = [ready('a')];
    expect(next(layers, 'a')).toBe(layers);
  });
});
