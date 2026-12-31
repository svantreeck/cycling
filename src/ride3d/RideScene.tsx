/**
 * The 3D scene behind the ride view: the World, drawn every frame from the store.
 *
 * Loaded lazily (it brings three.js with it). Samples arrive a few times a second, so the rider's position is
 * predicted between them at the current speed and eased onto each new one; nothing jumps.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { lookOf } from '../game/look';
import { useLook } from '../store/useLook';
import { wheelGap } from '../game/pacer';
import type { Route } from '../game/routes';
import { routeOf, RUN_UP_M, START_IDS, STARTS, type StartId, type Trip } from '../game/world/trip';
import { useWorldShown } from '../components/ride/useWorldShown';
import { WorldLoading } from '../components/ride/WorldLoading';
import { browserName, saveCrash, startAgainWith, whatWent } from '../crashes';
import { isIOS } from '../device';
import { type GraphicsQuality, type Settings } from '../settings';
import { useGame, type GameState } from '../store/gameStore';
import { PREDICT_MAX_S, turnNow } from '../store/rideSlice';
import { buildingAhead, builtAhead, giveUpAhead } from '../worldAhead';
import { shadersNow } from './ahead';
import { Beat } from './beat';
import { Astray } from './book';
import { cardBack, openCard } from './card';
import { frameLog, GpuClock } from './frameRate';
import { Ghost } from './ghost';
import { PacerView } from './pacerView';
import { levelFor, levelName, Pace, picturedAs, type Detail, type Quality } from './quality';
import { quiet } from './quiet';
import { screen } from './screen';
import { bookFor, doWithout } from './shelf';
import { breathe, inSlices } from './steps';
import { World } from './world';
import { NO_WAY, wayAhead, type Riding } from './way';

/** where the rider was last drawn, so the finish panel shows the scene where the ride ended */
let lastDrawn = -RUN_UP_M;
/** and the way they went to get there (game/world/trip.ts) */
let lastTrip: Trip | undefined;
/** with no ride on, the world is seen from where the next one starts */
const FROM = Object.fromEntries(START_IDS.map((start) => [start, { start, switched: [] }])) as unknown as Record<StartId, Trip>;
/** the scene is shown once everything in view is ready to be drawn, or after this long (ms) */
const READY_MS = 15_000;
/** so many pictures at least until a scene has settled: they lean on the ones before them */
const SETTLES = 4;
/** out of sight, one that lacks something is looked at again after this long, for this long at most (ms) */
const LOOK_AGAIN_MS = 100;
const STAND_BY_MS = 60_000;
/** the rider may still be going through the starts, or looks: that takes them this long at most from one to the next (ms) */
const PICKS_MS = 500;
/** Auto graphics: wait this long before judging the frames, while things settle */
const SETTLE_MS = 4000;
/** the lighting effects were too slow on this device: scenes built later, for another sky, go without */
let effectsTooSlow = false;
/** and are drawn this much smaller, if that's what it took (quality.ts) */
let share = 1;
const pace = new Pace();
/** the graphics card was lost: until the rider picks another setting than `graphics`, scenes are built with no more than this */
let least: { graphics: GraphicsQuality; quality: Quality } | null = null;
const pictured = (detail: Detail, settings: Settings) => picturedAs(detail, share, settings);
const startAt = (g: GraphicsQuality): Quality => (least?.graphics === g ? least.quality : g === 'auto' && effectsTooSlow ? 'medium' : levelFor(g));
/** a card taken away in the background is only missed once the page shows again: this soon after (ms) */
const BACK_MS = 3000;
let shownAt = -Infinity;
/** when the picture last stopped by itself (pulse.ts) */
let stoppedAt: number | undefined;
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => (shownAt = performance.now()));
/** while the frame rate shows, time the graphics card this often (ms) */
const TIME_GPU_MS = 250;
/** how often it's noted how much of the graphics card's memory is used (ms) */
const MINUTE_MS = 60_000;
/** with no ride on, or paused, draw about 30 times a second: less heat and battery (just under 1/30 s, as frames never land exactly) */
const IDLE_FRAME_MS = 30;
/** smoothing of the speed used to lay out the workout ahead (s) */
const LAYOUT_SPEED_SEC = 4;
/** the rider moves to where the blocks leave room for them over about this long (s) */
const ROOM_SEC = 0.25;

