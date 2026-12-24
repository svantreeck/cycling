import { stepColor, type Step } from '../game/challenges';
import { getRoute } from '../game/routes';
import { AHEAD_M, AHEAD_SEC, gradeAhead, gradeColor, isFlat, stepFrac, stepGuideColor, GuideEaser, guideAhead } from './guide';

const route = getRoute('emberwood');
const steps: Step[] = [
  { label: 'Warm up', kind: 'rest', durationSec: 120, mode: 'erg', targetPctFtp: 55 },
  { label: 'Block', kind: 'work', durationSec: 60, mode: 'erg', targetPctFtp: 100 },
  { label: 'Sprint', kind: 'effort', durationSec: 15, mode: 'free' },
  { label: 'Cool down', kind: 'rest', durationSec: 600, mode: 'erg', targetPctFtp: 50 },
];

describe('what is coming', () => {
  it('lays the steps ahead out at the current speed, starting where the rider is', () => {
    const w = guideAhead({ d: 1000, v: 10, ftp: 200, workout: { steps, stepIndex: 0, stepElapsedSec: 100, offsetW: 0 } });
    expect(w[0].fromM).toBe(1000);
    expect(w[0].toM).toBe(1200); // 20 s left at 10 m/s
    expect(w[1].toM).toBe(1800); // then a minute
    expect(w[1].frac).toBeCloseTo(1, 5);
    // each starts where the last ended: no gaps
    for (let i = 1; i < w.length; i++) expect(w[i].fromM).toBe(w[i - 1].toM);
    // and they stop about AHEAD_SEC of riding ahead
    expect(w.at(-1)!.toM).toBeCloseTo(1000 + AHEAD_SEC * 10, -1);
  });

  it("includes the rider's harder/easier adjustment, and shows free sprints as all-out", () => {
    expect(stepFrac(steps[1], 200, 20)).toBeCloseTo(1.1, 5);
    expect(stepFrac(steps[2], 200, 20)).toBe(1.5);
  });

  it('has no target where the rider is free to choose', () => {
    const free: Step[] = [{ label: 'Easy', kind: 'rest', durationSec: 60, mode: 'free' }, steps[2]];
    const w = guideAhead({ d: 0, v: 10, ftp: 200, workout: { steps: free, stepIndex: 0, stepElapsedSec: 0, offsetW: 0 } });
    expect(w.map((s) => s.frac)).toEqual([null, 1.5]);
  });

  it('shows the gradient as far as the paint reaches, warm on the climb to Emberpeak', () => {
    const w = gradeAhead(route, 4000);
    expect(w[0].fromM).toBeLessThanOrEqual(4000);
    expect(w.at(-1)!.toM).toBeGreaterThanOrEqual(4000 + AHEAD_M);
    for (let i = 1; i < w.length; i++) expect(w[i].fromM).toBe(w[i - 1].toM);
    expect(w.filter((s) => ['#ffd54f', '#ff9800', '#e53935'].includes(s.color)).length).toBeGreaterThan(w.length * 0.8);
  });

  it('has a colour of its own for flat road, warmer ones for climbs and blues for descents', () => {
    const colors = [-9, -6, -3, 0, 3, 6, 9].map(gradeColor);
    expect(new Set(colors).size).toBe(7);
    expect(gradeColor(-1)).toBe(gradeColor(1));
    expect(gradeColor(-5)).toBe('#4fc3f7');
    for (let g = -12; g <= 12; g += 0.5) expect(isFlat(g)).toBe(gradeColor(g) === gradeColor(0));
  });

  it('carries on across the start line into the next lap', () => {
    const w = gradeAhead(route, route.lengthM - 100);
    expect(w.at(-1)!.toM).toBeGreaterThan(route.lengthM + 300);
    expect(w.every((s) => Number.isFinite(s.grade))).toBe(true);
  });

  it('takes the colour of the target the rider is actually holding after harder/easier', () => {
    const tempo = { label: 'Tempo', kind: 'work', durationSec: 600, mode: 'erg', targetPctFtp: 88 } as const;
    expect(stepGuideColor(tempo, 200, 0)).toBe(stepColor(tempo));
    // +10 W on a 200 W FTP lifts 88% to 93%: sweet spot yellow, not tempo green
    expect(stepGuideColor(tempo, 200, 10)).toBe(stepColor({ ...tempo, targetPctFtp: 93 }));
    expect(stepGuideColor(tempo, 200, 10)).not.toBe(stepColor(tempo));
  });

  it('glides a step change onto a new estimate instead of jumping, but follows a skip at once', () => {
    const easer = new GuideEaser();
    const pos = { steps, stepIndex: 0, stepElapsedSec: 100, offsetW: 0 };
    const first = easer.ease(guideAhead({ d: 1000, v: 10, ftp: 200, workout: pos }), 0.016, 1000);
    expect(first[0].toM).toBe(1200);
    // a speed blip moves the estimate 20 m; one frame later it has barely moved
    const blip = easer.ease(guideAhead({ d: 1000, v: 11, ftp: 200, workout: pos }), 0.016, 1000);
    expect(blip[0].toM).toBeGreaterThan(1200);
    expect(blip[0].toM).toBeLessThan(1201);
    // a skip ends the step right here: no easing
    const skipped = easer.ease(guideAhead({ d: 1000, v: 10, ftp: 200, workout: { ...pos, stepIndex: 1, stepElapsedSec: 0 } }), 0.016, 1000);
    expect(skipped[0].toM).toBe(1600);
  });

  it('starts at the rider as drawn, not at the last trainer reading, so its near end glides with them', () => {
    const easer = new GuideEaser();
    const raw = guideAhead({ d: 1008, v: 10, ftp: 200, workout: { steps, stepIndex: 0, stepElapsedSec: 100, offsetW: 0 } });
    for (const drawn of [1000, 1000.2, 1000.4]) expect(easer.ease(raw, 0.016, drawn)[0].fromM).toBe(drawn);
  });

  it('shows a step that has just ended until the drawn rider reaches its end', () => {
    const easer = new GuideEaser();
    const at = (stepIndex: number, stepElapsedSec: number, d: number, drawn: number) =>
      easer.ease(guideAhead({ d, v: 10, ftp: 200, workout: { steps, stepIndex, stepElapsedSec, offsetW: 0 } }), 0.016, drawn);
    at(0, 119, 1000, 995); // 10 m to go
    const w = at(1, 0.2, 1012, 1001);
    expect(w.map((s) => s.step).slice(0, 2)).toEqual([0, 1]);
    expect(w[0].fromM).toBe(1001);
    expect(w[1].fromM).toBe(w[0].toM);
    // past it, only the new step is left
    expect(at(1, 0.9, 1019, 1012)[0].step).toBe(1);
  });

  it('keeps the gradient fixed to the road as the rider moves', () => {
    const [a, b] = [gradeAhead(route, 4000), gradeAhead(route, 4013)];
    const at = (w: typeof a, m: number) => w.find((s) => s.fromM <= m && s.toM > m)!;
    expect(at(b, 4300)).toEqual(at(a, 4300));
  });
});
