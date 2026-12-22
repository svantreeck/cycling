import { stepColor, type Step } from '../game/challenges';
import { getRoute } from '../game/routes';
import { AHEAD_SEC, FREE_AHEAD_M, gradeColor, ANKLE_M, guideLine, HIP_M, stepFrac, stepGuideColor, GuideEaser, guideHeight, guideAhead } from './guide';

const route = getRoute('emberwood');
const steps: Step[] = [
  { label: 'Warm up', kind: 'rest', durationSec: 120, mode: 'erg', targetPctFtp: 55 },
  { label: 'Block', kind: 'work', durationSec: 60, mode: 'erg', targetPctFtp: 100 },
  { label: 'Sprint', kind: 'effort', durationSec: 15, mode: 'free' },
  { label: 'Cool down', kind: 'rest', durationSec: 600, mode: 'erg', targetPctFtp: 50 },
];

describe('the line beside the road', () => {
  it('lays the steps ahead out at the current speed, starting where the rider is', () => {
    const w = guideAhead({ route, d: 1000, v: 10, ftp: 200, workout: { steps, stepIndex: 0, stepElapsedSec: 100, offsetW: 0 } });
    expect(w[0].fromM).toBe(1000);
    expect(w[0].toM).toBe(1200); // 20 s left at 10 m/s
    expect(w[1].toM).toBe(1800); // then a minute
    expect(w[1].frac).toBeCloseTo(1, 5);
    // each starts where the last ended: no gaps
    for (let i = 1; i < w.length; i++) expect(w[i].fromM).toBe(w[i - 1].toM);
    // and they stop about AHEAD_SEC of riding ahead
    expect(w.at(-1)!.toM).toBeCloseTo(1000 + AHEAD_SEC * 10, -1);
  });

  it("includes the rider's harder/easier adjustment, and shows free sprints tall", () => {
    expect(stepFrac(steps[1], 200, 20)).toBeCloseTo(1.1, 5);
    expect(stepFrac(steps[2], 200, 20)).toBe(1.5);
  });

  it('shows the ERG target in free-ride ERG, and the gradient in Sim', () => {
    const erg = guideAhead({ route, d: 0, v: 8, ftp: 200, ergWatts: 180 });
    expect(erg).toHaveLength(1);
    expect(erg[0].frac).toBeCloseTo(0.9, 5);
    const sim = guideAhead({ route, d: 4000, v: 8, ftp: 200 });
    expect(sim.at(-1)!.toM - sim[0].fromM).toBe(FREE_AHEAD_M);
    // on Emberpeak it runs high and warm
    const avg = sim.reduce((a, s) => a + s.frac, 0) / sim.length;
    expect(avg).toBeGreaterThan(0.45);
    expect(sim.filter((s) => ['#ffd54f', '#ff9800', '#e53935'].includes(s.color)).length).toBeGreaterThan(sim.length * 0.8);
    expect(gradeColor(-5)).toBe('#4fc3f7');
  });

  it('carries on across the start line into the next lap', () => {
    const sim = guideAhead({ route, d: route.lengthM - 100, v: 8, ftp: 200 });
    expect(sim.at(-1)!.toM).toBeGreaterThan(route.lengthM + 500);
  });

  it('is at the ankle for recovery, the hip for tempo and over the head only for the hardest efforts', () => {
    expect(guideHeight(0.5)).toBeCloseTo(ANKLE_M, 5);
    expect(guideHeight(0.83)).toBeCloseTo(HIP_M, 5);
    // threshold about chest height, well under head height
    expect(guideHeight(1)).toBeGreaterThan(1.1);
    expect(guideHeight(1)).toBeLessThan(1.35);
    expect(guideHeight(1.2)).toBeLessThan(1.7);
    expect(guideHeight(0)).toBeGreaterThan(0);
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
    const first = easer.ease(guideAhead({ route, d: 1000, v: 10, ftp: 200, workout: pos }), 0.016, 1000);
    expect(first[0].toM).toBe(1200);
    // a speed blip moves the estimate 20 m; one frame later it has barely moved
    const blip = easer.ease(guideAhead({ route, d: 1000, v: 11, ftp: 200, workout: pos }), 0.016, 1000);
    expect(blip[0].toM).toBeGreaterThan(1200);
    expect(blip[0].toM).toBeLessThan(1201);
    // a skip ends the step right here: no easing
    const skipped = easer.ease(guideAhead({ route, d: 1000, v: 10, ftp: 200, workout: { ...pos, stepIndex: 1, stepElapsedSec: 0 } }), 0.016, 1000);
    expect(skipped[0].toM).toBe(1600);
  });

  it('in Sim, stays fixed to the road as the rider moves', () => {
    const a = guideAhead({ route, d: 4000, v: 8, ftp: 200 });
    const b = guideAhead({ route, d: 4013, v: 8, ftp: 200 });
    const at = (w: typeof a, m: number) => w.find((s) => s.fromM <= m && s.toM > m)!;
    expect(at(b, 4300)).toEqual(at(a, 4300));
  });

  it('is drawn unbroken from the rider to the end, at the height of each step', () => {
    const segs = guideAhead({ route, d: 1000, v: 10, ftp: 200, workout: { steps, stepIndex: 0, stepElapsedSec: 100, offsetW: 0 } });
    const line = guideLine(segs, 1003);
    expect(line[0].d0).toBe(1003);
    expect(line.at(-1)!.d1).toBeCloseTo(segs.at(-1)!.toM, 5);
    for (let i = 1; i < line.length; i++) {
      expect(line[i].d0).toBeCloseTo(line[i - 1].d1, 5);
      expect(line[i].h0).toBeCloseTo(line[i - 1].h1, 5);
    }
    const block = line.find((p) => p.d0 < 1500 && p.d1 >= 1500)!;
    expect(block.h0).toBeCloseTo(guideHeight(1), 5);
    expect(block.color).toBe(segs[1].color);
    // nothing behind the rider
    expect(guideLine(segs, segs.at(-1)!.toM + 1)).toEqual([]);
  });
});