/** One that breaks off mustn't take the rest of the loop with it: the next may be fine, and if none are, the world's pulse says so. */
function draw(world: World, ...frame: Parameters<World['frame']>) {
  try {
    world.frame(...frame);
  } catch (e) {
    broke(world, e);
  }
}
function broke(world: World, e: unknown) {
  world.pulse.broke(e);
  console.error('A frame broke off', e);
}

/** With no ride on, the world stands by for the next one: it's drawn out of sight as that will begin, until it's all there. False if it was `stopped`. */
async function standBy(world: World, start: StartId, stopped: () => boolean) {
  await breathe(PICKS_MS);
  if (stopped()) return false;
  const route = routeOf({ routeId: 'world', trip: FROM[start] });
  if (route !== world.route) world.setRoute(route);
  const until = performance.now() + STAND_BY_MS;
  for (let i = 0; i < SETTLES || (!world.ready && performance.now() < until); i++) {
    if (i >= SETTLES) await breathe(LOOK_AGAIN_MS);
    await drawUnseen(world, stopped);
    if (stopped()) return false;
  }
  return true;
}
/** And as nobody is waiting: what the first seconds of the ride would have to do besides, or some of it. */
async function goOn(world: World, stopped: () => boolean) {
  await quiet();
  await inSlices(world.paintAll(), stopped, quiet).catch((e) => broke(world, e));
  if (!world.introducing) return;
  while (world.introducing && !stopped()) await drawUnseen(world, stopped);
  // and one as it will be, with nothing in it that's only there to be introduced
  if (!stopped()) await drawUnseen(world, stopped);
}
/** The first picture of the next ride. */
async function drawUnseen(world: World, stopped: () => boolean) {
  await quiet();
  const now = { d: -RUN_UP_M, v: 0, cadence: 0, start: screen.start && { at: screen.start, waits: true }, room: screen.room };
  await inSlices(world.frameInSteps(1 / 60, now), stopped, quiet).catch((e) => broke(world, e));
}

/** What the way ahead goes by. A workout is laid out from the last reading, as that's when its clock was read, not from the rider as drawn. */
function ridingNow(s: GameState, route: Route, v: number): Riding {
  const { ride, run, runSnap: snap } = s;
  const { routeD, pacer, quests } = ride!;
  return {
    route,
    d: routeD,
    v,
    turn: turnNow(s)?.turn ?? null,
    attempt: quests.attempt?.id ?? null,
    workout: run && snap && snap.status !== 'done' ? { steps: run.steps, stepIndex: snap.stepIndex, stepElapsedSec: snap.stepElapsedSec, ftp: run.ftp, offsetW: snap.offsetW } : null,
    gap: pacer && s.pace.on ? wheelGap(pacer, routeD) : null,
  };
}

/** slower than this someone is standing still: a wheel that's still turning over isn't a rest */
const STANDS_KPH = 1;

interface Loading {
  share: number;
  doing: string;
  done: boolean;
}
/** how often the graphics card was lost, and what to say about it while the scene is built again */
interface Again {
  times: number;
  note: string;
}
/** what a scene has to know of the component it's for, and to tell it */
interface Owner {
  activeRef: RefObject<boolean>;
  failRef: RefObject<() => void>;
  stopRef: RefObject<(why: string) => void>;
  setWorld(w: World | null): void;
  setLoading(l: Loading): void;
  setAgain(change: (was: Again) => Again): void;
}

