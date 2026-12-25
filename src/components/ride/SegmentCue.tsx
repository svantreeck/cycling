import { useEffect, useRef, useState } from 'react';
import { climbLeft, lapPos, nextSegment, segmentOf, type Route } from '../../game/routes';
import { gapToBest, SEGMENT_KINDS, type Segment } from '../../game/segments';
import { turnToChoose } from '../../game/world/trip';
import { useGame } from '../../store/gameStore';
import { fmtClimb } from '../../units';
import { dist, gradeLabel, segClock, segGap } from './parts';

/** how far ahead a climb or sprint is announced (m) */
const HEADS_UP_M = 500;
/** the countdown to a start banner, in seconds at your current speed */
const COUNTDOWN_SEC = 3;

const kindName = (s: Segment) => `${SEGMENT_KINDS[s.kind].icon} ${SEGMENT_KINDS[s.kind].label}`;

/**
 * Climbs and sprints, under the power readout: a heads-up as one comes near, a 3-2-1 to its start banner, then the
 * clock and how far ahead of or behind your best you are. Sprints and hills count in tenths of a second, climbs in seconds.
 * `compact` (during a workout or ramp test, whose readout comes first): only the clock and gap, on one line, while
 * you're on the segment; the quest log already says when one is coming.
 */
export function SegmentCue({ route, compact }: { route: Route; compact: boolean }) {
  const ride = useGame((s) => s.ride)!;
  const profile = useGame((s) => s.profile);
  const kph = useGame((s) => s.virtualKph) ?? 0;
  const unit = profile.settings.speedUnit;
  const a = ride.quests.attempt;
  const seg = a ? segmentOf(route, a.id, a.startD) : undefined;
  // the clock runs on between the trainer's readings (a few a second), so tenths tick smoothly
  const last = useRef({ sec: ride.elapsedSec, wall: performance.now() });
  if (last.current.sec !== ride.elapsedSec) last.current = { sec: ride.elapsedSec, wall: performance.now() };
  const [, frame] = useState(0);
  const running = !!seg && !ride.paused;
  useEffect(() => {
    if (!running) return;
    let id = requestAnimationFrame(function tick() {
      frame((n) => n + 1);
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [running]);

  if (a && seg) {
    const len = seg.endM - seg.startM;
    const rec = profile.segments[seg.id];
    const sampled = ride.elapsedSec - a.startSec;
    const shown = sampled + (running ? Math.min(0.5, (performance.now() - last.current.wall) / 1000) : 0);
    // the gap moves only with real readings, so it doesn't drift between them
    const gap = a.drafted ? null : gapToBest(rec, (ride.routeD - a.startD) / len, sampled);
    const ahead = gap != null && gap <= 0;
    const at = lapPos(route, ride.routeD);
    const climb = climbLeft(route, seg, at);
    // on a climb it's the height that counts
    const left = SEGMENT_KINDS[seg.kind].uphill ? `${fmtClimb(climb.gainM, unit)} left at ${gradeLabel(climb.avgGrade)}` : `${dist(seg.endM - at, unit)} to go`;
    if (compact)
      return (
        <div className={`rv-seg compact ${seg.kind}`} role="timer" aria-label={`${seg.name} time`}>
          {SEGMENT_KINDS[seg.kind].icon} {seg.name} <strong>{segClock(shown, seg.kind)}</strong>
          {gap != null && (
            <span className={`rv-seg-gap ${ahead ? 'ahead' : 'behind'}`}>
              {' '}
              {ahead ? '▲' : '▼'} {segGap(gap, seg.kind)}
            </span>
          )}
        </div>
      );
    return (
      <div className={`rv-seg on ${seg.kind}`} role="timer" aria-label={`${seg.name} time`}>
        <div className="rv-seg-name">
          {kindName(seg)} · {seg.name} · {left}
        </div>
        <div className="rv-seg-time">{segClock(shown, seg.kind)}</div>
        {a.drafted ? (
          <div className="rv-seg-gap">In the draft: this time won't count</div>
        ) : gap == null ? (
          <div className="rv-seg-gap">First go: you set the time to beat</div>
        ) : (
          <div className={`rv-seg-gap ${ahead ? 'ahead' : 'behind'}`}>
            {ahead ? '▲' : '▼'} {segGap(gap, seg.kind)} {ahead ? 'ahead of' : 'behind'} your best
          </div>
        )}
      </div>
    );
  }

  const ns = nextSegment(route, ride.routeD);
  if (compact || !ns || ns.on || ns.toStartM > HEADS_UP_M) return null;
  const s = ns.seg;
  const eta = kph > 2 ? ns.toStartM / (kph / 3.6) : Infinity;
  const rec = profile.segments[s.id];
  if (eta <= COUNTDOWN_SEC + 0.5)
    return (
      <div className={`rv-seg count ${s.kind}`} aria-live="polite">
        <div className="rv-seg-name">{kindName(s)} · {s.name}</div>
        <div key={Math.ceil(eta)} className="rv-seg-count">
          {Math.max(1, Math.ceil(eta))}
        </div>
      </div>
    );
  // a turn to choose comes first: there's still the countdown for this
  if (turnToChoose(route, ride.routeD, kph / 3.6)) return null;
  const { uphill } = SEGMENT_KINDS[s.kind];
  const climb = climbLeft(route, s, s.startM);
  return (
    <div className={`rv-seg ahead-of ${s.kind}`}>
      <div className="rv-seg-name">
        {kindName(s)} in {dist(ns.toStartM, unit)}: <strong>{s.name}</strong>
      </div>
      <div className="rv-seg-sub">
        {dist(s.endM - s.startM, unit)} {uphill ? `at ${gradeLabel(climb.avgGrade)}` : 'long'}
        {rec?.bestSec != null ? ` · best ${segClock(rec.bestSec, s.kind)}` : ' · no time yet'}
      </div>
    </div>
  );
}
