import { fitted } from './Fit';

describe('a text that has to fit', () => {
  it('stays as it is when there is room', () => {
    expect(fitted(1)).toEqual({ stretch: '', size: '' });
    expect(fitted(1.4)).toEqual({ stretch: '', size: '' });
  });

  it('gets narrower first, by enough', () => {
    const { stretch, size } = fitted(0.9);
    expect(size).toBe('');
    // each percent makes it 0.83 to 0.96 % narrower, as measured in the browser
    expect(1 - (100 - parseInt(stretch)) * 0.0083).toBeLessThanOrEqual(0.9);
    expect(parseInt(stretch)).toBeGreaterThan(85);
  });

  it('then smaller, and never too small to read: the rest is cut off', () => {
    expect(fitted(0.7)).toEqual({ stretch: '75%', size: '88%' });
    expect(fitted(0.3)).toEqual({ stretch: '75%', size: '75%' });
  });
});