/**
 * Build the scene, and see to it that there's another if this one can't be built, or loses the graphics card. Returns how to
 * let go of it. What's written inside the component remembers the scene that was there at the time: each would hold on to the
 * one before it.
 */
function raise(box: HTMLElement, { activeRef, failRef, stopRef, setWorld, setLoading, setAgain }: Owner) {
  const { settings, cosmetics, levels } = useGame.getState().profile;
  let gone = false;
  let lost = false;
  const began = performance.now();
  /** it's only there for a ride that's yet to begin (worldAhead.ts) */
  const ahead = () => !useGame.getState().ride && !activeRef.current;
  if (least && least.graphics !== settings.graphics) least = null;
  const asked = startAt(settings.graphics);
  let w: World | undefined;
  /** how much of the graphics card's memory it used at the last full minute, and at the one before that */
  const memory: (number | undefined)[] = [];
  const watch = setInterval(() => memory.splice(0, 2, w?.graphicsMB, memory[0]), MINUTE_MS);
  /** build it all again, with a card and a canvas of its own */
  const startAgain = (why: string, stopped = false) => {
    if (gone || lost) return;
    lost = true;
    w?.dropCard();
    const now = performance.now();
    const away = document.hidden || now - shownAt < BACK_MS;
    const { quality, share: drawn } = w?.detail ?? { quality: asked, share: 1 };
    const { ride } = useGame.getState();
    const crash = {
      ...{ at: Date.now(), why, quality, share: drawn, away, browser: browserName(navigator.userAgent), shownSec: Math.round((now - began) / 1000) },
      ...(w && { mb: w.graphicsMB, shapesMb: w.shapesMB, beforeMb: memory[1], px: w.size }),
      ...(ride?.trip && { rodeM: Math.round(ride.routeD), from: STARTS[ride.trip.start].name }),
    };
    console.warn('The 3D view stopped', why);
    if (ahead() && !away) {
      saveCrash(crash);
      return giveUpAhead();
    }
    const next = startAgainWith(quality, away, stopped ? { now, before: stoppedAt } : undefined);
    saveCrash({ ...crash, flat: !next });
    if (stopped) stoppedAt = now;
    if (!next) return failRef.current();
    if (next !== quality) {
      least = { graphics: useGame.getState().profile.settings.graphics, quality: next };
      share = 1;
    }
    const { held } = useGame.getState();
    const note = next === quality && !stopped ? '' : `The graphics stopped, so they're starting again${next === quality ? '' : ` on ${levelName({ quality: next, share: 1 })}`}.${ride && !held ? ' Your ride goes on.' : ''}`;
    setWorld(null);
    setLoading({ share: 0, doing: '', done: false });
    setAgain((a) => ({ ...a, note }));
    void cardBack().then((there) => {
      if (gone) return;
      if (there) return setAgain((a) => ({ ...a, times: a.times + 1 }));
      saveCrash({ ...crash, at: Date.now(), why: 'The browser had no graphics card to give after that', flat: true });
      failRef.current();
    });
  };
  /**
   * It can't be built, or not just now: a browser may have no graphics card to give for a moment, or no memory yet, as what a
   * lost one had is only let go of later on.
   */
  const fail = (e: unknown) => {
    // a lost card can break things a moment before it's said to be lost
    setTimeout(() => {
      if (gone || lost) return;
      if (!(e instanceof Astray)) return startAgain(`It couldn't be built: ${whatWent(e)}`);
      console.warn('Built without the book', e);
      doWithout();
      setAgain((a) => ({ note: '', times: a.times + 1 }));
    }, 500);
  };
  let canvas: HTMLCanvasElement | undefined;
  const fit = () => w?.resize(box.clientWidth, box.clientHeight);
  const ro = new ResizeObserver(fit);
  setWorld(null);
  setLoading({ share: 0, doing: '', done: false });
  if (ahead()) buildingAhead();
  const build = async () => {
    // a canvas of the page's own won't always do
    canvas = (await openCard()).canvas();
    if (gone) return;
    box.append(canvas);
    const own = (w = new World(canvas, routeOf({ routeId: 'world', trip: useGame.getState().ride?.trip ?? lastTrip ?? FROM[useGame.getState().tripStart] }), {
      theme: settings.sky,
      look: lookOf(cosmetics, levels.level),
      quality: asked,
      gently: ahead,
      book: bookFor(settings.sky, asked, ahead),
      shaders: shadersNow(settings.sky, asked, ahead),
    }));
    w.setDetail(pictured(w.detail, settings));
    fit();
    ro.observe(box);
    // the graphics card can be taken away, by the phone or by a driver that restarts, or by Safari for reasons of its own (renderer.ts)
    w.renderer.onDeviceLost = ({ message, reason }) => startAgain([reason, message].filter(Boolean).join(': '), reason === 'destroyed');
    stopRef.current = (why) => startAgain(why, true);
    const ready = await w.load((share, doing) => !gone && !lost && setLoading({ share, doing, done: false }), () => gone || lost);
    if (ready) setWorld(own);
  };
  build().catch(fail);
  return () => {
    gone = true;
    clearInterval(watch);
    ro.disconnect();
    w?.dispose();
    canvas?.remove();
  };
}

