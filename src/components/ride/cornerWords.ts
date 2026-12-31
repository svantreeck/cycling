/**
 * What the corner of the ride's screen is about. It's one thing at a time, the one that matters most now: a junction, then
 * what you've just finished, then the climb or sprint you're in or about to begin, and with nothing going on a small map. In
 * a workout its steps take the place of the map and the clocks.
 */
import { climbLeft, nextSegment, segmentOf } from '../../game/routes';
import { bestFracAt, gapToBest, SEGMENT_KINDS, type Segment, type SegmentKind } from '../../game/segments';
import { isTrip, legAt, nextTurn, ROUND_NAMES, routeOf, waysAt, type TripRoute } from '../../game/world/trip';
import { worldRoads } from '../../game/world/roads';
import type { GameState } from '../../store/gameStore';
import { riddenBy, turnNow, type QuestNotice } from '../../store/rideSlice';
import type { SpeedUnit } from '../../units';
import { Nearing, readOut } from './nearing';
import { height, segClock, segGap, segTime, toGo, wayFacts } from './words';

/** how long it says what you've just finished, and that a time has been called off (ms) */
const NEWS_MS = 6000;
const CANCELED_MS = 4000;
/** it counts down to a start line from here (s) */
const COUNT_SEC = 3;
/** slower than this, seconds to a place say nothing (m/s) */
const CRAWL_MPS = 2;

export type Corner = 'turn' | 'going' | 'undo' | 'news' | 'steps' | 'timed' | 'count' | 'map';
type State = Pick<GameState, 'ride' | 'virtualKph' | 'readAt' | 'questFeed' | 'run' | 'runSnap' | 'profile'>;
type News = Exclude<QuestNotice, { kind: 'segmentStart' }>;

export function cornerOf(s: State, now: number): Corner {
  const near = turnNow(s, now);
  if (near) return near.open ? 'turn' : 'going';
  if (s.run && s.runSnap?.undo) return 'undo';
  if (newsNow(s, now)) return 'news';
  if (s.run) return 'steps';
  if (attemptOf(s)) return 'timed';
  return startingNow(s, now) ? 'count' : 'map';
}

/** What you've just finished, for a moment. */
export function newsNow({ questFeed }: State, now: number): News | null {
  const last = questFeed.filter((e): e is News => e.kind !== 'segmentStart').at(-1);
  return last && now - last.at < (last.kind === 'segmentCanceled' ? CANCELED_MS : NEWS_MS) ? last : null;
}

/** The climb or sprint being timed. */
export function attemptOf({ ride }: State) {
  const attempt = ride?.quests.attempt;
  const seg = attempt && segmentOf(routeOf(ride), attempt.id, attempt.startD);
  return seg ? { attempt, seg } : null;
}

/** The climb or sprint whose start line you're about to cross, and in how many seconds. */
function startingNow(s: State, now: number): { seg: Segment; sec: number } | null {
  const { ride } = s;
  const mps = (s.virtualKph ?? 0) / 3.6;
  if (!ride || ride.paused || mps < CRAWL_MPS) return null;
  const next = nextSegment(routeOf(ride), riddenBy(s, now));
  if (!next) return null;
  // over the line already, but the reading that starts its clock is still to come
  if (next.on) return ride.routeD < next.seg.startM ? { seg: next.seg, sec: 1 } : null;
  const sec = Math.ceil(next.toStartM / mps);
  return sec <= COUNT_SEC ? { seg: next.seg, sec } : null;
}

const toThe = { [-1]: 'to turn left', 1: 'to turn right', 0: 'to go straight on' };

/** The junction ahead: the other way there, for as long as it can still be chosen, and how far off it is. Once it's chosen, the same block offers the way back. */
export function turnWords(s: State, now: number, unit: SpeedUnit, nearing: Nearing) {
  const near = turnNow(s, now);
  if (!near?.open || !s.ride) return null;
  const { turn } = near;
  const { stay, off } = waysAt(routeOf(s.ride) as TripRoute, turn);
  const chosen = turn.takes !== turn.usually;
  const left = nearing.say(turn.nth, turn.parts - riddenBy(s, now), (s.virtualKph ?? 0) / 3.6, unit, now);
  const act = !chosen ? toThe[off.side] : stay.side ? `${toThe[stay.side]} instead` : 'to stay instead';
  const to = `${off.side ? `${chosen ? 'Turning' : 'Turn'} ${off.side < 0 ? 'left' : 'right'}` : `${chosen ? 'Going' : 'Go'} straight on`} to ${off.name}`;
  return {
    nth: turn.nth,
    side: off.side,
    left,
    place: off.name,
    facts: wayFacts(off, unit),
    chosen,
    /** what A does */
    act,
    label: `${to} in ${readOut(left)}${chosen ? `. Press ${act}` : ''}`,
  };
}

/** Which way you're going, from where it can't be changed any more until you're past the fork. */
export function goingWords(s: State, now: number) {
  const near = turnNow(s, now);
  if (!near || near.open || !s.ride) return null;
  const { turn } = near;
  const { stay, off } = waysAt(routeOf(s.ride) as TripRoute, turn);
  const way = turn.takes === turn.usually ? stay : off;
  return { side: way.side, how: way === stay ? 'Staying on' : way.side ? `${way.side < 0 ? 'Left' : 'Right'} to` : 'On to', name: way.name };
}

