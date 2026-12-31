/** What new levels and achievements bring to wear: on to begin with, to see how it looks, and any of it off again before it's put on for good. */
import { gearOf, gearReached, partName, prizeOf, putOn, withNewGear, type Cosmetics, type Gear, type Option, type Slot } from '../../game/look';
import type { Celebration } from '../../store/rideSession';

export interface NewPart {
  slot: Slot;
  option: Option;
  name: string;
}

export const newParts = (news: Celebration[]): NewPart[] =>
  news
    .flatMap((n) => (n.kind === 'levelUp' ? gearReached(n.levels[0] - 1, n.levels.at(-1)!) : n.kind === 'earned' ? n.ids.flatMap(prizeOf) : []))
    .map(({ slot, option }) => ({ slot, option, name: partName(slot, option) }));

/** What the rider had on before, for what's taken off again. */
export function oldGear(c: Cosmetics, level: number, news: Celebration[]): Gear {
  const up = news.find((n) => n.kind === 'levelUp');
  return gearOf(c, up ? up.levels[0] - 1 : level);
}

/** And with what's new: what the level's own look has of it, and every prize. Of two things for the same place, the one that came later. */
export function newGear(c: Cosmetics, level: number, news: Celebration[]): Gear {
  let next = c;
  for (const n of news) {
    if (n.kind === 'levelUp') next = withNewGear(next, n.levels[0] - 1, level);
    if (n.kind === 'earned') next = putOn(next, level, n.ids.flatMap(prizeOf));
  }
  return gearOf(next, level);
}

/** One of them on, or off again. */
export const flip = (gear: Gear, old: Gear, { slot, option }: Pick<NewPart, 'slot' | 'option'>): Gear => ({ ...gear, [slot]: gear[slot] === option.id ? old[slot] : option.id });