interface Props {
  /** false while a page is showing: the scene stops drawing, once it's ready for the next ride if there's none on */
  active: boolean;
  /** It failed: show the flat backdrop instead */
  onFail: () => void;
}

export default function RideScene({ active, onFail }: Props) {
  /** what the canvas is in: each world comes with its own */
  const boxRef = useRef<HTMLDivElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [loading, setLoading] = useState<Loading>({ share: 0, doing: '', done: false });
  const [again, setAgain] = useState<Again>({ times: 0, note: '' });
  /** it has been drawn since it came into view */
  const [shown, setShown] = useState(false);
  const riding = useGame((s) => !!s.ride);
  const lookingBack = useGame((s) => !!s.lastRide);
  const nextStart = useGame((s) => s.tripStart);
  // while the rider is on another page nothing is drawn: then it's enough that it's ready
  useWorldShown(active ? shown : riding && !!world);
  const sky = useGame((s) => s.profile.settings.sky);
  const graphics = useGame((s) => s.profile.settings.graphics);
  const smooth = useGame((s) => s.profile.settings.smooth);
  /** High is Ultra drawn smaller: from one to the other it needn't be built again */
  const build = graphics === 'high' ? 'ultra' : graphics;
  const look = useLook();
  const failRef = useRef(onFail);
  failRef.current = onFail;
  const activeRef = useRef(active);
  activeRef.current = active;
  /** the picture has stopped, and why */
  const stopRef = useRef<(why: string) => void>(() => {});

  // the world is rebuilt only for a new sky or level of detail, or once the graphics card was lost; everything else changes on the live one
  useEffect(() => raise(boxRef.current!, { activeRef, failRef, stopRef, setWorld, setLoading, setAgain }), [sky, build, again.times]);

  useEffect(() => {
    // it was built with less, as the graphics card was lost, and the rider picked again
    if (world && least && least.graphics !== graphics) return setAgain((a) => ({ note: '', times: a.times + 1 }));
    world?.setDetail(pictured(world.detail, useGame.getState().profile.settings));
  }, [world, graphics, smooth]);
  useEffect(() => world?.setRider(look), [world, look]);

  // nothing is drawn while there's another page, but the world stands by for the next ride
  useEffect(() => {
    if (!world || active || riding || (lookingBack && lastTrip)) return;
    lastDrawn = -RUN_UP_M;
    lastTrip = undefined;
    let over = false;
    const stopped = () => over;
    void standBy(world, nextStart, stopped).then((there) => {
      if (!there) return;
      setLoading((l) => ({ ...l, share: 1, done: true }));
      builtAhead();
      void goOn(world, stopped);
    });
    return () => {
      over = true;
    };
  }, [world, active, riding, lookingBack, nextStart, look, graphics, smooth]);

  // the frame loop, only while the ride is showing
  useEffect(() => {
    if (!world || !active) return;
    const box = boxRef.current!;
    let raf = 0;
    let last = performance.now();
    let from = useGame.getState().tripStart;
    const start = useGame.getState().ride;
    let d = start?.routeD ?? lastDrawn;
    let seenD = start?.routeD ?? null;
    // the ride clock as drawn: eased exactly like the distance, so the ghost and the rider line up
    let sec = start?.elapsedSec ?? 0;
    let seenSec = start?.elapsedSec ?? null;
    let seenAt = last;
    const ghost = new Ghost();
    const pacer = new PacerView();
    let rideId = start?.startedAt ?? null;
    // a steady speed for laying out the workout ahead: a second's wobble shouldn't move a step change 150 s away
    let layoutV = (useGame.getState().virtualKph ?? 0) / 3.6;
    let round = false;
    let way = NO_WAY;
    /** what `way` was worked out from */
    let wayOf: GameState | null = null;
    let wayRoute: Route | null = null;
    const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const room = { ...screen.room };
    // Auto graphics: watch the frames once things have settled
    pace.reset();
    let settleFrom = 0;
    let first = true;
    const gpu = new GpuClock();
    const beat = new Beat(!isIOS());
    const began = last;
    // the frame rate counts from one frame of the ride to the next, but not while the browser tab was hidden; paused, only for how it is now
    let riding = false;
    let paused = false;
    const hid = () => (riding = paused = false);
    document.addEventListener('visibilitychange', hid);

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const s = useGame.getState();
      const { ride } = s;
      const idle = !ride || ride.paused;
      if (now - last < (idle && !first ? IDLE_FRAME_MS : beat.ms)) return;
      const gap = now - last;
      const dt = Math.min(0.1, gap / 1000);
      last = now;
      const started = performance.now();
      if (ride && (riding || paused)) frameLog.add(ride.startedAt, gap, paused);
      frameLog.detail = world.detail;
      if (riding && !idle) beat.add(now, gap);
      riding = !idle;
      paused = !!ride?.paused;
      const v = ride && !ride.paused ? (s.virtualKph ?? 0) / 3.6 : 0;

      if (ride) {
        if (ride.startedAt !== rideId) {
          // a new ride: start from where it starts
          rideId = ride.startedAt;
          d = ride.routeD;
          sec = ride.elapsedSec;
          seenD = null;
          ghost.reset();
          pacer.reset();
        }
        if (ride.routeD !== seenD || ride.elapsedSec !== seenSec) {
          seenD = ride.routeD;
          seenSec = ride.elapsedSec;
          seenAt = now;
        }
        const since = ride.paused ? 0 : Math.min(PREDICT_MAX_S, (now - seenAt) / 1000);
        const predicted = ride.routeD + v * since;
        const predictedSec = ride.elapsedSec + since;
        if (Math.abs(predicted - d) > 60) {
          d = predicted;
          sec = predictedSec;
        } else {
          // ease toward the prediction, never backwards
          const ease = 1 - Math.exp(-dt * 4);
          d = Math.max(d, d + (predicted - d) * ease);
          sec = Math.max(sec, sec + (predictedSec - sec) * ease);
        }
        lastDrawn = d;
        lastTrip = ride.trip;
      } else if (!s.lastRide && (d !== -RUN_UP_M || lastTrip)) {
        // the finish panel is closed: back to the start line for the next ride
        d = lastDrawn = -RUN_UP_M;
        lastTrip = undefined;
      }
      // the road ahead changes when you choose another way at a junction, and is laid out further as you go
      const route = routeOf({ routeId: 'world', trip: ride?.trip ?? lastTrip ?? FROM[s.tripStart], routeD: d });
      if (route !== world.route) world.setRoute(route);
      // another start is somewhere else altogether: it fades in once it's all there
      if (!ride && s.tripStart !== from) {
        const [a, b] = [STARTS[from], STARTS[s.tripStart]];
        from = s.tripStart;
        if (a.road !== b.road || a.d !== b.d) box.classList.add('moving');
      } else if (world.ready) box.classList.remove('moving');

      const move = first || lessMotion.matches ? 1 : 1 - Math.exp(-dt / ROOM_SEC);
      room.numbers += (screen.room.numbers - room.numbers) * move;
      room.between += (screen.room.between - room.between) * move;

      layoutV += (v - layoutV) * (1 - Math.exp(-dt / LAYOUT_SPEED_SEC));
      // it only changes with something else: a reading from the trainer, a press of a button
      if (s !== wayOf || route !== wayRoute) {
        [wayOf, wayRoute] = [s, route];
        way = ride ? wayAhead(ridingNow(s, route, layoutV)) : NO_WAY;
      }

      draw(world, dt, {
        d,
        v,
        // a trainer that can't tell the cadence: legs turn at an easy one while there's power
        cadence: !ride || !s.sample ? 0 : s.sample.noCadence ? (s.sample.power > 0 ? 80 : 0) : s.sample.cadence,
        way,
        // not before it has begun, nor while it waits for the world
        standing: !!ride && ride.elapsedSec > 0 && !s.held && (s.virtualKph ?? 0) < STANDS_KPH,
        still: lessMotion.matches,
        start: screen.start && { at: screen.start, waits: s.held || (!ride && !s.lastRide) },
        room,
        ghost: ride ? ghost.step({ dt, route, d, v, sec, attempt: ride.quests.attempt, lap: ride.quests.lap, records: s.profile.segments, on: s.profile.settings.ghost && !s.pace.on }) : null,
        pacer: ride ? pacer.step({ dt, d, pacer: ride.pacer ?? null, routeD: ride.routeD, paused: ride.paused }) : null,
      });

      if (screen.tag) {
        const { x, y, seen } = world.pacerAt;
        screen.tag(x, y, seen);
      }
      if (screen.round && round !== world.goesRound) screen.round((round = world.goesRound));

      const why = world.pulse.stopped(now);
      if (why) {
        cancelAnimationFrame(raf);
        return stopRef.current(why);
      }

      if (ride && s.profile.settings.fps) {
        const { startedAt: of } = ride;
        frameLog.tookJs(of, performance.now() - started);
        gpu.frame(() => world.drawn(), (ms) => {
          frameLog.tookGpu(of, ms);
          frameLog.mb = world.graphicsMB;
        }, TIME_GPU_MS);
      }

      // the first frames are without what the graphics card isn't ready for, but don't wait for ever
      if (first && (world.ready || now - began > READY_MS)) {
        first = false;
        // from once it's drawn, which can take a while itself
        settleFrom = performance.now();
        setLoading((l) => ({ ...l, share: 1, done: true }));
        setShown(true);
        builtAhead();
      }

      // skipping the first few seconds, and idle frames, slow on purpose
      if (!idle && !first && s.profile.settings.graphics === 'auto' && now - settleFrom > SETTLE_MS) {
        const next = pace.add(dt, world.detail, window.devicePixelRatio);
        if (next) {
          if (next.quality !== 'ultra') effectsTooSlow = true;
          share = next.share;
          world.setDetail(pictured(next, s.profile.settings));
          settleFrom = now;
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', hid);
      setShown(false);
    };
  }, [world, active]);

  return (
    <>
      {/* what it last drew shouldn't show behind the loading card */}
      <div ref={boxRef} className="rv-canvas" style={{ visibility: loading.done ? undefined : 'hidden' }} />
      <WorldLoading {...loading} note={again.note} />
    </>
  );
}
