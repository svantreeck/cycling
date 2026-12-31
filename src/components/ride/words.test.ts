import { M_PER_FT, M_PER_MILE } from '../../units';
import { dist, gradeLabel, segClock, segGap, segTime, toGo, wayFacts } from './words';

const ft = (n: number) => toGo(n * M_PER_FT, 'mph');

describe('how far there is to go', () => {
  it('counts down in steps, finer when it is near', () => {
    expect([954, 612, 590, 224].map(ft)).toEqual(['950 ft', '600 ft', '600 ft', '200 ft']);
    expect([198, 91, 14, 2, 0].map(ft)).toEqual(['200 ft', '90 ft', '10 ft', '10 ft', '10 ft']);
    expect([655, 131, 96, 3].map((m) => toGo(m, 'kmh'))).toEqual(['660 m', '140 m', '100 m', '10 m']);
  });

  it('is in miles or kilometers from about a thousand feet or meters', () => {
    expect(ft(974)).toBe('950 ft');
    expect(ft(976)).toBe('0.2 mi');
    expect(toGo(M_PER_MILE * 0.63, 'mph')).toBe('0.6 mi');
    expect([989, 991, 2440].map((m) => toGo(m, 'kmh'))).toEqual(['980 m', '1.0 km', '2.4 km']);
  });
});

describe('the other numbers', () => {
  it('reads distances and slopes', () => {
    expect(dist(5777, 'mph')).toBe('3.59 mi');
    expect(dist(17_000, 'kmh', false)).toBe('17.0');
    expect([5.44, -2.06, 0].map(gradeLabel)).toEqual(['5.4%', '−2.1%', '0.0%']);
    expect(wayFacts({ lengthM: 17_864, climbM: 327.7 }, 'mph')).toBe('11.1 mi, 1,075 ft up');
  });

  it('gives sprints and hills their tenths, and climbs whole seconds', () => {
    expect(segClock(21.44, 'sprint')).toBe('0:21.4');
    expect(segClock(252.9, 'climb')).toBe('4:12');
    expect([segTime(21.5, 'sprint'), segTime(72.43, 'hill'), segTime(252.9, 'climb'), segTime(48.6, 'climb')]).toEqual(['21.5 s', '1:12.4', '4:12', '48 s']);
    expect([segGap(-0.44, 'sprint'), segGap(4.6, 'climb'), segGap(65, 'lap')]).toEqual(['0.4 s', '5 s', '1:05']);
  });
});
