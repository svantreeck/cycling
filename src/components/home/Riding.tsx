import { routeOf, aroundHere } from '../../game/world/trip';
import { Fit } from '../../look/Fit';
import { useGame } from '../../store/gameStore';
import { riddenM } from '../../store/rideSession';
import { dist } from '../ride/words';
import { StartMap } from './StartMap';

/** In place of the start, which can't be another one now: where the ride that's on has got to. */
export function Riding() {
  const start = useGame((s) => s.ride!.trip?.start ?? s.tripStart);
  const at = useGame((s) => aroundHere(routeOf(s.ride!), s.ride!.routeD).name);
  const far = useGame((s) => dist(riddenM(s.ride!), s.profile.settings.speedUnit));
  return (
    <section className="starts black" aria-label="Your ride">
      <StartMap start={start} />
      <div className="starts-name">
        <Fit as="h2">{at}</Fit>
        <Fit as="p">{`You've ridden ${far} so far`}</Fit>
      </div>
    </section>
  );
}
