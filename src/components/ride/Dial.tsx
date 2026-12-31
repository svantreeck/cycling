import { GEAR_COUNT } from '../../game/gears';
import { Column } from '../../look/Column';
import { useClickSides } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import { ERG_STEP_W, type Popup } from '../../store/controlSlice';
import { useGame } from '../../store/gameStore';
import { useHint } from './useHint';

/**
 * The column down the right side: the one thing you're in charge of now. That's your gear, or where the trainer holds the
 * watts, those. What a press has done shows big beside it for a moment, and when one would help, that slides out of the button.
 */
export function Dial() {
  const act = useGame((s) => s.controllerAction);
  const watts = useGame((s) => (s.run ? (s.run.ergActive ? s.runSnap?.targetWatts : null) : s.freeErg.on ? s.freeErg.watts : null) ?? null);
  const gear = useGame((s) => s.gear);
  const every = useGame((s) => (s.run ? ' on every step' : ''));
  const popup = useGame((s) => (s.popup?.seen ? null : s.popup));
  const { left, right } = useClickSides();
  const hint = useHint(left || right);
  const [up, down] = [() => act('shiftUp'), () => act('shiftDown')];
  const wants = { up: hint?.press === 'up', down: hint?.press === 'down' };
  return (
    <div className="dial">
      {watts != null ? (
        <Column
          label="Watts"
          value={watts}
          unit="watts"
          up={{ say: `+${ERG_STEP_W} W`, label: `${ERG_STEP_W} W more${every}`, mark: '+', onPress: up, want: wants.up }}
          down={{ say: `−${ERG_STEP_W} W`, label: `${ERG_STEP_W} W less${every}`, mark: '−', onPress: down, want: wants.down }}
        />
      ) : (
        <Column
          label="Gear"
          value={gear}
          unit="gear"
          up={{ say: 'up', label: 'Shift up', mark: 'up', onPress: up, want: wants.up, off: gear === GEAR_COUNT }}
          down={{ say: 'down', label: 'Shift down', mark: 'down', onPress: down, want: wants.down, off: gear === 1 }}
        />
      )}
      {popup ? (
        <Pop key={popup.id} {...popup} />
      ) : (
        hint && (
          <button className={`hint yellow ${hint.press}`} onClick={hint.press === 'up' ? up : down}>
            <Fit as="b">{hint.say}</Fit>
            <Fit>{hint.why}</Fit>
          </button>
        )
      )}
    </div>
  );
}

/** a gear, watts, the name of a step, or a whole sentence */
const sizeOf = (text: string) => (text.length <= 3 ? 'huge' : text.length <= 6 ? 'big' : text.length <= 11 ? 'name' : 'words');

function Pop({ big, small }: Popup) {
  const size = sizeOf(big);
  return (
    <div className={`pop yellow ${size}`} role="status">
      {size === 'words' ? <b>{big}</b> : <Fit as="b">{big}</Fit>}
      {small && <Fit>{small}</Fit>}
    </div>
  );
}
