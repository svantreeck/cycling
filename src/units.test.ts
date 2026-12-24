import { clock, cmToFtIn, convertSpeed, fmtClimb, ftInToCm, kgToLb, lbToKg, speedLabel, unitsFor } from './units';

describe('speed units', () => {
  it('converts km/h to mph', () => {
    expect(convertSpeed(40, 'kmh')).toBe(40);
    expect(convertSpeed(1.609344, 'mph')).toBeCloseTo(1);
    expect(convertSpeed(40, 'mph')).toBeCloseTo(24.85, 2);
  });
  it('labels units', () => {
    expect(speedLabel('kmh')).toBe('km/h');
    expect(speedLabel('mph')).toBe('mph');
  });
});

describe('climbing', () => {
  it('shows height climbed in feet with miles, metres with kilometres', () => {
    expect(fmtClimb(31, 'mph')).toBe('102 ft');
    expect(fmtClimb(31, 'kmh')).toBe('31 m');
    expect(fmtClimb(30.48, 'mph')).toBe('100 ft');
  });
});

describe('body units', () => {
  it('converts height both ways', () => {
    expect(cmToFtIn(177.8)).toEqual({ ft: 5, inch: 10 });
    expect(ftInToCm(5, 10)).toBeCloseTo(177.8, 5);
    expect(cmToFtIn(182.5)).toEqual({ ft: 6, inch: 0 }); // 71.85 in rounds up to 6'0", not 5'12"
  });
  it('converts weight both ways', () => {
    expect(kgToLb(81.65)).toBeCloseTo(180, 0);
    expect(lbToKg(180)).toBeCloseTo(81.65, 2);
  });
});

it('writes times with minutes and seconds, and hours when there are any', () => {
  expect([0, 42.9, 724, 3909, -3].map(clock)).toEqual(['0:00', '0:42', '12:04', '1:05:09', '0:00']);
});

describe('the units a new rider starts with', () => {
  it('are the ones used where they are', () => {
    expect(unitsFor('en-US')).toEqual({ speedUnit: 'mph', bodyUnit: 'imperial' });
    expect(unitsFor('en-GB')).toEqual({ speedUnit: 'mph', bodyUnit: 'metric' });
    expect(unitsFor('de-DE')).toEqual({ speedUnit: 'kmh', bodyUnit: 'metric' });
    expect(unitsFor('fr')).toEqual({ speedUnit: 'kmh', bodyUnit: 'metric' });
    expect(unitsFor('not a language')).toEqual({ speedUnit: 'mph', bodyUnit: 'imperial' });
  });
});
