import { useEffect, useState, type ReactNode } from 'react';
import { localDate } from '../../dates';
import { challengeById, isTest } from '../../game/challenges';
import { LAP_XP, WAYSTONE_XP } from '../../game/quests';
import { climbLeft, lapAt, lapPos, lapsDone, nextSegment, segmentsOf, type Route } from '../../game/routes';
import { isTrip, nextTurn } from '../../game/world/trip';
import { gapToBest, SEGMENT_KINDS, type SegmentKind, type SegmentRecord } from '../../game/segments';
import { useGame } from '../../store/gameStore';
import type { QuestNotice } from '../../store/rideSlice';
import { clock, fmtClimb } from '../../units';
import { dist, gradeLabel, Icon, segClock, segGap } from './parts';
import { useRunPosition } from './useRunPosition';

/** how long a quest you've just done something for stays lit (ms) */
const FLASH_MS = 2600;

type Done = Exclude<QuestNotice, { kind: 'segmentStart' | 'segmentCanceled' }>;
type Finish = Extract<QuestNotice, { kind: 'segmentFinish' }>;

/** What was just finished: the latest event `of` picks out, for as long as its quest is lit. */
function useJustDone<T extends Done>(of: (e: Done) => e is T): T | null {
  const feed = useGame((s) => s.questFeed);
  const [, over] = useState(0);
  const last = feed.filter((e): e is T => e.kind !== 'segmentStart' && e.kind !== 'segmentCanceled' && of(e)).at(-1);
  const at = last?.at;
  useEffect(() => {
    if (at == null) return;
    const t = setTimeout(() => over((n) => n + 1), Math.max(0, at + FLASH_MS - Date.now()) + 30);
    return () => clearTimeout(t);
  }, [at]);
  return last && Date.now() - last.at < FLASH_MS ? last : null;
}
const isAny = (e: Done): e is Done => !!e;
const isWaystone = (e: Done): e is Extract<Done, { kind: 'waystone' }> => e.kind === 'waystone';
const isLap = (e: Done): e is Extract<Done, { kind: 'lap' }> => e.kind === 'lap';
const isClimb = (e: Done): e is Finish => e.kind === 'segmentFinish' && e.segKind === 'climb';
const isHill = (e: Done): e is Finish => e.kind === 'segmentFinish' && e.segKind === 'hill';
const isSprint = (e: Done): e is Finish => e.kind === 'segmentFinish' && e.segKind === 'sprint';

/**
 * One quest. `just` is what's just been done for it: it's ticked and lit up for a moment, with what that earned.
 * `repeat` marks one you can do again and again (waystones, loops): once you've done it, its box shows
 * a dash rather than a tick, since there's always another.
 */
function Quest({ done, just, repeat = false, title, detail, progress, xp }: { done: boolean; just?: Done | null; repeat?: boolean; title: string; detail: ReactNode; progress: number; xp: string }) {
  return (
    <div className={`rv-quest ${just ? 'done just' : done ? 'done' : repeat ? 'repeat' : ''}`}>
      {just && <Flash key={just.id} />}
      <div className="rv-quest-head">
        <span className="rv-check" aria-hidden="true">
          {done || just ? '✓' : repeat ? '–' : ''}
        </span>
        <span className="rv-quest-title">{title}</span>
        <span className="rv-quest-xp">{just && just.xp > 0 ? `+${just.xp} XP` : xp}</span>
      </div>
      <div className="rv-quest-detail">{detail}</div>
      <div className="rv-quest-bar">
        <div style={{ width: `${Math.round(Math.min(1, progress) * 100)}%` }} />
      </div>
    </div>
  );
}

const Flash = () => <span className="rv-quest-flash" aria-hidden="true" />;

/** What a climb, hill or sprint is worth now: the day's first finish, then only beating your best. */
function xpOnOffer(kind: SegmentKind, rec: SegmentRecord | undefined, today: string): string {
  const { xp, bestXp } = SEGMENT_KINDS[kind];
  if (rec?.lastDoneOn !== today) return `${xp} XP`;
  return rec.bestSec != null ? `best +${bestXp}` : 'done today';
}

