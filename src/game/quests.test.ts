import { describe, expect, it } from 'vitest';
import { advanceQuests, CLIMB_BEST_XP, CLIMB_XP, emptyQuests, LAP_XP, pauseQuests, WAYSTONE_XP, type ClimbRecord, type QuestState } from './quests';
import { getRoute } from './routes';

const ember = getRoute('emberwood');
const peak = ember.climbs[0];

/** Ride from `from` to `to` metres at a steady `mps`, in 10 m steps. */
function ride(from: number, to: number, mps = 5, quests = emptyQuests(), records: Record<string, ClimbRecord> = {}, today = '2026-12-17', startSec = 0) {
  let q: QuestState = quests;
  let recs = records;
  let xp = 0;
  const events = [];
  let sec = startSec;
  for (let d = from; d < to; d += 10) {
    const next = Math.min(to, d + 10);
    const step = advanceQuests(ember, q, recs, d, next, sec, sec + (next - d) / mps, today);
    sec += (next - d) / mps;
    q = step.quests;
    recs = step.records;
    xp += step.xp;
    events.push(...step.events);
  }
  return { q, recs, xp, events, sec };
}

describe('route quests', () => {
  it('waystones are worth 5 XP each, every lap', () => {
    const { q, xp } = ride(0, ember.lengthM * 2 + 100, 50);
    expect(q.waystones).toBe(ember.waystones.length * 2);
    expect(xp).toBeGreaterThanOrEqual(ember.waystones.length * 2 * WAYSTONE_XP);
    expect(q.laps).toBe(2);
  });

  it('each full loop of the route is worth 10 XP', () => {
    const { events, q } = ride(0, ember.lengthM * 2 + 100, 50);
    const laps = events.filter((e) => e.kind === 'lap');
    expect(laps).toEqual([
      { kind: 'lap', lap: 1, xp: LAP_XP },
      { kind: 'lap', lap: 2, xp: LAP_XP },
    ]);
    expect(LAP_XP).toBe(10);
    expect(q.xp).toBe(ember.waystones.length * 2 * WAYSTONE_XP + 2 * LAP_XP + q.climbs.reduce((a, c) => a + c.xp, 0));
  });

  it('a full climb is timed from the start arch to the summit and earns 100 XP the first time today', () => {
    const { q, recs, events } = ride(peak.startM - 50, peak.summitM + 50, 4);
    const summit = events.find((e) => e.kind === 'summit');
    expect(summit).toMatchObject({ kind: 'summit', firstToday: true, best: false, xp: CLIMB_XP });
    expect(q.climbs[0].sec).toBeCloseTo((peak.summitM - peak.startM) / 4, 0);
    expect(recs[peak.id]).toMatchObject({ count: 1, lastDoneOn: '2026-12-17', bestSec: q.climbs[0].sec });
  });

  it('the same climb again the same day earns nothing, unless it beats the best time', () => {
    const first = ride(peak.startM - 50, peak.summitM + 50, 4);
    const slower = ride(peak.startM - 50, peak.summitM + 50, 3, emptyQuests(), first.recs);
    expect(slower.events.find((e) => e.kind === 'summit')).toMatchObject({ xp: 0, best: false, firstToday: false });
    const faster = ride(peak.startM - 50, peak.summitM + 50, 5, emptyQuests(), first.recs);
    expect(faster.events.find((e) => e.kind === 'summit')).toMatchObject({ xp: CLIMB_BEST_XP, best: true });
    expect(faster.recs[peak.id].bestSec).toBeLessThan(first.recs[peak.id].bestSec!);
    // next day: 100 XP again, and 50 more for a best
    const tomorrow = ride(peak.startM - 50, peak.summitM + 50, 6, emptyQuests(), faster.recs, '2026-12-18');
    expect(tomorrow.events.find((e) => e.kind === 'summit')).toMatchObject({ xp: CLIMB_XP + CLIMB_BEST_XP, firstToday: true, best: true });
  });

  it("starting halfway up doesn't count, and a pause cancels the attempt", () => {
    const midway = ride(peak.startM + 500, peak.summitM + 50);
    expect(midway.events.some((e) => e.kind === 'summit')).toBe(false);

    const up = ride(peak.startM - 50, peak.startM + 1000);
    expect(up.q.attempt?.climbId).toBe(peak.id);
    const paused = pauseQuests(ember, up.q);
    expect(paused.events[0]).toMatchObject({ kind: 'climbCancelled' });
    const rest = ride(peak.startM + 1000, peak.summitM + 50, 4, paused.quests);
    expect(rest.events.some((e) => e.kind === 'summit')).toBe(false);
  });

  it('a single big step that passes several markers applies them in order', () => {
    const step = advanceQuests(ember, emptyQuests(), {}, peak.startM - 10, peak.summitM + 10, 0, 600, '2026-12-17');
    expect(step.events.map((e) => e.kind)).toEqual(expect.arrayContaining(['climbStart', 'summit']));
    expect(step.quests.climbs[0].sec).toBeCloseTo(600 * ((peak.summitM - peak.startM) / (peak.summitM - peak.startM + 20)), 0);
  });

  it('counts the climb on later laps too', () => {
    const lap2Start = ember.lengthM + peak.startM;
    const { events } = ride(lap2Start - 20, ember.lengthM + peak.summitM + 20, 4);
    expect(events.filter((e) => e.kind === 'summit')).toHaveLength(1);
  });
});
