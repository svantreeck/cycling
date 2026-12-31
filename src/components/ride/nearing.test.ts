import { Nearing, readOut } from './nearing';

/** Ride toward a place: `speedAt(t)` m/s after t seconds, asked ten times a second. What was said, each once, with how long it stood (s). */
function ride(fromM: number, speedAt: (t: number) => number) {
  const nearing = new Nearing();
  const said: { n: number; unit: string; sec: number }[] = [];
  let left = fromM;
  for (let t = 0; left > 0 && t < 300; t += 0.1) {
    const mps = speedAt(t);
    const { n, unit } = nearing.say('fork', left, mps, 'mph', t * 1000);
    if (said.at(-1)?.n !== +n) said.push({ n: +n, unit, sec: 0 });
    said.at(-1)!.sec += 0.1;
    left -= mps * 0.1;
  }
  return said;
}
const down = (from: number) => Array.from({ length: from }, (_, i) => from - i);

describe('the count to a junction', () => {
  it.each([
    ['at an easy speed', 6],
    ['at a normal one', 9],
    ["at the simulator's 1000 W", 14.5],
    ['down a mountain', 22],
  ])('%s says each second once, for a second, and is at 1 on getting there', (_, mps) => {
    const said = ride(mps * 20 - 0.1, () => mps);
    expect(said.map((s) => s.n)).toEqual(down(20));
    for (const s of said) expect(s.sec).toBeCloseTo(1, 0);
  });

  it("doesn't go up and down with a speed that wobbles", () => {
    // by 8 % either way, as when each pedal stroke counts
    const said = ride(9 * 20, (t) => 9 * (1 + 0.08 * Math.sin(t * 5) + 0.03 * Math.sin(t * 17)));
    expect(said.map((s) => s.n)).toEqual(down(said[0].n));
    expect(Math.min(...said.map((s) => s.sec))).toBeGreaterThan(0.25);
    expect(said.at(-1)!.n).toBe(1);
  });

  it('runs faster for someone who speeds up, and still ends at 1', () => {
    const said = ride(8 * 20, (t) => 8 + t * 0.5);
    expect(said.map((s) => s.n)).toEqual([...said.map((s) => s.n)].sort((a, b) => b - a));
    expect(said.at(-1)!.n).toBe(1);
    expect(said.at(-1)!.sec).toBeGreaterThan(0.8);
  });

  it('goes back up only for someone who has really slowed down', () => {
    const nearing = new Nearing();
    let now = 0;
    const at = (leftM: number, mps: number) => nearing.say('fork', leftM, mps, 'mph', (now += 5000)).n;
    expect(at(100, 10)).toBe('10');
    expect(at(99, 8.5)).toBe('10');
    expect(at(98, 6.5)).toBe('15');
  });

  it("is a distance for someone who has all but stopped, and doesn't flip to and fro", () => {
    const nearing = new Nearing();
    let now = 0;
    const at = (mps: number) => nearing.say('fork', 70, mps, 'mph', (now += 20_000));
    expect(at(1.9)).toEqual({ n: '250', unit: 'ft' });
    expect(at(2.2).unit).toBe('ft');
    expect(at(1.8).unit).toBe('ft');
    expect(at(3.1)).toEqual({ n: '23', unit: 'sec' });
    expect(at(2.2).unit).toBe('sec');
  });

  it('starts afresh for another place', () => {
    const nearing = new Nearing();
    expect(nearing.say(1, 20, 10, 'mph', 0).n).toBe('2');
    expect(nearing.say(2, 35, 10, 'mph', 100).n).toBe('4');
  });

  it('can be read out', () => {
    expect(readOut({ n: '9', unit: 'sec' })).toBe('9 seconds');
    expect(readOut({ n: '1', unit: 'sec' })).toBe('1 second');
    expect(readOut({ n: '250', unit: 'ft' })).toBe('250 feet');
  });
});