export function QuestLog({ route }: { route: Route }) {
  const ride = useGame((s) => s.ride)!;
  const records = useGame((s) => s.profile.segments);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const iv = useRunPosition();
  const [open, setOpen] = useState(true);
  const d = ride.routeD;
  const at = lapPos(route, d);
  const lap = (route.open ? 0 : lapsDone(route, d)) + 1;
  const turn = isTrip(route) && nextTurn(route, d);
  const today = localDate();
  const nextStone = route.waystones.find((w) => w > at) ?? route.waystones[0] + route.lengthM;
  const prevStone = [...route.waystones].reverse().find((w) => w <= at) ?? route.waystones.at(-1)! - route.lengthM;
  const nc = nextSegment(route, d, 'climb');
  const any = useJustDone(isAny);
  const waystone = useJustDone(isWaystone);
  const summit = useJustDone(isClimb);
  // a workout or ramp test finished earlier in this ride stays in the log, ticked
  const lastRun = ride.challenges.at(-1);
  const lastChallenge = lastRun ? challengeById(lastRun.id) : undefined;
  const finished = lastRun && lastChallenge ? { name: lastChallenge.name, workout: !isTest(lastChallenge), passed: lastRun.passed, xp: lastRun.xp } : null;
  const blocks = iv?.workout ? iv.steps.filter((x) => x.kind === 'work') : [];
  const blocksDone = iv?.workout ? iv.steps.slice(0, iv.snap.stepIndex).filter((x) => x.kind === 'work').length : 0;

  return (
    <div className={`rv-panel rv-quests ${open ? '' : 'closed'}`}>
      <button className="rv-region" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? 'Fold the quest log' : 'Open the quest log'}>
        {/* seen only when the quest's own row isn't: folded, or on a phone */}
        {any && <Flash key={any.id} />}
        <span className="kicker">{route.region}</span>
        <span className="rv-region-name">{route.name}</span>
        <span className="rv-region-pos">
          {lap > 1 ? `Lap ${lap} · ` : ''}
          {turn ? `Junction in ${dist(turn.at - d, unit)}` : `${dist(at, unit, false)} of ${dist(route.lengthM, unit)}`}
        </span>
      </button>
      {open && (
        <>
          <div className="rv-quests-title">
            <Icon name="flag" size={15} /> Quest log
          </div>
          {iv && (
            <Quest
              done={false}
              title={iv.workout ? `Train: ${iv.run.challenge.name}` : iv.run.challenge.name}
              detail={
                <>
                  {iv.snap.step.label} · {clock(Math.ceil(iv.left))} left
                  {iv.workout && blocks.length > 0 && (
                    <b>
                      {' '}
                      · {blocksDone}/{blocks.length} blocks
                    </b>
                  )}
                </>
              }
              progress={iv.cursorPct / 100}
              xp={`${iv.run.challenge.xpReward} XP`}
            />
          )}
          {!iv && finished && (
            <Quest
              done={finished.passed}
              title={finished.workout ? `Train: ${finished.name}` : finished.name}
              detail={finished.passed ? `Complete · +${finished.xp} XP` : 'Ended early'}
              progress={1}
              xp={`${finished.xp} XP`}
            />
          )}
          {segmentsOf(route, 'climb').map((c) => {
            const rec = records[c.id];
            const done = ride.quests.segments.filter((x) => x.id === c.id).at(-1);
            const onClimb = nc?.seg.id === c.id && nc.on;
            const on = onClimb && ride.quests.attempt?.id === c.id;
            const elapsed = on ? ride.elapsedSec - ride.quests.attempt!.startSec : 0;
            const left = climbLeft(route, c, onClimb ? at : c.startM);
            const toStart = c.startM > at ? c.startM - at : c.startM + route.lengthM - at;
            return (
              <Quest
                key={c.id}
                just={summit?.segId === c.id ? summit : null}
                done={!!done && !on}
                title={`Conquer ${c.name}`}
                detail={
                  on ? (
                    <>
                      {fmtClimb(left.gainM, unit)} left at {gradeLabel(left.avgGrade)} · {clock(elapsed)}
                      {rec?.bestSec != null && <b> · best {clock(rec.bestSec)}</b>}
                    </>
                  ) : onClimb ? (
                    <>On the climb, untimed: the clock starts at the arch</>
                  ) : done ? (
                    <>
                      Summit in {clock(done.sec)}
                      {done.best && <b> · new best!</b>}
                      {done.drafted && ' in the draft'}
                    </>
                  ) : (
                    <>
                      In {dist(toStart, unit)} · {fmtClimb(left.gainM, unit)} at {gradeLabel(left.avgGrade)}
                      {rec?.bestSec != null && <b> · best {clock(rec.bestSec)}</b>}
                    </>
                  )
                }
                progress={onClimb ? nc!.progress : done ? 1 : 0}
                xp={xpOnOffer('climb', rec, today)}
              />
            );
          })}
          <SeveralQuest route={route} kind="hill" />
          <SeveralQuest route={route} kind="sprint" />
          <LapQuest route={route} />
          <Quest
            just={waystone}
            done={false}
            repeat={ride.quests.waystones > 0}
            title="Light the waystones"
            detail={
              <>
                Next in {dist(nextStone - at, unit)}
                {ride.quests.waystones > 0 && <b> · {ride.quests.waystones} lit</b>}
              </>
            }
            progress={(at - prevStone) / (nextStone - prevStone)}
            xp={`${WAYSTONE_XP} XP each`}
          />
        </>
      )}
    </div>
  );
}

