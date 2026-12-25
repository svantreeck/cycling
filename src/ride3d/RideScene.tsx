/**
 * The 3D scene behind the ride view: one World for the route, drawn every frame from the store.
 *
 * Loaded lazily (it brings three.js with it). Samples arrive a few times a second, so the rider's position is
 * predicted between them at the current speed and eased onto each new one; nothing jumps.
 */
import { useEffect, useRef, useState } from 'react';
import { bikeSetupFor } from '../game/equipment';
import { lookOf } from '../game/look';
import { useLook } from '../store/useLook';
import { wheelWatts } from '../game/pacer';
import type { RouteId } from '../game/routes';
import { routeOf, START_IDS, STARTS, type StartId, type Trip } from '../game/world/trip';
import { WorldLoading } from '../components/ride/WorldLoading';
import type { GraphicsQuality } from '../settings';
import { useGame } from '../store/gameStore';
import { frameLog } from './frameRate';
import { Ghost } from './ghost';
import { PacerView } from './pacerView';
import { Pace, type Quality } from './quality';
import { World } from './world';
import { gradeAhead, GuideEaser, guideAhead } from './guide';

/** where the rider was last drawn on each route, so the finish panel shows the scene where the ride ended */
const lastDrawn = new Map<RouteId, number>();
/** and the way they went to get there, in the world (game/world/trip.ts) */
let lastTrip: Trip | undefined;
/** with no ride on, the world is seen from where the next one starts */
const FROM = Object.fromEntries(START_IDS.map((start) => [start, { start, switched: [] }])) as unknown as Record<StartId, Trip>;
/** predict at most this far past the last sample (s), in case they stop coming */
const PREDICT_MAX_S = 1.5;
/** the scene is shown once everything in view is ready to be drawn, or after this long (ms) */
const READY_MS = 15_000;
/** Auto graphics: wait this long before judging the frames, while things settle */
const SETTLE_MS = 4000;
/** the lighting effects were too slow on this device: scenes built later, for another route or sky, go without */
let effectsTooSlow = false;
/** and are drawn this much smaller, if that's what it took (quality.ts) */
let share = 1;
const pace = new Pace();
const startAt = (g: GraphicsQuality): Quality => (g !== 'auto' ? g : effectsTooSlow ? 'high' : 'ultra');
/** with no ride on, or paused, draw about 30 times a second: less heat and battery (just under 1/30 s, as frames never land exactly) */
const IDLE_FRAME_MS = 30;
/** while riding, every other frame on a 120 Hz screen (8.3 ms apart), and every frame on a 60 Hz one */
const RIDE_FRAME_MS = 10;
/** smoothing of the speed used to lay out the workout ahead (s) */
const LAYOUT_SPEED_SEC = 4;

interface Props {
  routeId: RouteId;
  /** false while another tab is showing: the scene stops drawing */
  active: boolean;
  /** It failed: show the flat backdrop instead */
  onFail: () => void;
}

