import { useEffect, useRef, useState } from 'react';
import type { ControllerAction } from '../../ble/controller';
import { Choices } from '../../look/Choices';
import { Disc, useLetter, type Mark } from '../../look/Disc';
import { ERG_STEP_W } from '../../store/controlSlice';
import { useGame } from '../../store/gameStore';
import { turnNow } from '../../store/rideSlice';
import { useNow } from './useNow';

type Way = 'shift' | 'erg' | 'pacer';

/** Upper right in a free ride: how to ride it. The trainer follows the hills and you shift, or it holds some watts, or there's a pacer to follow. */
export function Modes() {
  const way = useGame((s): Way => (s.pace.on ? 'pacer' : s.freeErg.on ? 'erg' : 'shift'));
  const canErg = useGame((s) => !!s.trainer?.capabilities.erg);
  const setFreeErg = useGame((s) => s.setFreeErg);
  const setPace = useGame((s) => s.setPace);
  const letter = useLetter('select');
  const turning = useNow((s, now) => !!turnNow(s, now));
  // held, A does something else once you've stopped, and at a junction (whose block needs the room, too)
  const holds = useGame((s) => !s.ride?.paused) && !turning;
  const pick = (to: Way) => {
    if (to === 'pacer') return setPace({ on: true });
    setPace({ on: false });
    setFreeErg({ on: to === 'erg' });
  };
  return (
    <>
      <div className="modes" data-way={way} data-turn={turning || undefined}>
        {letter && holds && <span className="modes-hold">Hold {letter} to switch</span>}
        <Choices
          label="How to ride"
          value={way}
          onPick={pick}
          options={[
            { value: 'shift', label: 'Shift', name: 'Shift: you change gears, and feel the hills' },
            ...(canErg ? [{ value: 'erg' as const, label: 'ERG', name: 'ERG: the trainer holds the watts' }] : []),
            { value: 'pacer', label: 'Pacer', name: 'Pacer: someone to follow, at the watts you pick' },
          ]}
        />
      </div>
      {way === 'pacer' && <PacerWatts />}
    </>
  );
}

/** The pacer's own watts, with Z and Y to change them. */
function PacerWatts() {
  const watts = useGame((s) => s.pace.watts);
  return (
    <div className="pacer-watts black" role="group" aria-label="The pacer's watts">
      <Change by={-1} action="easier" mark="−" />
      <span>
        <b>{watts}</b>
        pacer watts
      </span>
      <Change by={1} action="harder" mark="+" />
    </div>
  );
}

/** the button stays lit for this long after a press (ms) */
const LIT_MS = 900;

function Change({ by, action, mark }: { by: 1 | -1; action: ControllerAction; mark: Mark }) {
  const act = useGame((s) => s.controllerAction);
  const nth = useGame((s) => (s.pressed?.action === action ? s.pressed.nth : 0));
  const [lit, setLit] = useState(false);
  const first = useRef(nth);
  useEffect(() => {
    if (nth === first.current) return;
    setLit(true);
    const t = setTimeout(() => setLit(false), LIT_MS);
    return () => clearTimeout(t);
  }, [nth]);
  return (
    <button className={lit ? 'yellow' : 'black'} onClick={() => act(action)} aria-label={`${ERG_STEP_W} W ${by > 0 ? 'more' : 'less'} for the pacer`}>
      <Disc action={action} mark={mark} />
      <span>
        {by > 0 ? '+' : '−'}
        {ERG_STEP_W} W
      </span>
    </button>
  );
}
