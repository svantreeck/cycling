/**
 * Everything drawn over the 3D scene during a ride: the power readout in the centre, the quest log, the character
 * sheet with the road ahead, the minimap, the control rail and the corner menu.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ControllerAction } from '../../ble/controller';
import { tierFor } from '../../game/avatarTiers';
import { CRACK_SEC } from '../../game/challengeEngine';
import { challengeById } from '../../game/challenges';
import { CLIMB_BEST_XP, CLIMB_XP, gapToBest, LAP_XP, SPRINT_BEST_XP, SPRINT_XP, WAYSTONE_XP } from '../../game/quests';
import { getRoute, lapPos, lapsDone, nextClimb, nextSegment, routeAt, segments, type Route } from '../../game/routes';
import { xpToNext } from '../../game/xp';
import { zoneFor } from '../../game/zones';
import { ERG_STEP_W, localDate, useGame } from '../../store/gameStore';
import { CAMERA_MODES, type CameraMode } from '../../store/persistence';
import { convertSpeed, speedLabel } from '../../units';
import { ClickHint, useClickSides } from '../ClickHint';
import { OutcomeCard } from '../OutcomeCard';
import { WorkoutProfile } from '../WorkoutProfile';
import { clock, dist, ElevationStrip, gradeLabel, Icon, MiniMap, segClock, segGap, type IconName } from './parts';
import { QuestToasts } from './QuestToasts';
import { WorkoutMap } from './WorkoutMap';

const CAMERA_NAMES: Record<CameraMode, string> = { flow: 'Flow', low: 'Low', chase: 'Chase', heli: 'Helicopter', diorama: 'Diorama' };

/** The workout (or challenge) position: the step, time left in it, and progress through the whole thing. */
function useInterval() {
  const run = useGame((s) => s.run);
  const snap = useGame((s) => s.runSnap);
  if (!run || !snap || snap.status === 'done') return null;
  const steps = run.challenge.steps;
  const total = steps.reduce((a, x) => a + x.durationSec, 0);
  const before = steps.slice(0, snap.stepIndex).reduce((a, x) => a + x.durationSec, 0);
  return {
    run,
    snap,
    steps,
    workout: !!run.challenge.workout,
    left: snap.stepRemainingSec,
    frac: snap.step.durationSec ? snap.stepElapsedSec / snap.step.durationSec : 0,
    cursorPct: ((before + snap.stepElapsedSec) / total) * 100,
  };
}

export function RideHud() {
  const ride = useGame((s) => s.ride)!;
  const route = getRoute(ride.routeId);
  const iv = useInterval();
  const outcome = useGame((s) => s.outcome);
  const workoutMap = useGame((s) => s.workoutMap);
  const conn = useGame((s) => s.conn);
  const reconnect = useGame((s) => s.reconnect);
  const kitColor = useGame((s) => s.profile.cosmetics.kitColor);
  useRideKeys();

  return (
    <div className="rv-hud">
      {iv && (
        <div className="rv-progress" aria-hidden="true">
          <div style={{ width: `${iv.cursorPct}%` }} />
        </div>
      )}
      <PowerCentre />
      <QuestLog route={route} />
      <CharacterSheet route={route} />
      <div className="rv-panel rv-map">
        <MiniMap route={route} d={ride.routeD} kitColor={kitColor} />
      </div>
      <Rail />
      <CornerMenu />
      <QuestToasts />
      <StepTip />
      {(conn === 'lost' || conn === 'disconnected') && (
        <div className="rv-banner" role="alert">
          {conn === 'lost' ? 'Trainer connection lost.' : 'No trainer connected.'}
          {conn === 'lost' && (
            <button className="btn primary" onClick={() => void reconnect()}>
              Reconnect
            </button>
          )}
        </div>
      )}
      {outcome && (
        <div className="rv-overlay">
          <OutcomeCard />
        </div>
      )}
      {workoutMap && iv?.workout && <WorkoutMap />}
    </div>
  );
}

