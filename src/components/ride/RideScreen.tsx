/**
 * What's drawn over the 3D view during a ride: big blocks along the edges, and the road in the middle left free. What's on
 * it follows from what the rider is doing, and one thing at a time takes the corner (cornerWords.ts).
 *
 * Nothing here is drawn by React every frame: each block asks the store for just the words it shows, and what does move
 * all the time, a running clock and the pacer's tag, is written straight to the page.
 */
import { useEffect, useRef, useState } from 'react';
import { ROOM, screen } from '../../ride3d/screen';
import { useGame } from '../../store/gameStore';
import { OutcomeCard } from '../OutcomeCard';
import { Corner } from './Corner';
import { Dial } from './Dial';
import { FrameRate } from './FrameRate';
import { Menu } from './Menu';
import { Modes } from './Modes';
import { NoTrainer, Numbers, Stopped, Watts } from './Numbers';
import { PacerTag } from './PacerTag';
import './ride.css';
import { Cracking, StepClock, StepPaused } from './StepClock';
import { WorkoutMap } from './WorkoutMap';
import { WorldMap } from './WorldMap';

export function RideScreen() {
  const root = useRef<HTMLDivElement>(null);
  const low = useRef<HTMLDivElement>(null);
  const startedAt = useGame((s) => s.ride!.startedAt);
  const run = useGame((s) => !!s.run);
  const paused = useGame((s) => (s.run ? !!s.runSnap?.paused : !!s.ride!.paused));
  const pacing = useGame((s) => s.pace.on && !s.run);
  const trainer = useGame((s) => s.conn === 'connected');
  const menu = useGame((s) => s.menu);
  const picking = useGame((s) => !!s.workoutMap);
  const outcome = useGame((s) => !!s.outcome);
  const rests = useResting();
  useRoom(root, low);
  return (
    <div ref={root} className="ride-screen" data-rests={rests || undefined} data-menu={menu ?? undefined}>
      {pacing && <PacerTag />}
      {menu === 'map' && <WorldMap />}
      <div ref={low} className="low">
        {trainer ? <Watts /> : <NoTrainer />}
      </div>
      {run ? paused ? <StepPaused /> : <StepClock /> : paused ? <Stopped /> : <Numbers />}
      {run ? <Cracking /> : <Modes />}
      <Dial />
      <Corner />
      <FrameRate ride={startedAt} />
      <Menu />
      {picking && <WorkoutMap />}
      {outcome && (
        <div className="rv-overlay">
          <OutcomeCard />
        </div>
      )}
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

/** the rider is no wider than this, either way from the middle of the screen, as a share of its width */
const RIDER = 0.07;

/** Tells the camera where the numbers at the bottom begin, whenever the screen's size changes: the rider belongs just above them. */
function useRoom(root: React.RefObject<HTMLDivElement | null>, low: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const measure = () => {
      const all = root.current!.getBoundingClientRect();
      const watts = low.current!.getBoundingClientRect();
      if (!all.height) return;
      const numbers = (watts.top - all.top) / all.height;
      const free = watts.right - all.left < all.width * (0.5 - RIDER);
      screen.room = { numbers, between: free ? Math.max(numbers, ROOM.between) : numbers };
    };
    const ro = new ResizeObserver(measure);
    ro.observe(root.current!);
    measure();
    return () => {
      ro.disconnect();
      screen.room = ROOM;
    };
  }, [root, low]);
}
