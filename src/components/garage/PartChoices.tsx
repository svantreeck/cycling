import { COLORS, type Look, type Slot } from '../../game/look';
import { Fit } from '../../look/Fit';
import { Icon } from '../../look/Icon';
import type { Profile } from '../../store/persistence';
import { PartPicture } from '../PartPicture';
import { Color, Colors } from './Colors';
import { cardsOf, whenYours, type Card, type Part } from './lookParts';

/** All there is for one part: solid colors, and a picture of each of the others on the rider's own bike or kit. */
export function PartChoices({ part, look, profile, onPick, onHide }: { part: Part; look: Look; profile: Profile; onPick(slot: Slot, id: string, locked: boolean): void; onHide(hide: boolean): void }) {
  const { colors } = part;
  const { hideLocked } = profile.settings;
  const { have, toEarn } = cardsOf(part, look, { level: profile.levels.level, achievements: profile.achievements });
  const next = toEarn.find((c) => c.option.level);
  // one of several that are only on or off comes off as it went on
  const pick = ({ slot, option, locked, on }: Card) => onPick(slot, on && !locked && part.slots.length > 1 ? 'off' : option.id, locked);
  const card = (c: Card) => <PartCard key={c.slot + c.option.id} card={c} look={look} onPick={() => pick(c)} />;
  return (
    <>
      {colors && (
        <Colors label={`${part.name} color`}>
          {COLORS.map((c) => (
            <Color key={c.id} color={c.id} name={c.name} on={look[colors] === c.id} onPick={() => onPick(colors, c.id, false)} />
          ))}
        </Colors>
      )}
      <div className="picks" role="group" aria-label={part.name}>
        {have.map(card)}
        {toEarn.length > 0 && (
          <button className="to-earn" onClick={() => onHide(!hideLocked)}>
            <span>
              {toEarn.length} still to earn
              {hideLocked && next && `, the next at level ${next.option.level}`}
            </span>
            <span className="link">{`${hideLocked ? 'Show' : 'Hide'} ${toEarn.length > 1 ? 'them' : 'it'}`}</span>
          </button>
        )}
        {!hideLocked && toEarn.map(card)}
      </div>
    </>
  );
}

function PartCard({ card: { slot, option, locked, on }, look, onPick }: { card: Card; look: Look; onPick(): void }) {
  return (
    <button className="pick" aria-pressed={on} data-locked={locked || undefined} aria-label={locked ? `${option.name}, ${option.earn ? `for "${whenYours(option)}"` : `yours at level ${option.level}`}` : undefined} onClick={onPick}>
      <PartPicture look={{ ...look, [slot]: option.id } as Look} slot={slot} swatch={option.swatch} />
      {locked && <span className="pick-lock black">{option.earn ? <Icon name="star" /> : whenYours(option)}</span>}
      <Fit>{option.name}</Fit>
    </button>
  );
}