/** The current step's how-to (First Spin, the ramp test's warm-up), bottom centre. Hide closes tips for the ride. */
function StepTip() {
  const iv = useInterval();
  const rideId = useGame((s) => s.ride?.startedAt);
  const [hiddenFor, setHiddenFor] = useState<number | null>(null);
  const tip = iv?.snap.step.tip;
  if (!tip || hiddenFor === rideId) return null;
  return (
    <div className="rv-panel rv-tip" role="status" key={tip}>
      <span className="rv-tip-icon" aria-hidden="true">
        💡
      </span>
      <p>{tip}</p>
      <button className="rv-tip-close" onClick={() => setHiddenFor(rideId ?? null)} aria-label="Hide tips for this ride">
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

/** Keyboard extras for the ride view: C changes camera, Escape closes the workout map. */
function useRideKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'c') nextCamera();
      else if (e.key === 'Escape') useGame.getState().closeWorkoutMap();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function nextCamera() {
  const { profile, updateProfile } = useGame.getState();
  const cam = profile.settings.camera;
  updateProfile({ settings: { ...profile.settings, camera: CAMERA_MODES[(CAMERA_MODES.indexOf(cam) + 1) % CAMERA_MODES.length] } });
}

const RING_R = 46;
const RING_C = 2 * Math.PI * RING_R;

/** Big power in the centre; in a workout, the step's clock in a ring above it and how you're doing against the target. */
function PowerCentre() {
  const iv = useInterval();
  const power = useGame((s) => s.sample?.power ?? 0);
  const ftp = useGame((s) => s.run?.ftp ?? s.profile.ftp);
  const freeErg = useGame((s) => s.freeErg);
  const gear = useGame((s) => s.gear);
  const ride = useGame((s) => s.ride)!;
  const zone = zoneFor(power, ftp);
  const grade = routeAt(getRoute(ride.routeId), ride.routeD).grade;
  const target = iv?.snap.targetWatts ?? null;
  const onTarget = target != null && Math.abs(power - target) / target < 0.05;
  const snap = iv?.snap;

  let line: ReactNode;
  if (iv && target != null) line = <>{onTarget ? 'locked in' : power < target ? 'push a little' : 'ease off'} · target {target} W</>;
  else if (iv) line = iv.snap.step.kind === 'effort' ? <>go go go!{iv.snap.step.targetPctFtp != null && <> · aim ≥ {Math.round((iv.snap.step.targetPctFtp / 100) * ftp)} W</>}</> : <>ride freely · gear {gear} · {gradeLabel(grade)}</>;
  else if (freeErg.on) line = <>free ride · ERG holds {freeErg.watts} W</>;
  else line = <>free ride · gear {gear} · {gradeLabel(grade)}</>;

  return (
    <div className="rv-centre">
      {iv && (
        <div className={`rv-lock ${onTarget ? 'on' : ''}`}>
          <svg width={120} height={120} viewBox="0 0 120 120" className="rv-ring" aria-hidden="true">
            <circle cx={60} cy={60} r={RING_R} stroke="rgba(255,255,255,0.15)" strokeWidth={6} fill="none" />
            <circle cx={60} cy={60} r={RING_R} stroke={zone.color} strokeWidth={6} fill="none" strokeDasharray={RING_C} strokeDashoffset={RING_C * iv.frac} strokeLinecap="round" transform="rotate(-90 60 60)" />
          </svg>
          <div className="rv-time">{clock(Math.ceil(iv.left))}</div>
        </div>
      )}
      <div className="rv-watts" style={{ color: zone.color }}>
        {power}
        <span>W</span>
      </div>
      <div className="rv-target">{line}</div>
      <div className="rv-step">{iv ? iv.snap.step.label : freeErg.on ? 'the walls show your ERG target' : 'the walls show the gradient ahead'}</div>
      {iv && !iv.workout && (
        <div className="rv-rule">
          <div className="rv-rule-label">{iv.snap.ruleLabel}</div>
          <div className="rv-rule-track">
            <div style={{ width: `${iv.snap.ruleProgress * 100}%` }} />
          </div>
        </div>
      )}
      {snap && snap.crackSec > 0 && snap.status === 'running' && (
        <div className="rv-crack">Keep pedalling! Cracking in {Math.max(0, CRACK_SEC - snap.crackSec).toFixed(0)}s</div>
      )}
      {snap?.paused && <div className="rv-paused">{snap.manualPause ? '⏸ Paused' : '⏸ Paused: start pedalling to carry on'}</div>}
      {!iv && ride.paused && <div className="rv-paused">⏸ Paused: start pedalling to carry on</div>}
      {/* last in the column, so it sits under whatever the readout shows (a workout's is taller) */}
      <SegmentCue route={getRoute(ride.routeId)} compact={!!iv} />
    </div>
  );
}

/**
 * One quest. `repeat` marks one you can do again and again (waystones, loops): once you've done it, its box shows
 * a dash rather than a tick, since there's always another.
 */
function Quest({ done, repeat = false, title, detail, progress, xp }: { done: boolean; repeat?: boolean; title: string; detail: ReactNode; progress: number; xp: string }) {
  return (
    <div className={`rv-quest ${done ? 'done' : ''} ${repeat ? 'repeat' : ''}`}>
      <div className="rv-quest-head">
        <span className="rv-check" aria-hidden="true">
          {done ? '✓' : repeat ? '–' : ''}
        </span>
        <span className="rv-quest-title">{title}</span>
        <span className="rv-quest-xp">{xp}</span>
      </div>
      <div className="rv-quest-detail">{detail}</div>
      <div className="rv-quest-bar">
        <div style={{ width: `${Math.round(Math.min(1, progress) * 100)}%` }} />
      </div>
    </div>
  );
}

function QuestLog({ route }: { route: Route }) {
  const ride = useGame((s) => s.ride)!;
  const records = useGame((s) => s.profile.climbs);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const iv = useInterval();
  const [open, setOpen] = useState(true);
  const d = ride.routeD;
  const at = lapPos(route, d);
  const lap = lapsDone(route, d) + 1;
  const today = localDate();
  const nextStone = route.waystones.find((w) => w > at) ?? route.waystones[0] + route.lengthM;
  const prevStone = [...route.waystones].reverse().find((w) => w <= at) ?? route.waystones.at(-1)! - route.lengthM;
  const nc = nextClimb(route, d);
  // a workout or challenge finished earlier in this ride stays in the log, ticked
  const lastRun = ride.challenges.at(-1);
  const lastChallenge = lastRun ? challengeById(lastRun.id) : undefined;
  const finished = lastRun && lastChallenge ? { name: lastChallenge.name, workout: !!lastChallenge.workout, passed: lastRun.passed, xp: lastRun.xp } : null;
  const blocks = iv?.workout ? iv.steps.filter((x) => x.kind === 'work') : [];
  const blocksDone = iv?.workout ? iv.steps.slice(0, iv.snap.stepIndex).filter((x) => x.kind === 'work').length : 0;

  return (
    <div className={`rv-panel rv-quests ${open ? '' : 'closed'}`}>
      <button className="rv-region" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? 'Fold the quest log' : 'Open the quest log'}>
        <span className="kicker">{route.region}</span>
        <span className="rv-region-name">{route.name}</span>
        <span className="rv-region-pos">
          {lap > 1 ? `Lap ${lap} · ` : ''}
          {dist(at, unit, false)} of {dist(route.lengthM, unit)}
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
          {route.climbs.map((c) => {
            const rec = records[c.id];
            const done = ride.quests.climbs.filter((x) => x.id === c.id).at(-1);
            const firstToday = rec?.lastDoneOn !== today;
            const onClimb = nc?.climb.id === c.id && nc.on;
            const on = onClimb && ride.quests.attempt?.id === c.id;
            const elapsed = on ? ride.elapsedSec - ride.quests.attempt!.startSec : 0;
            const toStart = c.startM > at ? c.startM - at : c.startM + route.lengthM - at;
            return (
              <Quest
                key={c.id}
                done={!!done && !on}
                title={`Conquer ${c.name}`}
                detail={
                  on ? (
                    <>
                      {dist(c.summitM - at, unit)} to the summit · {clock(elapsed)}
                      {rec?.bestSec != null && <b> · best {clock(rec.bestSec)}</b>}
                    </>
                  ) : onClimb ? (
                    <>On the climb, untimed: the clock starts at the arch</>
                  ) : done ? (
                    <>
                      Summit in {clock(done.sec)}
                      {done.best && <b> · new best!</b>}
                    </>
                  ) : (
                    <>
                      Climb starts in {dist(toStart, unit)}
                      {rec?.bestSec != null && <b> · best {clock(rec.bestSec)}</b>}
                    </>
                  )
                }
                progress={onClimb ? nc!.progress : done ? 1 : 0}
                xp={firstToday ? `${CLIMB_XP} XP` : rec?.bestSec != null ? `best +${CLIMB_BEST_XP}` : `${CLIMB_XP} XP`}
              />
            );
          })}
          <SprintQuest route={route} />
          <Quest
            done={false}
            repeat={ride.quests.laps > 0}
            title="Complete the loop"
            detail={
              <>
                {dist(route.lengthM - at, unit)} to the start arch
                {ride.quests.laps > 0 && <b> · {ride.quests.laps} done</b>}
              </>
            }
            progress={at / route.lengthM}
            xp={`${LAP_XP} XP`}
          />
          <Quest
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

/** One quest row for all the route's sprints: the one you're in, or the next, and how many you've done today. */
function SprintQuest({ route }: { route: Route }) {
  const ride = useGame((s) => s.ride)!;
  const records = useGame((s) => s.profile.sprints);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const ns = nextSegment(route, ride.routeD, 'sprint');
  if (!ns) return null;
  const s = ns.seg;
  const today = localDate();
  const rec = records[s.id];
  const at = lapPos(route, ride.routeD);
  const a = ride.quests.attempt;
  const on = ns.on && a?.id === s.id;
  const doneToday = route.sprints.filter((x) => records[x.id]?.lastDoneOn === today).length;
  const best = rec?.bestSec != null && <b> · best {segClock(rec.bestSec, 'sprint')}</b>;
  return (
    <Quest
      done={doneToday === route.sprints.length && !on}
      repeat={doneToday > 0}
      title={`Sprint: ${s.name}`}
      detail={
        <>
          {on ? (
            <>
              {dist(s.endM - at, unit)} to the line · {segClock(ride.elapsedSec - a!.startSec, 'sprint')}
            </>
          ) : ns.on ? (
            <>Untimed: the clock starts at the banner</>
          ) : (
            <>Starts in {dist(ns.toStartM, unit)}</>
          )}
          {best}
          <b>
            {' '}
            · {doneToday}/{route.sprints.length} today
          </b>
        </>
      }
      progress={ns.on ? ns.progress : 0}
      xp={rec?.lastDoneOn !== today ? `${SPRINT_XP} XP` : rec?.bestSec != null ? `best +${SPRINT_BEST_XP}` : `${SPRINT_XP} XP`}
    />
  );
}

/** how far ahead a climb or sprint is announced (m) */
const HEADS_UP_M = 500;
/** the countdown to a start banner, in seconds at your current speed */
const COUNTDOWN_SEC = 3;

/**
 * Climbs and sprints, under the power readout: a heads-up as one comes near, a 3-2-1 to its start banner, then the
 * clock and how far ahead of or behind your best you are. Sprints count in tenths of a second, climbs in seconds.
 * `compact` (during a workout or challenge, whose readout comes first): only the clock and gap, on one line, while
 * you're on the segment; the quest log already says when one is coming.
 */
function SegmentCue({ route, compact }: { route: Route; compact: boolean }) {
  const ride = useGame((s) => s.ride)!;
  const profile = useGame((s) => s.profile);
  const kph = useGame((s) => s.virtualKph) ?? 0;
  const unit = profile.settings.speedUnit;
  const a = ride.quests.attempt;
  const seg = a ? segments(route).find((s) => s.id === a.id) : undefined;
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
    const rec = (seg.kind === 'climb' ? profile.climbs : profile.sprints)[seg.id];
    const sampled = ride.elapsedSec - a.startSec;
    const shown = sampled + (running ? Math.min(0.5, (performance.now() - last.current.wall) / 1000) : 0);
    // the gap moves only with real readings, so it doesn't drift between them
    const gap = gapToBest(rec, (ride.routeD - a.startD) / len, sampled);
    const ahead = gap != null && gap <= 0;
    if (compact)
      return (
        <div className={`rv-seg compact ${seg.kind}`} role="timer" aria-label={`${seg.name} time`}>
          {seg.kind === 'sprint' ? '⚡' : '⛰'} {seg.name} <strong>{segClock(shown, seg.kind)}</strong>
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
          {seg.kind === 'sprint' ? '⚡ Sprint' : '⛰ Climb'} · {seg.name} · {dist(seg.endM - lapPos(route, ride.routeD), unit)} to go
        </div>
        <div className="rv-seg-time">{segClock(shown, seg.kind)}</div>
        {gap == null ? (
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
  const rec = (s.kind === 'climb' ? profile.climbs : profile.sprints)[s.id];
  if (eta <= COUNTDOWN_SEC + 0.5)
    return (
      <div className={`rv-seg count ${s.kind}`} aria-live="polite">
        <div className="rv-seg-name">{s.kind === 'sprint' ? '⚡ Sprint' : '⛰ Climb'} · {s.name}</div>
        <div key={Math.ceil(eta)} className="rv-seg-count">
          {Math.max(1, Math.ceil(eta))}
        </div>
      </div>
    );
  return (
    <div className={`rv-seg ahead-of ${s.kind}`}>
      <div className="rv-seg-name">
        {s.kind === 'sprint' ? '⚡ Sprint' : '⛰ Climb'} in {dist(ns.toStartM, unit)}: <strong>{s.name}</strong>
      </div>
      <div className="rv-seg-sub">
        {dist(s.endM - s.startM, unit)} long
        {rec?.bestSec != null ? ` · best ${segClock(rec.bestSec, s.kind)}` : ' · no time yet'}
      </div>
    </div>
  );
}

function CharacterSheet({ route }: { route: Route }) {
  const ride = useGame((s) => s.ride)!;
  const levels = useGame((s) => s.profile.levels);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const cadence = useGame((s) => s.sample?.cadence ?? 0);
  const kph = useGame((s) => s.virtualKph ?? 0);
  const heartRate = useGame((s) => s.heartRate);
  const hrm = useGame((s) => s.hrm);
  const openWorkoutMap = useGame((s) => s.openWorkoutMap);
  const sides = useClickSides();
  const iv = useInterval();
  const grade = routeAt(route, ride.routeD).grade;
  const need = xpToNext(levels.level);
  return (
    <div className="rv-panel rv-char">
      <div className="rv-char-head">
        <span className="rv-level">Lv {levels.level}</span>
        <span className="rv-title">{tierFor(levels.level).title}</span>
        <span className="rv-xp">+{Math.floor(ride.xp)} XP</span>
      </div>
      <div className="rv-xpbar" title={`${Math.floor(levels.xp)} / ${need} XP to level ${levels.level + 1}`}>
        <div style={{ width: `${Math.min(100, (levels.xp / need) * 100)}%` }} />
      </div>
      <div className="rv-stats">
        {hrm && (
          <span>
            <b>{heartRate ?? '–'}</b> bpm
          </span>
        )}
        <span>
          <b>{Math.round(cadence)}</b> rpm
        </span>
        <span>
          <b>{convertSpeed(kph, unit).toFixed(1)}</b> {speedLabel(unit)}
        </span>
        <span>
          <b>{clock(ride.elapsedSec)}</b>
        </span>
        <span style={{ color: grade > 2 ? '#ffd54f' : grade < -2 ? '#4fc3f7' : undefined }}>
          <b>{gradeLabel(grade)}</b>
        </span>
      </div>
      {iv?.workout ? (
        <button className="rv-mini-profile" onClick={() => openWorkoutMap()} aria-label="Open the workout map to jump to a step">
          <WorkoutProfile steps={iv.steps} currentIndex={iv.snap.stepIndex} cursorPct={iv.cursorPct} small />
          <span className="rv-expand">
            Tap <ClickHint action="select" sides={sides} /> to jump
          </span>
        </button>
      ) : (
        <ElevationStrip route={route} d={ride.routeD} unit={unit} />
      )}
    </div>
  );
}

/** A rail button: an icon with a short caption under it, since a tablet never shows the tooltip. */
function RailButton({ label, caption, action, icon, onClick }: { label: string; caption: string; action?: ControllerAction; icon: IconName; onClick?: () => void }) {
  const controllerAction = useGame((s) => s.controllerAction);
  const sides = useClickSides();
  return (
    <button className="rv-square captioned" onClick={onClick ?? (() => action && controllerAction(action))} aria-label={label} title={label}>
      <Icon name={icon} />
      <small aria-hidden="true">{caption}</small>
      {action && <ClickHint action={action} sides={sides} />}
    </button>
  );
}

function GearButtons({ gear }: { gear: number }) {
  return (
    <>
      <RailButton label="Shift up" caption="Up" action="shiftUp" icon="up" />
      <div className="rv-square label" title="Virtual gear">
        {gear}
        <small>gear</small>
      </div>
      <RailButton label="Shift down" caption="Down" action="shiftDown" icon="down" />
    </>
  );
}

function Rail() {
  const iv = useInterval();
  const freeErg = useGame((s) => s.freeErg);
  const setFreeErg = useGame((s) => s.setFreeErg);
  const trainer = useGame((s) => s.trainer);
  const gear = useGame((s) => s.gear);
  const abortChallenge = useGame((s) => s.abortChallenge);
  const camera = useGame((s) => s.profile.settings.camera);
  const ergOk = !!trainer?.capabilities.erg;
  // "I'm done" only once the ramp itself has begun: stopping in the warm-up can't set an FTP
  const ramp = iv?.run.challenge.success.kind === 'ramp' && iv.snap.step.kind === 'work';
  const cooldown = iv?.snap.status === 'cooldown';
  const paused = useGame((s) => !!s.ride?.paused);
  const endRide = useGame((s) => s.endRide);
  const ergNow = !iv && freeErg.on;
  return (
    <div className="rv-rail">
      {!iv && ergOk && (
        <div className="rv-mode" role="group" aria-label="Trainer mode">
          <button className={!freeErg.on ? 'on' : ''} aria-pressed={!freeErg.on} onClick={() => setFreeErg({ on: false })} title="Sim: shift gears, and feel the hills">
            SIM
          </button>
          <button className={freeErg.on ? 'on' : ''} aria-pressed={freeErg.on} onClick={() => setFreeErg({ on: true })} title="ERG: the trainer holds a wattage">
            ERG
          </button>
        </div>
      )}
      {iv ? (
        <>
          {/* ERG steps: harder / easier move every target; free steps (sprints, challenges): shift gears */}
          {iv.run.ergActive ? (
            iv.workout && (
              <>
                <RailButton label={`Harder: +${ERG_STEP_W} W on every target`} caption={`+${ERG_STEP_W} W`} action="harder" icon="plus" />
                <RailButton label={`Easier: −${ERG_STEP_W} W on every target`} caption={`−${ERG_STEP_W} W`} action="easier" icon="minus" />
              </>
            )
          ) : (
            <GearButtons gear={gear} />
          )}
          {iv.workout && (
            <>
              {iv.snap.undo ? <RailButton label={`Undo: back to ${iv.snap.undo.label}`} caption="Undo" action="undo" icon="undo" /> : <RailButton label="Skip to the next step" caption="Skip" action="skip" icon="skip" />}
              <RailButton label={iv.snap.manualPause ? 'Resume' : 'Pause'} caption={iv.snap.manualPause ? 'Resume' : 'Pause'} action={iv.snap.manualPause ? 'resume' : 'pause'} icon={iv.snap.manualPause ? 'play' : 'pause'} />
            </>
          )}
        </>
      ) : ergNow ? (
        <>
          <RailButton label={`ERG +${ERG_STEP_W} W`} caption={`+${ERG_STEP_W} W`} action="harder" icon="plus" />
          <div className="rv-square label" title="ERG target">
            {freeErg.watts}
            <small>W</small>
          </div>
          <RailButton label={`ERG −${ERG_STEP_W} W`} caption={`−${ERG_STEP_W} W`} action="easier" icon="minus" />
        </>
      ) : (
        <GearButtons gear={gear} />
      )}
      <button className="rv-square captioned" onClick={nextCamera} aria-label={`Camera: ${CAMERA_NAMES[camera]}. Change camera`} title={`Camera: ${CAMERA_NAMES[camera]} (C)`}>
        <Icon name="camera" />
        <small aria-hidden="true">View</small>
      </button>
      {/* stopped pedalling in a free ride: the obvious next step is to end it (it's also in the corner menu) */}
      {!iv && paused && (
        <button className="rv-done end" onClick={endRide} title="End the ride and see your summary">
          End ride
        </button>
      )}
      {cooldown ? (
        <button className="rv-done" onClick={abortChallenge} title="Finish the cool-down now and see how you did">
          Finish
        </button>
      ) : (
        ramp && (
          <button className="rv-done" onClick={abortChallenge} title="End the ramp test here: your FTP comes from your best minute">
            I'm done
          </button>
        )
      )}
    </div>
  );
}

/** The corner button: back to the rest of the app (the ride carries on), or end the workout or the ride. */
function CornerMenu() {
  const [open, setOpen] = useState(false);
  const setScreen = useGame((s) => s.setScreen);
  const endRide = useGame((s) => s.endRide);
  const run = useGame((s) => s.run);
  const abortChallenge = useGame((s) => s.abortChallenge);
  const snapStatus = useGame((s) => s.runSnap?.status);
  const go = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const isWorkout = !!run?.challenge.workout;
  return (
    <div className="rv-corner">
      <button className="rv-square" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Menu" title="Home, Train, Profile, end the ride">
        <Icon name={open ? 'close' : 'home'} />
      </button>
      {open && (
        <div className="rv-menu" role="menu">
          <div className="muted small">Your ride keeps going.</div>
          <button role="menuitem" onClick={go(() => setScreen('home'))}>
            Home
          </button>
          <button role="menuitem" onClick={go(() => setScreen('challenges'))}>
            {run ? 'Train' : 'Take a challenge'}
          </button>
          <button role="menuitem" onClick={go(() => setScreen('profile'))}>
            Profile
          </button>
          <hr />
          {run && (
            <button role="menuitem" onClick={go(abortChallenge)}>
              {snapStatus === 'cooldown'
                ? 'Finish the cool-down'
                : isWorkout
                  ? 'End workout'
                  : run.challenge.success.kind === 'ramp'
                    ? "I'm done (end the test)"
                    : 'Abandon challenge'}
            </button>
          )}
          <button role="menuitem" className="danger" onClick={go(endRide)}>
            End ride
          </button>
        </div>
      )}
    </div>
  );
}
