import type { Look } from '../../game/look';
import { Fit } from '../../look/Fit';
import { Icon } from '../../look/Icon';
import { PartPicture } from '../PartPicture';
import { whenYours, type Card } from './lookParts';
import './partCard.css';

/** A part to pick, pictured on the rider's own bike or kit. */
export function PartCard({ card: { slot, option, locked, on }, name = option.name, look, onPick }: { card: Card; name?: string; look: Look; onPick(): void }) {
  return (
    <button className="pick" aria-pressed={on} data-locked={locked || undefined} aria-label={locked ? `${name}, ${option.earn ? `for "${whenYours(option)}"` : `yours at level ${option.level}`}` : undefined} onClick={onPick}>
      <PartPicture look={{ ...look, [slot]: option.id } as Look} slot={slot} swatch={option.swatch} />
      {locked && <span className="pick-lock black">{option.earn ? <Icon name="star" /> : whenYours(option)}</span>}
      <Fit>{name}</Fit>
    </button>
  );
}
