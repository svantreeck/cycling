import { ftInToCm, lbToKg } from '../../units';
import { fits, FTP, HEIGHT, WEIGHT } from './measures';

describe('FTP', () => {
  it('goes up and down to round numbers', () => {
    expect([FTP.by(220, 1), FTP.by(220, -1)]).toEqual([225, 215]);
    expect([FTP.by(243, 1), FTP.by(243, -1)]).toEqual([245, 240]);
  });
  it('can be typed to the watt', () => {
    expect(FTP.read('243')).toBe(243);
    expect(FTP.read('243.4')).toBe(243);
    expect(FTP.read('')).toBeNull();
    expect(FTP.read('a lot')).toBeNull();
    expect([49, 50, 600, 601].map((w) => fits(FTP, w))).toEqual([false, true, true, false]);
  });
});

describe('weight', () => {
  it('is in whole pounds or kilograms, whatever is kept', () => {
    expect(WEIGHT.imperial.show(81.6466)).toBe('180');
    expect(WEIGHT.imperial.by(81.6466, 1)).toBeCloseTo(lbToKg(181), 6);
    expect(WEIGHT.metric.show(81.6466)).toBe('82');
    expect(WEIGHT.metric.by(81.6466, -1)).toBe(81);
  });
  it('can be typed, with a comma as well', () => {
    expect(WEIGHT.metric.read('72,5')).toBe(72.5);
    expect(WEIGHT.imperial.read(' 165 ')).toBeCloseTo(74.84, 2);
  });
});

describe('height', () => {
  it('goes by the inch, over the foot', () => {
    const cm = ftInToCm(5, 11);
    expect(HEIGHT.imperial.show(cm)).toBe('5′ 11″');
    expect(HEIGHT.imperial.show(HEIGHT.imperial.by(cm, 1))).toBe('6′ 0″');
    expect(HEIGHT.imperial.show(HEIGHT.imperial.by(ftInToCm(6, 0), -1))).toBe('5′ 11″');
    expect(HEIGHT.metric.by(177.8, 1)).toBe(179);
  });
  it('can be typed any way there is, with digits only on a phone', () => {
    for (const text of ['5′ 10″', '5 10', "5'10", '510']) expect(HEIGHT.imperial.read(text)).toBeCloseTo(177.8, 6);
    expect(HEIGHT.imperial.read('6')).toBeCloseTo(182.88, 6);
    expect(HEIGHT.imperial.read('52')).toBeCloseTo(ftInToCm(5, 2), 6);
    for (const text of ['', '5 12', '5 100', 'tall']) expect(HEIGHT.imperial.read(text)).toBeNull();
    expect(fits(HEIGHT.imperial, HEIGHT.imperial.read('3 0')!)).toBe(false);
  });
});
