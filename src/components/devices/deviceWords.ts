/** What's said of each device: how it is, and what it does for you or how to get it going. */
import type { PodInfo } from '../../ble/zwiftClick';
import { clickSides, leftLocked } from '../../ble/clickButtons';
import type { GameState } from '../../store/gameStore';
import { IS, type Device } from '../shell/useDevices';

export interface Told {
  name: string;
  is: Device['is'];
  /** how it is, at the right of its name */
  side: string;
  say: string;
}

const SIDE: Record<Device['is'], string> = { on: 'Connected', busy: 'Connecting…', lost: 'Connection lost', off: '' };
/** the browser's own window has a list to pick from, unless it has let us have this one before */
const PICK = 'If your browser asks which one, pick it there.';

type Slots = Pick<GameState, 'remembered' | 'autoStatus'>;

export function tellTrainer({ trainer, conn, remembered, autoStatus }: Slots & Pick<GameState, 'trainer' | 'conn'>, riding: boolean): Told {
  const is = IS[conn];
  const known = trainer?.name ?? remembered.trainer?.name;
  return { name: known ?? 'Trainer', is, side: SIDE[is], say: say() };
  function say() {
    if (is === 'busy') return PICK;
    if (is === 'lost') return riding ? 'Your ride is waiting for it.' : 'Switch it on or start pedaling, then connect it again.';
    if (is === 'off') return autoStatus.trainer ?? (known ? 'Not connected. Switch it on and tap Connect.' : 'Every ride needs one. First close Zwift, the Wahoo app or anything else that uses it.');
    if (trainer?.kind === 'mock') return 'It pushes as hard as you say here, and in a workout it holds the target.';
    if (trainer?.capabilities.erg) return 'It holds your watts in workouts, and gives you the hills when you shift.';
    if (trainer?.kind === 'cps') return 'It only tells your power. That will do for free rides, but a workout needs a trainer that holds your watts.';
    return "It isn't letting the app set how hard it is, and workouts need that. Close any other app that uses it, then connect it again.";
  }
}

export function tellHeart({ hrm, hrmConn, heartRate, remembered, autoStatus }: Slots & Pick<GameState, 'hrm' | 'hrmConn' | 'heartRate'>): Told {
  const is = IS[hrmConn];
  const known = hrm?.name ?? remembered.heartRate?.name;
  const say = {
    on: heartRate ? `${heartRate} bpm right now.` : 'Waiting for a reading…',
    busy: hrmConn === 'reconnecting' ? 'It was out of reach for a moment.' : PICK,
    lost: 'Put it on to wake it, then connect it again.',
    off: autoStatus.heartRate ?? (known ? 'Not connected. Put it on and tap Connect.' : 'A chest strap, an arm band or a watch that sends out your heart rate. You can ride without one.'),
  }[is];
  return { name: known ?? 'Heart rate', is, side: SIDE[is], say };
}

/** `pods`: the sides of a real Click that's connected. The simulated one has none. */
export function tellClick({ controller, controllerConn, remembered, autoStatus }: Slots & Pick<GameState, 'controller' | 'controllerConn'>, pods: readonly PodInfo[] | null): Told {
  const is = IS[controllerConn];
  const known = remembered.shifters.length > 0;
  const say = {
    on: pods ? sidesSay(pods) : 'Its buttons are here, or use the − and + keys.',
    busy: PICK,
    lost: 'Press a button on it to wake it, then connect it again.',
    off: autoStatus.shifters ?? (known ? 'Not connected. Press a button on it to wake it, then tap Connect.' : 'Shifts, takes turns and steers your workout from the handlebars. You can ride without one.'),
  }[is];
  return { name: controller && !pods ? controller.name : 'Zwift Click', is, side: SIDE[is], say };
}

function sidesSay(pods: readonly PodInfo[]): string {
  const { left, right } = clickSides(pods);
  const locked = pods.some((p) => p.state !== 'lost' && leftLocked(p));
  if (left && !right) return locked ? 'Zwift has locked the left side, which stops after about a minute. Add the right one: it always works.' : 'The left side only shifts down. Add the right one: it does everything.';
  const all = 'The right side does everything: + and B shift, Y and Z make it harder or easier, and A does whatever has an A on the screen.';
  return locked ? `${all} Zwift has locked the left side, which stops after about a minute. Connecting it in the Zwift app unlocks it for about a day.` : all;
}

const SIDES: Record<PodInfo['side'], string | null> = { right: 'Right side', left: 'Left side', unknown: null };
/** One side of a Click: what it's called, and how it is. */
export function tellPod(p: PodInfo): { name: string; is: Device['is']; say: string } {
  const is = p.state === 'connected' ? 'on' : p.state === 'lost' ? 'lost' : 'busy';
  const say = [{ on: 'connected', busy: 'connecting', lost: 'connection lost', off: '' }[is], leftLocked(p) && 'locked by Zwift', p.battery != null && `battery ${p.battery}%`, !SIDES[p.side] && 'press a button on it to see which side it is'];
  return { name: SIDES[p.side] ?? p.name, is, say: say.filter(Boolean).join(', ') };
}

/** How to get a Click going for the first time. */
export const CLICK_SETUP = [
  'Close Zwift, BikeControl and anything else that uses the Click. It only talks to one of them at a time.',
  "If it's paired to your trainer, as for virtual shifting on a KICKR, unpair it there first, or your browser won't see it.",
  'Press a button on the right side, the one with +, to wake it. Then tap Connect and pick it.',
  'That side does everything. You can add the left one too, but Zwift locks it: it stops after about a minute, unless you connect it in the Zwift app about once a day.',
];
