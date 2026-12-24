import { useRef } from 'react';
import { bikeSetupFor } from '../../game/equipment';
import { savedWatts, wheelGap } from '../../game/pacer';
import { ERG_STEP_W } from '../../store/controlSlice';
import { useGame } from '../../store/gameStore';
import { ClickHint, useClickSides } from '../ClickHint';
import { Icon } from './parts';
import { pacerWords } from './pacerWords';

/** your watts are averaged over about this long (ms) */
const LEGS_MS = 3000;

/** Riding with the pacer, under the power: their watts, with buttons for them, and what the draft is doing for you. */
export function PacerCue() {
  const watts = useGame((s) => s.pace.watts);
  const ride = useGame((s) => s.ride)!;
  const profile = useGame((s) => s.profile);
  const mps = useGame((s) => (s.virtualKph ?? 0) / 3.6);
  const act = useGame((s) => s.controllerAction);
  const sides = useClickSides();
  const sample = useGame((s) => s.sample);
  // your watts over a few seconds, as they jump about with every pedal stroke
  const legs = useRef({ t: 0, watts: 0 });
  if (sample && sample.t !== legs.current.t) {
    const { t, watts: was } = legs.current;
    legs.current = { t: sample.t, watts: t ? was + (sample.power - was) * (1 - Math.exp(-Math.max(0, sample.t - t) / LEGS_MS)) : sample.power };
  }
  const { pacer } = ride;
  let say = 'The pacer waits for you';
  if (pacer && !ride.paused) {
    const gap = wheelGap(pacer, ride.routeD);
    const saved = savedWatts(mps, gap, profile, bikeSetupFor(profile.levels.level));
    say = pacerWords({ gap, saved, short: watts - saved - legs.current.watts, slipping: pacer.mps > mps + 0.03, waiting: !!pacer.waiting }, profile.settings.speedUnit);
  }
  const button = (action: 'harder' | 'easier') => {
    const up = action === 'harder';
    return (
      <button className="rv-pacer-step" onClick={() => act(action)} aria-label={`Pacer ${up ? '+' : '−'}${ERG_STEP_W} W`} title={`Pacer ${up ? '+' : '−'}${ERG_STEP_W} W`}>
        <Icon name={up ? 'plus' : 'minus'} />
        <ClickHint action={action} sides={sides} />
      </button>
    );
  };
  return (
    <>
      <div className="rv-pacer" role="group" aria-label="Pacer">
        {button('easier')}
        <div className="rv-pacer-watts">
          pacer <strong>{watts} W</strong>
        </div>
        {button('harder')}
      </div>
      <div className="rv-pacer-say">{say}</div>
    </>
  );
}
