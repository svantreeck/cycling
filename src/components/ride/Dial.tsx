import { isTest } from '../../game/challenges';
import { GEAR_COUNT } from '../../game/gears';
import { Column } from '../../look/Column';
import { Disc, useClickSides, useLetter } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import { ERG_STEP_W, type Popup } from '../../store/controlSlice';
import { useGame } from '../../store/gameStore';
import { useHint } from './useHint';

/**
 * The column down the right side: the one thing you're in charge of now. That's your gear, or where the trainer holds the
 * watts, those; with a workout's steps opened up, which of them you'd go to; and in a test, only when it ends. What a press
 * has done shows big beside it for a moment, and when one would help, that slides out of the button.
 */
export function Dial() {
  const picking = useGame((s) => !!s.picker);
  const testing = useGame((s) => !!s.run && isTest(s.run.challenge));
  return <div className="dial">{picking ? <StepDial /> : testing ? <TestDial /> : <RideDial />}</div>;
}

/** Which step would it be? */
function StepDial() {
  const step = useGame((s) => s.picker?.step ?? 0);
  const count = useGame((s) => s.run?.steps.length ?? 0);
  const last = useGame((s) => s.run?.lastPick ?? 0);
  const act = useGame((s) => s.controllerAction);
  const end = step === count;
  return (
    <Column
      label="Step"
      value={end ? 'End' : step + 1}
      unit={end ? 'of it all' : `of ${count}`}
      up={{ say: 'next', label: 'The next step', mark: 'next', onPress: () => act('shiftUp'), off: step >= last }}
      down={{ say: 'back', label: 'The step before', mark: 'back', onPress: () => act('shiftDown'), off: step <= 0 }}
    />
  );
}

/** A test's watts are fixed. All there is to say is that you're done. */
function TestDial() {
  const watts = useGame((s) => s.runSnap?.targetWatts ?? 0);
  const kind = useGame((s) => s.runSnap?.step.kind);
  const end = useGame((s) => s.abortChallenge);
  const letter = useLetter('select');
  const popup = useGame((s) => (s.popup?.seen ? null : s.popup));
  return (
    <>
      <div className="column black" role="group" aria-label="The test">
        <div className="column-value">
          <b className={watts > 999 ? 'long' : undefined}>{watts}</b>
          <small>watts</small>
        </div>
        {kind !== 'warmup' && (
          <button className="test-end yellow" onClick={end}>
            <Disc action="select" />
            <b>{kind === 'cooldown' ? 'Finish' : "I'm done"}</b>
            {letter && <small>hold A</small>}
          </button>
        )}
      </div>
      {popup && <Pop key={popup.id} {...popup} />}
    </>
  );
}

function RideDial() {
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
    <>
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
    </>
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
