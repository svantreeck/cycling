import type { ControllerAction } from '../../ble/controller';
import { isTest } from '../../game/challenges';
import { ERG_STEP_W } from '../../store/controlSlice';
import { useGame } from '../../store/gameStore';
import { IDLE_PAUSE_MS } from '../../store/rideSession';
import { ClickHint, useClickSides } from '../ClickHint';
import { CAMERA_NAMES, nextCamera } from './camera';
import { Icon, type IconName } from './parts';
import { useRunPosition } from './useRunPosition';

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

/** The buttons down the side: gears or watts, skip and pause, the camera, and finishing. */
export function Rail() {
  const iv = useRunPosition();
  const freeErg = useGame((s) => s.freeErg);
  const setFreeErg = useGame((s) => s.setFreeErg);
  const trainer = useGame((s) => s.trainer);
  const gear = useGame((s) => s.gear);
  const abortChallenge = useGame((s) => s.abortChallenge);
  const camera = useGame((s) => s.profile.settings.camera);
  const ergOk = !!trainer?.capabilities.erg;
  // "I'm done" only once the ramp itself has begun: stopping in the warm-up can't set an FTP
  const ramp = iv && isTest(iv.run.challenge) && iv.snap.step.kind === 'work';
  const cooldown = iv?.snap.status === 'cooldown';
  const notPedalling = useGame((s) => !!s.ride && s.ride.idleMs >= IDLE_PAUSE_MS);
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
          {/* ERG steps: harder / easier move every target; free steps (sprints): shift gears */}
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
      {!iv && notPedalling && (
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