export default function RideScene({ routeId, active, onFail }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [loading, setLoading] = useState({ share: 0, doing: '', done: false });
  const sky = useGame((s) => s.profile.settings.sky);
  const graphics = useGame((s) => s.profile.settings.graphics);
  const camera = useGame((s) => s.profile.settings.camera);
  const look = useLook();
  const failRef = useRef(onFail);
  failRef.current = onFail;

  // the world is rebuilt only for a new route, sky or level of detail; everything else changes on the live one
  useEffect(() => {
    const canvas = canvasRef.current!;
    const { settings, cosmetics, levels } = useGame.getState().profile;
    let gone = false;
    const fail = (e: unknown) => {
      if (gone) return;
      console.warn('3D view unavailable', e);
      failRef.current();
    };
    setLoading({ share: 0, doing: '', done: false });
    let w: World;
    try {
      w = new World(canvas, routeOf({ routeId, trip: useGame.getState().ride?.trip ?? lastTrip ?? FROM[useGame.getState().tripStart] }), {
        theme: settings.sky,
        camera: settings.camera,
        look: lookOf(cosmetics, levels.level),
        quality: startAt(settings.graphics),
      });
      if (settings.graphics === 'auto') w.setDetail({ ...w.detail, share });
    } catch (e) {
      return fail(e);
    }
    const resize = () => w.resize(canvas.clientWidth, canvas.clientHeight);
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    // the graphics card can be taken away, by the phone or by a driver that restarts
    w.renderer.onDeviceLost = () => !gone && failRef.current();
    w.load((share, doing) => !gone && setLoading({ share, doing, done: false }), () => gone).then((ready) => ready && setWorld(w), fail);
    return () => {
      gone = true;
      ro.disconnect();
      setWorld(null);
      w.dispose();
    };
  }, [routeId, sky, graphics]);

  useEffect(() => world?.setCamera(camera), [world, camera]);
  useEffect(() => world?.setRider(look), [world, look]);

  // the frame loop, only while the ride tab is showing
  useEffect(() => {
    if (!world || !active) return;
    const canvas = canvasRef.current!;
    let raf = 0;
    let last = performance.now();
    let from = useGame.getState().tripStart;
    const start = useGame.getState().ride;
    let d = start?.routeId === routeId ? start.routeD : lastDrawn.get(routeId) ?? 0;
    let seenD = start?.routeD ?? null;
    // the ride clock as drawn: eased exactly like the distance, so the ghost and the rider line up
    let sec = start?.elapsedSec ?? 0;
    let seenSec = start?.elapsedSec ?? null;
    let seenAt = last;
    const ghost = new Ghost();
    const pacer = new PacerView();
    let rideId = start?.startedAt ?? null;
    const easer = new GuideEaser();
    // a steady speed for laying out the workout ahead: a second's wobble shouldn't move a step change 150 s away
    let layoutV = (useGame.getState().virtualKph ?? 0) / 3.6;
    // Auto graphics: watch the frames once things have settled
    pace.reset();
    let settleFrom = 0;
    let first = true;
    const began = last;
    // the frame rate only counts from one riding frame to the next: not pauses, nor while the browser tab was hidden
    let riding = false;
    const hid = () => (riding = false);
    document.addEventListener('visibilitychange', hid);

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const s = useGame.getState();
      const ride = s.ride?.routeId === routeId ? s.ride : null;
      const idle = !ride || ride.paused;
      if (now - last < (idle && !first ? IDLE_FRAME_MS : RIDE_FRAME_MS)) return;
      const gap = now - last;
      const dt = Math.min(0.1, gap / 1000);
      last = now;
      if (ride && riding) frameLog.add(ride.startedAt, gap);
      frameLog.detail = world.detail;
      frameLog.by = (world.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL';
      riding = !idle;
      const ftp = s.run?.ftp ?? s.profile.ftp;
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
        lastDrawn.set(routeId, d);
        lastTrip = ride.trip;
      } else if (!s.lastRide && (d !== 0 || lastTrip)) {
        // the finish panel is closed: back to the start line for the next ride
        d = 0;
        lastDrawn.set(routeId, 0);
        lastTrip = undefined;
      }
      // the road ahead changes when you choose another way at a junction, and is laid out further as you go
      const route = routeOf({ routeId, trip: ride?.trip ?? lastTrip ?? FROM[s.tripStart], routeD: d });
      if (route !== world.route) world.setRoute(route);
      // another start is somewhere else altogether: it fades in once it's all there
      if (!ride && s.tripStart !== from) {
        const [a, b] = [STARTS[from], STARTS[s.tripStart]];
        from = s.tripStart;
        if (routeId === 'world' && (a.road !== b.road || a.d !== b.d)) canvas.classList.add('moving');
      } else if (world.ready) canvas.classList.remove('moving');

      layoutV += (v - layoutV) * (1 - Math.exp(-dt / LAYOUT_SPEED_SEC));
      const snap = s.runSnap;
      const workout =
        s.run && snap && snap.status !== 'done'
          ? { steps: s.run.challenge.steps, stepIndex: snap.stepIndex, stepElapsedSec: snap.stepElapsedSec, offsetW: snap.offsetW }
          : null;
      // a workout is laid out from the last sample (where the step clock was read), not the drawn position, which
      // runs ahead of it between samples; then each step change eases onto its new place
      const raw = workout ? guideAhead({ d: ride ? ride.routeD : d, v: layoutV, ftp, workout }) : [];
      const guide = easer.ease(raw, dt, d);

      world.frame(dt, {
        d,
        v,
        // a trainer that can't tell the cadence: legs turn at an easy one while there's power
        cadence: !ride || !s.sample ? 0 : s.sample.noCadence ? (s.sample.power > 0 ? 80 : 0) : s.sample.cadence,
        powerFrac: ride ? (s.sample?.power ?? 0) / ftp : null,
        target: workout ? guide[0]?.frac ?? null : ride && s.freeErg.on ? s.freeErg.watts / ftp : ride?.pacer && s.pace.on ? wheelWatts(s.pace.watts, ride.pacer, s.profile, bikeSetupFor(s.profile.levels.level)) / ftp : null,
        grades: gradeAhead(route, d),
        guide,
        ghost: ride ? ghost.step({ dt, route, d, v, sec, attempt: ride.quests.attempt, lap: ride.quests.lap, records: s.profile.segments, on: s.profile.settings.ghost && !s.pace.on }) : null,
        pacer: ride ? pacer.step({ dt, d, pacer: ride.pacer ?? null, routeD: ride.routeD, paused: ride.paused }) : null,
      });

      // the first frames are without what the graphics card isn't ready for, but don't wait for ever
      if (first && (world.ready || now - began > READY_MS)) {
        first = false;
        // from once it's drawn, which can take a while itself
        settleFrom = performance.now();
        setLoading((l) => ({ ...l, share: 1, done: true }));
      }

      // skipping the first few seconds, and idle frames, slow on purpose
      if (!idle && !first && s.profile.settings.graphics === 'auto' && now - settleFrom > SETTLE_MS) {
        const next = pace.add(dt, world.detail, window.devicePixelRatio);
        if (next) {
          if (next.quality !== 'ultra') effectsTooSlow = true;
          share = next.share;
          world.setDetail(next);
          settleFrom = now;
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', hid);
    };
  }, [world, active, routeId]);

  return (
    <>
      {/* what it last drew shouldn't show behind the loading card */}
      <canvas ref={canvasRef} className="rv-canvas" style={{ visibility: loading.done ? undefined : 'hidden' }} />
      <WorldLoading routeId={routeId} {...loading} />
    </>
  );
}
