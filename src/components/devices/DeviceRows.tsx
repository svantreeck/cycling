/** Your devices, one under the other, each with how it is and what to press: in the Devices window, in Settings, and for a new rider. */
import { useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { MockController, type ControllerAction } from '../../ble/controller';
import { isWebBluetoothAvailable } from '../../ble/ftms';
import { AUTO_RECONNECT_FLAG, isChromeWithFlagOption } from '../../ble/remembered';
import { ZwiftClickController } from '../../ble/zwiftClick';
import { isIOS } from '../../device';
import { SIM_MAX_W } from '../../settings';
import { useGame, type GameState } from '../../store/gameStore';
import { Row } from '../settings/rows';
import './devices.css';
import { CLICK_SETUP, tellClick, tellHeart, tellPod, tellTrainer, type Told } from './deviceWords';
import { simulatorAllowed } from './simulator';

/** everything about devices that may change what's said of them */
const seen = ({ trainer, conn, controller, controllerConn, controllerRev, hrm, hrmConn, heartRate, remembered, autoStatus }: GameState) =>
  ({ trainer, conn, controller, controllerConn, controllerRev, hrm, hrmConn, heartRate, remembered, autoStatus });

export function DeviceRows() {
  const s = useGame(useShallow(seen));
  return (
    <>
      {!isWebBluetoothAvailable() && <NoBluetooth />}
      <Trainer s={s} />
      <Click s={s} />
      <Heart s={s} />
      <ByItself s={s} />
    </>
  );
}
type Seen = ReturnType<typeof seen>;

const NoBluetooth = () => (
  <p className="device-note white">
    {isIOS() ? (
      <>
        Safari can't use Bluetooth on an iPad or iPhone. To connect your trainer and Click, open this page in <b>Bluefy</b>, free on the App Store. Or try the simulator here.
      </>
    ) : (
      <>
        This browser can't use Bluetooth. <b>Chrome</b> and <b>Edge</b> can, on a computer and on Android. Or try the simulator here.
      </>
    )}
  </p>
);

/** What there is to press for one that isn't connected. `known`: there's one from last time. */
function Connect({ is, known, first, onConnect, onOther, onSimulate, onForget, children }: { is: Told['is']; known: boolean; /** the keyboard starts there */ first?: boolean; onConnect(): void; onOther(): void; onSimulate(): void; onForget(): void; children?: ReactNode }) {
  const busy = is === 'busy';
  const off = busy || !isWebBluetoothAvailable();
  return (
    <div className="set-buttons">
      <button className="press yellow" disabled={off} data-first={(first && !off) || undefined} onClick={onConnect}>
        {busy ? 'Connecting…' : 'Connect'}
      </button>
      {known && !busy && (
        <button className="press" disabled={off} onClick={onOther}>
          Another one
        </button>
      )}
      {simulatorAllowed() && !busy && (
        <button className="press" onClick={onSimulate}>
          Simulator
        </button>
      )}
      {known && !busy && (
        <button className="link" onClick={onForget}>
          Forget it
        </button>
      )}
      {children}
    </div>
  );
}

function Trainer({ s }: { s: Seen }) {
  const riding = useGame((g) => !!g.ride);
  const { connectBluetooth, connectMock, reconnect, disconnect, forgetDevices } = useGame.getState();
  const told = tellTrainer(s, riding);
  const last = s.remembered.trainer;
  // a ride doesn't go on without it
  const off = (say: string) => (
    <button className="press" onClick={() => void disconnect()}>
      {riding ? say : 'Disconnect'}
    </button>
  );
  return (
    <Row name={told.name} side={told.side} say={told.say}>
      {told.is === 'on' ? (
        <>
          {s.trainer?.kind === 'mock' && <SimWatts />}
          <div className="set-buttons">{off('End the ride and disconnect')}</div>
        </>
      ) : told.is === 'lost' ? (
        <div className="set-buttons">
          <button className="press yellow" data-first onClick={() => void reconnect()}>
            Reconnect
          </button>
          {off('End the ride')}
        </div>
      ) : (
        <Connect
          is={told.is}
          known={!!last}
          first
          onConnect={() => void connectBluetooth(last?.name)}
          onOther={() => void connectBluetooth()}
          onSimulate={() => void connectMock()}
          onForget={() => forgetDevices('trainer')}
        />
      )}
    </Row>
  );
}

/** The simulator's one control: how hard its rider pushes. In ERG and in a workout's steps, the target counts instead. */
function SimWatts() {
  const settings = useGame((s) => s.profile.settings);
  const updateProfile = useGame((s) => s.updateProfile);
  return (
    <label className="device-push">
      <b>{settings.simWatts} W</b>
      <input type="range" aria-label="How hard the simulator pushes, in watts" min={0} max={SIM_MAX_W} step={10} value={settings.simWatts} onChange={(e) => updateProfile({ settings: { ...settings, simWatts: +e.target.value } })} />
    </label>
  );
}

function Click({ s }: { s: Seen }) {
  const { connectZwiftClick, connectMockController, disconnectController, forgetDevices } = useGame.getState();
  const [asked, setAsked] = useState(false);
  const pods = s.controller instanceof ZwiftClickController ? s.controller.podInfo : null;
  const told = tellClick(s, pods);
  const last = s.remembered.shifters.at(-1)?.name;
  // they've been through that once they have one
  const help = asked && !last;
  if (told.is === 'on') {
    return (
      <Row name={told.name} side={told.side} say={told.say}>
        {pods && (
          <ul className="click-sides">
            {pods.map((p) => {
              const { name, is, say } = tellPod(p);
              return (
                <li key={p.id}>
                  <i className="dot" data-is={is} />
                  <b>{name}</b> {say}
                </li>
              );
            })}
          </ul>
        )}
        {s.controller instanceof MockController && <Pad controller={s.controller} />}
        <div className="set-buttons">
          {pods && (
            <button className="press" onClick={() => void connectZwiftClick()}>
              {pods.length < 2 ? 'Add the other side' : 'Add another'}
            </button>
          )}
          <button className="press" onClick={() => void disconnectController()}>
            Disconnect
          </button>
        </div>
      </Row>
    );
  }
  return (
    <Row name={told.name} side={told.side} say={!help && told.say}>
      <Connect
        is={told.is}
        known={!!last}
        onConnect={() => void connectZwiftClick(last)}
        onOther={() => void connectZwiftClick()}
        onSimulate={() => void connectMockController()}
        onForget={() => forgetDevices('shifters')}
      >
        {!last && (
          <button className="link" aria-expanded={help} onClick={() => setAsked(!asked)}>
            {help ? 'Hide the steps' : 'How to set it up'}
          </button>
        )}
      </Connect>
      {help && (
        <ol className="click-steps">
          {CLICK_SETUP.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
    </Row>
  );
}

const PAD: [ControllerAction, string][] = [
  ['shiftDown', '−'],
  ['shiftUp', '+'],
  ['select', 'A'],
  ['hold', 'Hold A'],
  ['harder', 'Y'],
  ['easier', 'Z'],
  ['skip', 'Skip'],
  ['pause', 'Pause'],
  ['resume', 'Resume'],
  ['undo', 'Undo'],
];
/** The simulated controller's buttons. */
const Pad = ({ controller }: { controller: MockController }) => (
  <div className="set-buttons click-pad" role="group" aria-label="Simulated controller">
    {PAD.map(([action, name]) => (
      <button key={action} className="press" onClick={() => controller.press(action)}>
        {name}
      </button>
    ))}
  </div>
);

/** Any strap, arm band or watch that sends out the standard Bluetooth heart rate. */
function Heart({ s }: { s: Seen }) {
  const { connectHeartRate, connectMockHeartRate, disconnectHeartRate, forgetDevices } = useGame.getState();
  const told = tellHeart(s);
  const last = s.remembered.heartRate?.name;
  return (
    <Row name={told.name} side={told.side} say={told.say}>
      {/* one that's out of reach for a moment comes back by itself */}
      {s.hrm && s.hrmConn !== 'connecting' ? (
        <div className="set-buttons">
          {told.is === 'lost' && last && (
            <button className="press yellow" onClick={() => void connectHeartRate(last)}>
              Reconnect
            </button>
          )}
          <button className="press" onClick={() => void disconnectHeartRate()}>
            Disconnect
          </button>
        </div>
      ) : (
        <Connect
          is={told.is}
          known={!!last}
          onConnect={() => void connectHeartRate(last)}
          onOther={() => void connectHeartRate()}
          onSimulate={() => void connectMockHeartRate()}
          onForget={() => forgetDevices('heartRate')}
        />
      )}
    </Row>
  );
}

const HIDE_KEY = 'cyclingquest.hideFlagTip';

/** Chrome can reconnect without a tap, but only with a flag on. That's worth a word once there's something to reconnect. */
function ByItself({ s: { remembered, conn, controllerConn } }: { s: Seen }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_KEY) === '1');
  const known = !!remembered.trainer || remembered.shifters.length > 0 || !!remembered.heartRate;
  if (hidden || !known || !isChromeWithFlagOption() || (conn === 'connected' && controllerConn === 'connected')) return null;
  return (
    <Row
      name="Connect by itself"
      say={
        <>
          Chrome can do that, once you've gone to <code>{AUTO_RECONNECT_FLAG}</code>, enabled it and started Chrome again.
        </>
      }
    >
      <div className="set-buttons">
        <button
          className="press"
          onClick={() => {
            localStorage.setItem(HIDE_KEY, '1');
            setHidden(true);
          }}
        >
          Hide this
        </button>
      </div>
    </Row>
  );
}
