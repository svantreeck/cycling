/** What there is to earn on this ride, as the menu lists it: the workout, the climbs, hills and sprints near you, and the loop. */
import { challengeById } from '../../game/challenges';
import { LAP_XP } from '../../game/quests';
import { climbLeft, lapAt, lapsDone, nextSegment, segmentsOf, type Route } from '../../game/routes';
import { gapToBest, SEGMENT_KINDS, type Segment, type SegmentKind, type SegmentRecord } from '../../game/segments';
import { aroundHere, routeOf } from '../../game/world/trip';
import type { GameState } from '../../store/gameStore';
import { clock, type SpeedUnit } from '../../units';
import { gradeLabel, height, segClock, segGap, segTime, toGo } from './words';

export interface Quest {
  id: string;
  name: string;
  say: string;
  xp: string;
  /** `on`: you're at it now */
  state: 'open' | 'on' | 'done';
}

type State = Pick<GameState, 'ride' | 'run' | 'runSnap' | 'profile'>;

/** What a climb, hill or sprint is worth now: the day's first finish, then only beating your best (`beat`). */
function worth(kind: SegmentKind, rec: SegmentRecord | undefined, today: string): { xp: string; beat: boolean } {
  const { xp, bestXp } = SEGMENT_KINDS[kind];
  if (rec?.lastDoneOn !== today) return { xp: `${xp} XP`, beat: false };
  return rec.bestSec != null ? { xp: `${bestXp} XP`, beat: true } : { xp: '', beat: false };
}

export function questList(s: State, today: string): Quest[] {
  const { ride } = s;
  if (!ride) return [];
  const route = aroundHere(routeOf(ride), ride.routeD);
  return [workout(s), ...segmentsOf(route, 'climb').map((c) => segment(s, route, c, today)), next(s, route, 'hill', today), next(s, route, 'sprint', today), loop(s, route)].filter((q) => !!q);
}

/** The workout or ramp test you're riding, or the last one you've finished on this ride. */
function workout({ ride, run, runSnap: snap }: State): Quest | null {
  if (run && snap && snap.status !== 'done') {
    const { name, xpReward, steps } = run.challenge;
    const blocks = steps.filter((x) => x.kind === 'work').length;
    const done = steps.slice(0, snap.stepIndex).filter((x) => x.kind === 'work').length;
    return { id: 'workout', name, say: `${snap.step.label}, ${clock(Math.ceil(snap.stepRemainingSec))} left${blocks && run.adjustable ? `, ${done} of ${blocks} blocks done` : ''}`, xp: `${xpReward} XP`, state: 'on' };
  }
  const last = ride!.challenges.at(-1);
  const was = last && challengeById(last.id);
  return was ? { id: 'workout', name: was.name, say: last.passed ? 'done' : 'ended early', xp: `${last.xp} XP`, state: last.passed ? 'done' : 'open' } : null;
}

const NAMES = { climb: (n: string) => `Conquer ${n}`, hill: (n: string) => `Hill: ${n}`, sprint: (n: string) => `Sprint: ${n}` };

function segment({ ride, profile }: State, route: Route, seg: Segment, today: string): Quest {
  const kind = seg.kind as keyof typeof NAMES;
  const unit = profile.settings.speedUnit;
  const d = ride!.routeD;
  const rec = profile.segments[seg.id];
  const { attempt, segments } = ride!.quests;
  const { uphill } = SEGMENT_KINDS[kind];
  const here = d >= seg.startM && d < seg.endM;
  const { xp, beat } = worth(kind, rec, today);
  const row = (say: string, state: Quest['state']): Quest => ({ id: seg.id, name: NAMES[kind](seg.name), say, xp, state });
  if (here && attempt?.id === seg.id) {
    const sec = ride!.elapsedSec - attempt.startSec;
    const gap = attempt.drafted ? null : gapToBest(rec, (d - attempt.startD) / (seg.endM - seg.startM), sec);
    const left = uphill ? `${height(climbLeft(route, seg, d).gainM, unit)} up to go` : `${toGo(seg.endM - d, unit)} to go`;
    return row(`${segClock(sec, kind)}, ${gap == null ? '' : `${segGap(gap, kind)} ${gap <= 0 ? 'ahead' : 'behind'}, `}${left}`, 'on');
  }
  if (here) return row("on it now, but its clock isn't running", 'on');
  const done = segments.filter((x) => x.id === seg.id).at(-1);
  if (done) return row(`done in ${segTime(done.sec, kind)}${done.best ? ', your best' : done.drafted ? ' in the draft' : ''}`, 'done');
  const best = rec?.bestSec != null ? `${beat ? 'beat' : 'best'} ${segTime(rec.bestSec, kind)}` : 'no time yet';
  const { gainM, avgGrade } = climbLeft(route, seg, seg.startM);
  return row(`in ${toGo(seg.startM - d, unit)}, ${uphill ? `${height(gainM, unit)} at ${gradeLabel(avgGrade)}, ` : ''}${best}`, 'open');
}

/** One row for all the hills, or the sprints: the one you're in, or the next. */
function next(s: State, route: Route, kind: 'hill' | 'sprint', today: string): Quest | null {
  const seg = nextSegment(route, s.ride!.routeD, kind)?.seg;
  return seg ? segment(s, route, seg, today) : null;
}

/** Round to the start line again. */
function loop({ ride, profile }: State, route: Route): Quest | null {
  const { routeD: d, quests, elapsedSec } = ride!;
  const round = lapAt(route, d, quests.lap?.startD);
  // on the way from one loop to another there's none to finish
  if (!round) return null;
  const unit: SpeedUnit = profile.settings.speedUnit;
  const done = lapsDone(route, d);
  const say = [`${toGo(round.to - d, unit)} to go`];
  const { lap } = quests;
  if (lap) {
    const sec = elapsedSec - lap.startSec;
    const gap = lap.drafted ? null : gapToBest(profile.segments[round.lap.id], (d - lap.startD) / (round.to - round.from), sec);
    say.push(segClock(sec, 'lap'));
    if (gap != null) say.push(Math.abs(gap) < 0.5 ? 'level with your best' : `${segGap(gap, 'lap')} ${gap <= 0 ? 'ahead' : 'behind'}`);
  }
  return { id: 'loop', name: done ? `Loop ${done + 1}` : 'Complete the loop', say: say.join(', '), xp: `${LAP_XP} XP`, state: 'open' };
}