export function countWords(s: State, now: number) {
  const next = startingNow(s, now);
  if (!next) return null;
  const { seg, sec } = next;
  const best = s.profile.segments[seg.id]?.bestSec;
  return { id: seg.id, sec, name: seg.name, say: best != null ? `Your best ${segTime(best, seg.kind)}` : SEGMENT_KINDS[seg.kind].say.firstTry };
}

/** The climb or sprint you're in. Its clock runs on by itself, from `sec` at the last reading. */
export function timedWords(s: State, unit: SpeedUnit, ghost: boolean) {
  const on = attemptOf(s);
  if (!on || !s.ride) return null;
  const { attempt, seg } = on;
  const route = routeOf(s.ride);
  const rec = s.profile.segments[seg.id];
  const sec = s.ride.elapsedSec - attempt.startSec;
  const k = Math.min(1, Math.max(0, (s.ride.routeD - attempt.startD) / (seg.endM - seg.startM)));
  // the gap moves only with real readings, so it doesn't drift between them
  const gap = attempt.drafted ? null : gapToBest(rec, k, sec);
  const { uphill } = SEGMENT_KINDS[seg.kind];
  return {
    id: seg.id,
    name: seg.name,
    kind: seg.kind,
    startM: seg.startM,
    endM: seg.endM,
    /** 0…1 along it, and where your best attempt was by now */
    k,
    ghost: ghost && !attempt.drafted ? bestFracAt(rec, sec) : null,
    gap: gap == null ? null : { ahead: gap <= 0, say: segGap(gap, seg.kind) },
    note: attempt.drafted ? "won't count" : 'first go',
    // uphill it's the height that counts
    say: uphill ? `${height(climbLeft(route, seg, s.ride.routeD).gainM, unit)} up to go` : `${seg.name}, ${toGo(seg.endM - s.ride.routeD, unit)} to go`,
    why: attempt.drafted ? "In the pacer's draft" : null,
  };
}

/** What you've just finished, or stopped. */
export function newsWords(s: State, now: number) {
  const e = newsNow(s, now);
  if (!e) return null;
  if (e.kind === 'segmentCanceled') return { id: e.id, off: true as const, title: 'Timing stopped', say: `${e.name} is for riding without a stop` };
  const compared = (kind: SegmentKind, t: { sec: number; best: boolean; prevBestSec?: number; drafted?: true }) =>
    t.drafted ? "In the draft, so it won't count" : t.prevBestSec == null ? 'First time' : t.best ? `New best by ${segGap(t.prevBestSec - t.sec, kind)}` : `Best ${segTime(t.prevBestSec, kind)}`;
  const xp = e.xp > 0 ? `+${e.xp} XP` : null;
  if (e.kind === 'lap') return { id: e.id, title: e.time ? `Loop ${e.lap}` : 'All the way round', big: e.time ? segClock(e.time.sec, 'lap') : `Loop ${e.lap}`, say: e.time ? compared('lap', e.time) : null, xp, watts: e.time?.avgW || null, wattsOf: 'on average' };
  return { id: e.id, title: e.name, big: segClock(e.sec, e.segKind), say: compared(e.segKind, e), xp, watts: (SEGMENT_KINDS[e.segKind].allOut && e.peakW) || null, wattsOf: 'at the most' };
}

/** Under the map: what comes next, or where you are. */
export function mapWords(s: State, unit: SpeedUnit): string {
  const { ride } = s;
  if (!ride) return '';
  const route = routeOf(ride);
  const d = ride.routeD;
  const seg = nextSegment(route, d);
  if (seg?.on) return `On ${seg.seg.name}, not timed`;
  if (!isTrip(route)) return seg ? `${seg.seg.name} in ${toGo(seg.toStartM, unit)}` : route.name;
  const turn = nextTurn(route, d);
  const toTurn = turn ? turn.parts - d : Infinity;
  const toSeg = seg?.toStartM ?? Infinity;
  const leg = legAt(route, d);
  // on the way from one land to another there's a while with nothing on it
  if (worldRoads().roads[leg.road].into && Math.min(toTurn, toSeg) > leg.at + leg.to - leg.from - d) return `On the way to ${ROUND_NAMES[leg.round]}`;
  if (turn && toTurn < toSeg) return `Road to ${waysAt(route, turn).off.name} in ${toGo(toTurn, unit)}`;
  return seg ? `${seg.seg.name} in ${toGo(toSeg, unit)}` : ROUND_NAMES[leg.round];
}

/** For a screen reader: which thing is in the corner. It stays the same while the numbers in it run on. */
export function spokenAbout(s: State, now: number): string {
  const about = cornerOf(s, now);
  const turn = turnNow(s, now)?.turn;
  if (about === 'turn' || about === 'going') return `${about} ${turn?.nth} ${turn?.takes}`;
  if (about === 'news') return `news ${newsNow(s, now)?.id}`;
  return about === 'count' ? `count ${startingNow(s, now)?.seg.id}` : '';
}

/** And what's said of it, once, as it comes up. */
export function spokenWords(s: State, now: number, unit: SpeedUnit): string {
  const turn = turnWords(s, now, unit, new Nearing());
  if (turn) return turn.label;
  const going = goingWords(s, now);
  if (going) return going.how === 'Staying on' ? `Staying on ${going.name}` : `Going ${going.how.toLowerCase()} ${going.name}`;
  const news = newsWords(s, now);
  if (news) return news.off ? `${news.title}. ${news.say}` : [`${news.title}: ${news.big}`, news.say, news.xp].filter(Boolean).join(', ');
  const count = !s.run && countWords(s, now);
  return count ? `${count.name} in ${readOut({ n: String(count.sec), unit: 'sec' })}. ${count.say}` : '';
}