/** The lap: how far is left, its clock, and how far ahead of or behind your best lap you are. */
function LapQuest({ route }: { route: Route }) {
  const ride = useGame((s) => s.ride)!;
  const d = useGame((s) => s.ride!.routeD);
  const round = lapAt(route, d);
  const rec = useGame((s) => (round ? s.profile.segments[round.lap.id] : undefined));
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const just = useJustDone(isLap);
  const { laps, lap } = ride.quests;
  // on the way from one loop to another there's no lap to finish
  if (!round) return null;
  const [at, lengthM] = [d - round.from, round.to - round.from];
  const sec = lap ? ride.elapsedSec - lap.startSec : 0;
  const gap = lap && !lap.drafted ? gapToBest(rec, (d - lap.startD) / lengthM, sec) : null;
  const ahead = gap != null && gap <= 0;
  const level = gap != null && Math.abs(gap) < 0.5;
  return (
    <Quest
      just={just}
      done={false}
      repeat={laps > 0}
      title="Complete the loop"
      detail={
        <>
          {dist(lengthM - at, unit)} to go
          {lap && <> · {segClock(sec, 'lap')}</>}
          {gap != null ? (
            <span className={`rv-lap-gap ${level ? '' : ahead ? 'ahead' : 'behind'}`}>
              {' '}
              {level ? '· level' : `${ahead ? '▲' : '▼'} ${segGap(gap, 'lap')} ${ahead ? 'ahead' : 'behind'}`}
            </span>
          ) : (
            lap?.drafted ? ' in the draft' : !lap && rec?.bestSec != null && <b> · best {segClock(rec.bestSec, 'lap')}</b>
          )}
        </>
      }
      progress={at / lengthM}
      xp={`${LAP_XP} XP`}
    />
  );
}

/** One quest row for all the route's sprints, or its hills: the one you're in, or the next, and how many you've done today. */
function SeveralQuest({ route, kind }: { route: Route; kind: 'sprint' | 'hill' }) {
  const ride = useGame((s) => s.ride)!;
  const records = useGame((s) => s.profile.segments);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const just = useJustDone(kind === 'hill' ? isHill : isSprint);
  const ns = nextSegment(route, ride.routeD, kind);
  if (!ns) return null;
  const s = ns.seg;
  const today = localDate();
  const rec = records[s.id];
  const at = lapPos(route, ride.routeD);
  const a = ride.quests.attempt;
  const on = ns.on && a?.id === s.id;
  const all = segmentsOf(route, kind);
  const doneToday = all.filter((x) => records[x.id]?.lastDoneOn === today).length;
  const best = rec?.bestSec != null && <b> · best {segClock(rec.bestSec, kind)}</b>;
  const { label, uphill } = SEGMENT_KINDS[kind];
  // the one just finished stays up while it's lit, before the row moves on to the next
  if (just)
    return (
      <Quest
        just={just}
        done
        title={`${label}: ${just.name}`}
        detail={
          <>
            Done in {segClock(just.sec, kind)}
            <b>
              {' '}
              · {doneToday}/{all.length} today
            </b>
          </>
        }
        progress={1}
        xp={xpOnOffer(kind, records[just.segId], today)}
      />
    );
  const left = climbLeft(route, s, at);
  return (
    <Quest
      done={doneToday === all.length && !on}
      repeat={doneToday > 0}
      title={`${label}: ${s.name}`}
      detail={
        <>
          {on ? (
            <>
              {uphill ? `${fmtClimb(left.gainM, unit)} left at ${gradeLabel(left.avgGrade)}` : `${dist(s.endM - at, unit)} to the line`} · {segClock(ride.elapsedSec - a!.startSec, kind)}
            </>
          ) : ns.on ? (
            <>Untimed: the clock starts at the {uphill ? 'arch' : 'banner'}</>
          ) : (
            <>Starts in {dist(ns.toStartM, unit)}</>
          )}
          {best}
          {/* the height left takes the room */}
          {!(on && uphill) && (
            <b>
              {' '}
              · {doneToday}/{all.length} today
            </b>
          )}
        </>
      }
      progress={ns.on ? ns.progress : 0}
      xp={xpOnOffer(kind, rec, today)}
    />
  );
}
