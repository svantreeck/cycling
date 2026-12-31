import { shortDate } from '../../dates';
import { ACHIEVEMENTS, type Achievement } from '../../game/achievements';
import { lookOf, partName, prizeOf, type Look } from '../../game/look';
import { Fit } from '../../look/Fit';
import { useGame } from '../../store/gameStore';
import { PartPicture } from '../PartPicture';
import { howFar } from './featWords';

/** What there is to achieve, how far along each is, and what it brings to wear. */
export function Achievements() {
  return (
    <>
      <p className="earn-about">Each one brings a new part. Rides on the simulator don't count.</p>
      <ul className="earns">
        {ACHIEVEMENTS.map((a) => (
          <Earn key={a.id} a={a} />
        ))}
      </ul>
    </>
  );
}

function Earn({ a }: { a: Achievement }) {
  const profile = useGame((s) => s.profile);
  const at = profile.achievements[a.id];
  const done = at !== undefined;
  const have = a.have(profile, Date.now());
  const [far, of] = howFar(a, have, profile.settings.speedUnit);
  const [{ slot, option }] = prizeOf(a.id);
  return (
    <li className={done ? 'white' : 'black'}>
      <Fit as="h2">{a.name}</Fit>
      <p className="earn-how">{a.how}</p>
      <PartPicture look={{ ...lookOf(profile.cosmetics, profile.levels.level), [slot]: option.id } as Look} slot={slot} swatch={option.swatch} />
      <p className="earn-far">
        <b>{done ? 'Done' : far}</b>
        <span>{done ? shortDate(at) : of}</span>
      </p>
      <span className="gauge">
        <i style={{ transform: `scaleX(${done ? 1 : Math.min(1, have / a.need)})` }} />
      </span>
      <p className="earn-prize">{partName(slot, option)}</p>
    </li>
  );
}
