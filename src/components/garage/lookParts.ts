/** What there is to change about a look, part by part, and what it takes to have what isn't yours yet. */
import { achievement } from '../../game/achievements';
import { isLocked, lockedOption, partName, SLOTS, type Feats, type Look, type Option, type Slot } from '../../game/look';
import type { Profile } from '../../store/persistence';
import { howFar } from './featWords';

export type Group = 'bike' | 'kit' | 'you' | 'effects' | 'outfits';

/** What's chosen in one place: solid colors for one slot, and a card for each of the options of others. */
export interface Part {
  name: string;
  colors?: Slot;
  slots: Slot[];
}
const one = (slot: Slot, name = SLOTS[slot].name): Part => ({ name, slots: [slot], ...(SLOTS[slot].colors && { colors: slot }) });

export const PARTS: Partial<Record<Group, Part[]>> = {
  bike: [one('frame'), one('paint', 'Paint'), one('wheels'), { name: 'Tires and discs', slots: ['tanWalls', 'rearDisc', 'frontDisc'] }, one('tape', 'Tape'), one('chain')],
  kit: [{ name: 'Jersey', colors: 'kit', slots: ['design'] }, one('accent', 'Trim'), one('sleeves'), one('head'), one('glasses'), one('shoes'), one('socks')],
  effects: [one('glow'), one('wings'), one('sparkles'), one('trail')],
};

export interface Card {
  slot: Slot;
  option: Option;
  /** it's still to be earned */
  locked: boolean;
  /** the rider has it on, if only to see it */
  on: boolean;
}

/** The cards for a part: first what the rider has, then what's still to be earned, each in the order it comes in. */
export function cardsOf({ slots }: Part, look: Look, feats: Feats): { have: Card[]; toEarn: Card[] } {
  const all = slots.flatMap((slot) =>
    (SLOTS[slot].options as Option[])
      // where there are several, each is only on or off: it's taken off the way it was put on
      .filter((o) => slots.length === 1 || o.id !== 'off')
      .map((option) => ({ slot, option, locked: isLocked(option, feats), on: look[slot] === option.id })),
  );
  return { have: all.filter((c) => !c.locked), toEarn: all.filter((c) => c.locked) };
}

/** what's on only to see it, by slot */
export type Trying = Partial<Record<Slot, string>>;

/** What of that still has to be earned: it may have been, on a ride meanwhile. */
export const tried = (trying: Trying, feats: Feats) =>
  (Object.entries(trying) as [Slot, string][]).flatMap(([slot, id]) => {
    const option = lockedOption(slot, id, feats);
    return option ? [{ slot, option, name: partName(slot, option) }] : [];
  });

/** What it takes to have it: "Yours at level 20", or what to do for it, and how far along that is. */
export function howToGet({ earn, level }: Option, profile: Profile, now = Date.now()): string {
  if (!earn) return `Yours at level ${level}`;
  const a = achievement(earn);
  const [have, of] = howFar(a, a.have(profile, now), profile.settings.speedUnit);
  return `${a.how}${of ? `: ${have} ${of} so far` : ''}`;
}
/** The same in a word or two. */
export const whenYours = ({ earn, level }: Option) => (earn ? achievement(earn).name : `Level ${level}`);
