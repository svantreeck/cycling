import { Disc } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import type { Profile } from '../../store/persistence';
import { howToGet, whenYours, type tried } from './lookParts';

/** so many are named */
const MANY = 4;

/** What's on only to see it, and what it takes to have it. */
export function TryingOn({ tried: on, profile, letter, onTakeOff }: { tried: ReturnType<typeof tried>; profile: Profile; /** does the Click work it now? */ letter: boolean; onTakeOff(): void }) {
  const [one, ...more] = on;
  return (
    <div className="trying white">
      <div role="status">
        <p>Trying on</p>
        {more.length ? (
          <ul>
            {on.slice(0, on.length > MANY ? MANY - 1 : MANY).map((t) => (
              <li key={t.slot}>
                <Fit as="b">{t.name}</Fit>
                <span>{whenYours(t.option)}</span>
              </li>
            ))}
            {on.length > MANY && <li>{`and ${on.length - MANY + 1} more`}</li>}
          </ul>
        ) : (
          <>
            <Fit as="h2">{one.name}</Fit>
            <p>{howToGet(one.option, profile)}</p>
          </>
        )}
      </div>
      <button onClick={onTakeOff}>
        <Disc action={letter ? 'easier' : undefined} mark="close" />
        {more.length ? 'Take them off' : 'Take it off'}
      </button>
    </div>
  );
}
