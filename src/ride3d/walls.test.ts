import type { Step } from '../game/challenges';
import { getRoute } from '../game/routes';
import { AHEAD_SEC, FREE_AHEAD_M, gradeColor, stepFrac, wallsAhead } from './walls';

const route = getRoute('emberwood');
const steps: Step[] = [
  { label: 'Warm up', kind: 'rest', durationSec: 120, mode: 'erg', targetPctFtp: 55 },
  { label: 'Block', kind: 'work', durationSec: 60, mode: 'erg', targetPctFtp: 100 },
  { label: 'Sprint', kind: 'effort', durationSec: 15, mode: 'free' },
  { label: 'Cool down', kind: 'rest', durationSec: 600, mode: 'erg', targetPctFtp: 50 },
];

describe('workout walls', () => {
  it('lay the steps ahead out at the current speed, starting where the rider is', () => {
    const w = wallsAhead({ route, d: 1000, v: 10, ftp: 200, workout: { steps, stepIndex: 0, stepElapsedSec: 100, offsetW: 0 } });
    expect(w[0].fromM).toBe(1000);
    expect(w[0].toM).toBe(1200); // 20 s left at 10 m/s
    expect(w[1].toM).toBe(1800); // then a minute
    expect(w[1].frac).toBeCloseTo(1, 5);
    // each wall starts where the last ended: no gaps
    for (let i = 1; i < w.length; i++) expect(w[i].fromM).toBe(w[i - 1].toM);
    // and they stop about AHEAD_SEC of riding ahead
    expect(w.at(-1)!.toM).toBeCloseTo(1000 + AHEAD_SEC * 10, -1);
  });

  it("include the rider's harder/easier adjustment, and show free sprints tall", () => {
    expect(stepFrac(steps[1], 200, 20)).toBeCloseTo(1.1, 5);
    expect(stepFrac(steps[2], 200, 20)).toBe(1.5);
  });

  it('show the ERG target in free-ride ERG, and the gradient in Sim', () => {
    const erg = wallsAhead({ route, d: 0, v: 8, ftp: 200, ergWatts: 180 });
    expect(erg).toHaveLength(1);
    expect(erg[0].frac).toBeCloseTo(0.9, 5);
    const sim = wallsAhead({ route, d: 4000, v: 8, ftp: 200 });
    expect(sim.at(-1)!.toM - sim[0].fromM).toBe(FREE_AHEAD_M);
    // on Emberpeak the walls are tall and warm
    const avg = sim.reduce((a, s) => a + s.frac, 0) / sim.length;
    expect(avg).toBeGreaterThan(0.45);
    expect(sim.filter((s) => ['#ffd54f', '#ff9800', '#e53935'].includes(s.color)).length).toBeGreaterThan(sim.length * 0.8);
    expect(gradeColor(-5)).toBe('#4fc3f7');
  });

  it('carry on across the start line into the next lap', () => {
    const sim = wallsAhead({ route, d: route.lengthM - 100, v: 8, ftp: 200 });
    expect(sim.at(-1)!.toM).toBeGreaterThan(route.lengthM + 500);
  });
});
