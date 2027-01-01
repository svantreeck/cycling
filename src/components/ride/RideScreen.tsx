/**
 * What's drawn over the 3D view during a ride: big blocks along the edges, and the road in the middle left free. What's on
 * it follows from what the rider is doing, and one thing at a time takes the corner (cornerWords.ts).
 *
 * Nothing here is drawn by React every frame: each block asks the store for just the words it shows, and what does move
 * all the time, a running clock and the pacer's tag, is written straight to the page.
 */
import { useEffect, useRef, useState } from 'react';
import { ROOM, screen, type Room } from '../../ride3d/screen';
import { useGame } from '../../store/gameStore';
import { Corner } from './Corner';
import { Dial } from './Dial';
import { FrameRate } from './FrameRate';
import { Menu } from './Menu';
import { Modes } from './Modes';
import { Body, NoTrainer, Numbers, Stopped, Watts } from './Numbers';
import { PacerTag } from './PacerTag';
import './ride.css';
import { Cracking, NextStep, StepClock, StepPaused } from './StepClock';
import { useRoom } from './useRoom';
import { WorldMap } from './WorldMap';

/** the rider is no wider than this, either way from the middle of the screen, as a share of its width; and while the camera goes round them, their bike */
const RIDER = 0.07;
const BIKE = 0.1;

/** What the numbers at the bottom of the ride screen leave for the rider. */
function roomIn(blocks: HTMLElement): Room {
  const { clientWidth: w, clientHeight: h } = blocks;
  const watts = blocks.querySelector<HTMLElement>('.low')!;
  // held upright, what says that you've stopped reaches under you
  const stopped = blocks.querySelector<HTMLElement>('.paused');
  const under = stopped && stopped.offsetLeft < w * (0.5 + BIKE) ? stopped.offsetTop : h;
  const inWay = (right: number) => right >= w * (0.5 - RIDER);
  // speed, heart and legs, beside the watts or above them, only count where they reach as far as the rider
  const body = watts.querySelector<HTMLElement>('.body');
  const beside = body && inWay(watts.offsetLeft + body.offsetLeft + body.offsetWidth) ? watts.offsetTop + body.offsetTop : h;
  const numbers = Math.min(watts.offsetTop, under, beside) / h;
  return { numbers, between: inWay(watts.offsetLeft + watts.offsetWidth) ? numbers : Math.max(numbers, Math.min(ROOM.between, beside / h)) };
}

export function RideScreen() {
  const root = useRef<HTMLDivElement>(null);
  const startedAt = useGame((s) => s.ride!.startedAt);
  const run = useGame((s) => !!s.run);
  const paused = useGame((s) => (s.run ? !!s.runSnap?.paused : !!s.ride!.paused));
  const pacing = useGame((s) => s.pace.on && !s.run);
  const trainer = useGame((s) => s.conn === 'connected');
  const menu = useGame((s) => s.menu);
  const outcome = useGame((s) => !!s.outcome);
  const rests = useResting();
  // what's measured of the rider's body, and so how much there is of it, comes and goes with the devices
  const body = useGame((s) => (s.run && s.conn === 'connected' ? (s.hrm ? 1 : 0) + (s.sample && !s.sample.noCadence ? 2 : 0) : 0));
  useRoom(root, roomIn, `${paused} ${body}`);
  return (
    <div ref={root} className="ride-screen" data-rests={rests || undefined} data-menu={menu ?? undefined} data-over={outcome || undefined}>
      {pacing && <PacerTag />}
      {menu === 'map' && <WorldMap />}
      <div className="low">
        {trainer ? <Watts /> : <NoTrainer />}
        {trainer && run && <Body />}
      </div>
      {run ? paused ? <StepPaused /> : <StepClock /> : paused ? <Stopped /> : <Numbers />}
      {run ? <NextStep /> : !outcome && <Modes />}
      {run && <Cracking />}
      <Corner />
      <Dial />
      <FrameRate ride={startedAt} />
      <Menu />
    </div>
  );
}

/** While the camera goes round the rider, who's resting, the blocks they don't need step aside. */
function useResting() {
  const [rests, setRests] = useState(false);
  useEffect(() => {
    screen.round = setRests;
    return () => {
      if (screen.round === setRests) screen.round = null;
    };
  }, []);
  return rests;
}
