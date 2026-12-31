/** The start line you've picked: a picture that was taken there (ride3d/startPictures.ts), and you waiting at it, as you look now. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Look } from '../../game/look';
import { START_IDS, type StartId } from '../../game/world/trip';
import { has3D } from '../../has3d';
import { tellHomeThere } from '../../homeThere';
import { PICTURE_ASPECT, RIDER_IN_PICTURE as PART, screen } from '../../ride3d/screen';
import type { Settings } from '../../settings';
import type { Mood } from '../FlatAvatar';
import type { Phase } from '../shell/usePhase';
import './startPicture.css';
import { useLayers } from './useLayers';

type Sky = Settings['sky'];

const TAKEN = import.meta.glob<string>('../../assets/starts/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const taken = (name: string) => TAKEN[`../../assets/starts/${name}.webp`];

/** the others are fetched this long after the one that's shown is there (ms) */
const OTHERS_MS = 2500;

const percent = (v: number) => `${v * 100}%`;
const PLACE: CSSProperties = { left: percent(PART.x), top: percent(PART.y), width: percent(PART.w), height: percent(PART.h) };
/** the rider's canvas is as wide as this for its height, so many points for each of the screen's at most, and in steps, so that it isn't drawn again for every little change */
const WIDE = (PART.w * PICTURE_ASPECT) / PART.h;
const SHARP = 2;
const STEP_PX = 64;

export function StartPicture({ start, sky, look, mood, phase, onRider }: { start: StartId; sky: Sky; look: Look; mood: Mood; phase: Phase; /** they've been tapped */ onRider?(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const px = useRiderSize(box);
  const at = `${start}-${sky}`;
  const pictures = useLayers(at);
  /** how often they were gone, with the graphics card that had drawn them */
  const [gone, setGone] = useState(0);
  const riders = useLayers(JSON.stringify({ start, sky, look, mood, px, gone }));
  const there = pictures.layers.some((l) => l.ready);
  const rider = there && riders.layers.some((l) => l.ready);
  const all = has3D() ? rider : there;
  useEffect(() => {
    if (all) tellHomeThere();
  }, [all]);
  useOthersSoon(there, sky);
  usePlaceOnScreen(box, phase);
  return (
    <div ref={box} className="start-picture">
      {pictures.layers.map(({ key, ready }, i) => (
        <div key={key} className="layer" data-on={ready || undefined}>
          <img src={taken(key)} alt="" fetchPriority={i ? 'auto' : 'high'} onLoad={() => pictures.ready(key)} />
          {/* the rider's shadow comes with them */}
          {has3D() && <img src={taken(`${key}-shade`)} alt="" className="shade" data-on={rider || undefined} />}
        </div>
      ))}
      {has3D() && px > 0 && riders.layers.map(({ key, ready }) => <Rider key={key} of={JSON.parse(key)} on={ready && there} onReady={() => riders.ready(key)} onGone={() => setGone((n) => n + 1)} />)}
      {rider && !phase && onRider && <button className="start-you" aria-label="Change your look in the garage" onClick={onRider} />}
    </div>
  );
}

interface Pose {
  start: StartId;
  sky: Sky;
  look: Look;
  mood: Mood;
  px: number;
  gone: number;
}

/** You, in a picture of your own over the other. It's drawn once, and another takes its place when anything about it changes. */
function Rider({ of: { px, gone: _, ...pose }, on, onReady, onGone }: { of: Pose; on: boolean; onReady(): void; onGone(): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false;
    let rider: { draw(): Promise<void>; dispose(): void } | undefined;
    import('../../ride3d/startRider')
      .then(async ({ StartRider }) => {
        if (gone) return;
        rider = new StartRider(canvas.current!, pose, onGone);
        await rider.draw();
        if (!gone) onReady();
      })
      // there's no 3D after all, or no network: then it's only the picture
      .catch((e) => !gone && console.warn("The rider couldn't be drawn", e));
    return () => {
      gone = true;
      rider?.dispose();
    };
    // everything it depends on is in its key
  }, []);
  return <canvas ref={canvas} className="layer" data-on={on || undefined} width={px} height={Math.round(px / WIDE)} style={PLACE} aria-hidden="true" />;
}

/** How wide the rider's canvas is, in the screen's own points. */
function useRiderSize(box: React.RefObject<HTMLDivElement | null>) {
  const [px, setPx] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      const wide = box.current!.offsetWidth * PART.w * Math.min(SHARP, window.devicePixelRatio);
      if (wide) setPx(Math.ceil(wide / STEP_PX) * STEP_PX);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [box]);
  return px;
}

/** Once the picture is there, the other starts' are fetched too, for the arrows not to have to wait. */
function useOthersSoon(there: boolean, sky: Sky) {
  useEffect(() => {
    if (!there) return;
    const t = setTimeout(() => {
      for (const id of START_IDS) for (const of of has3D() ? ['', '-shade'] : ['']) new Image().src = taken(`${id}-${sky}${of}`);
    }, OTHERS_MS);
    return () => clearTimeout(t);
  }, [there, sky]);
}

/** Tells the 3D view where the picture is on the screen, again as you press Start: the ride begins with that view. */
function usePlaceOnScreen(box: React.RefObject<HTMLDivElement | null>, phase: Phase) {
  useLayoutEffect(() => {
    const tell = () => {
      const { left, top, width, height } = box.current!.getBoundingClientRect();
      const [w, h] = [window.innerWidth, window.innerHeight];
      // some pages leave it out where there's little room
      if (width) screen.start = { x: left / w, y: top / h, w: width / w, h: height / h };
    };
    tell();
    window.addEventListener('resize', tell);
    return () => window.removeEventListener('resize', tell);
  }, [box, phase]);
}
