/**
 * How the rider and bike look: a choice for each part, earned by leveling up. It never changes speed, which comes from
 * the upgrades in equipment.ts.
 *
 * Until riders choose something themselves, their gear follows their level. From then on nothing changes on its own.
 * Their kit color, skin and hair are theirs from the start, and don't stop the gear from following.
 */

export interface Gear {
  frame: 'road' | 'tt';
  /** the frame's color or finish */
  paint: string;
  front: 'box' | 'deep' | 'deepGold' | 'blades' | 'bladesGold';
  rear: 'box' | 'deep' | 'deepGold' | 'blades' | 'bladesGold' | 'disc';
  tape: string;
  head: 'cap' | 'helmet' | 'aero' | 'aeroGold';
  glasses: 'none' | 'shades';
  design: 'plain' | 'band' | 'polka';
  kit: string;
  /** the kit's second color: stripes, cuffs, dots */
  accent: string;
  socks: string;
  shoes: string;
  glow: 'off' | 'gold' | 'ember';
  wings: 'off' | 'on';
  sparkles: 'off' | 'on';
}
export type Slot = keyof Gear;

/** The rider themselves. Not part of an outfit. */
export interface Self {
  skin: string;
  hair: string;
  hairStyle: 'short' | 'shaved' | 'curly' | 'long' | 'ponytail';
}

export type Look = Gear & Self;

export interface Outfit {
  name: string;
  gear: Gear;
}
export const OUTFIT_SLOTS = 3;

export interface Cosmetics {
  kitColor: string;
  self: Self;
  /** what the rider chose; without it, their gear follows their level */
  gear?: Gear;
  outfits: (Outfit | null)[];
}

export interface Option<T extends string = string> {
  id: T;
  name: string;
  /** the level that brings it */
  level: number;
}

interface SlotInfo<T extends string> {
  name: string;
  options: Option<T>[];
  /** any of COLORS will do too */
  colors?: true;
}

/** Solid colors, free for everyone */
export const COLORS: { id: string; name: string }[] = [
  { id: '#ffffff', name: 'White' },
  { id: '#95a5a6', name: 'Grey' },
  { id: '#111111', name: 'Black' },
  { id: '#c0392b', name: 'Crimson' },
  { id: '#e74c3c', name: 'Red' },
  { id: '#ff8a3d', name: 'Orange' },
  { id: '#f1c40f', name: 'Yellow' },
  { id: '#2ecc71', name: 'Lime' },
  { id: '#27ae60', name: 'Green' },
  { id: '#16a085', name: 'Teal' },
  { id: '#2980b9', name: 'Blue' },
  { id: '#23408e', name: 'Navy' },
  { id: '#8e44ad', name: 'Purple' },
  { id: '#ff6fae', name: 'Pink' },
];

/** Finishes, as a flat color for a swatch or a drawing */
const FINISH: Record<string, string> = { carbon: '#24262d', gold: '#d9b44a' };
export const flatColor = (c: string) => FINISH[c] ?? c;

const WHEELS: Option<'box' | 'deep' | 'deepGold' | 'blades' | 'bladesGold'>[] = [
  { id: 'box', name: 'Classic spokes', level: 1 },
  { id: 'deep', name: 'Deep rims', level: 10 },
  { id: 'blades', name: 'Three-spoke', level: 20 },
  { id: 'deepGold', name: 'Golden deep rims', level: 30 },
  { id: 'bladesGold', name: 'Golden three-spoke', level: 30 },
];

export const SLOTS: { [S in Slot]: SlotInfo<Gear[S]> } = {
  frame: { name: 'Frame', options: [{ id: 'road', name: 'Road bike', level: 1 }, { id: 'tt', name: 'TT bike', level: 20 }] },
  paint: { name: 'Frame paint', colors: true, options: [{ id: 'carbon', name: 'Bare carbon', level: 20 }, { id: 'gold', name: 'Gold', level: 30 }] },
  front: { name: 'Front wheel', options: WHEELS },
  rear: { name: 'Rear wheel', options: [...WHEELS.slice(0, 3), { id: 'disc', name: 'Disc', level: 20 }, ...WHEELS.slice(3)] },
  tape: { name: 'Bar tape', colors: true, options: [] },
  head: {
    name: 'Headwear',
    options: [
      { id: 'cap', name: 'Cotton cap', level: 1 },
      { id: 'helmet', name: 'Vented helmet', level: 5 },
      { id: 'aero', name: 'Aero helmet', level: 10 },
      { id: 'aeroGold', name: 'Golden aero helmet', level: 30 },
    ],
  },
  glasses: { name: 'Glasses', options: [{ id: 'none', name: 'None', level: 1 }, { id: 'shades', name: 'Shades', level: 15 }] },
  design: { name: 'Kit design', options: [{ id: 'plain', name: 'Plain', level: 1 }, { id: 'band', name: 'Chest band', level: 1 }, { id: 'polka', name: 'Polka dots', level: 15 }] },
  kit: { name: 'Kit color', colors: true, options: [] },
  accent: { name: 'Second color', colors: true, options: [{ id: 'gold', name: 'Gold trim', level: 30 }] },
  socks: { name: 'Socks', colors: true, options: [] },
  shoes: { name: 'Shoes', colors: true, options: [] },
  glow: { name: 'Glow', options: [{ id: 'off', name: 'Off', level: 1 }, { id: 'gold', name: 'Golden', level: 30 }, { id: 'ember', name: 'Ember', level: 40 }] },
  wings: { name: 'Wings', options: [{ id: 'off', name: 'Off', level: 1 }, { id: 'on', name: 'On', level: 40 }] },
  sparkles: { name: 'Sparkles', options: [{ id: 'off', name: 'Off', level: 1 }, { id: 'on', name: 'On', level: 40 }] },
};
const SLOT_IDS = Object.keys(SLOTS) as Slot[];

export const SKINS = ['#f6d3b3', '#e0ad84', '#c98d5f', '#a86d42', '#7c4b2c', '#4f2f1d'];
export const HAIR_COLORS: { id: string; name: string }[] = [
  { id: '#1c1613', name: 'Black' },
  { id: '#4a3226', name: 'Brown' },
  { id: '#8a5a33', name: 'Chestnut' },
  { id: '#d9b36c', name: 'Blond' },
  { id: '#b4502a', name: 'Red' },
  { id: '#b9bcc2', name: 'Silver' },
  { id: '#3f7fd1', name: 'Blue' },
  { id: '#e0559a', name: 'Pink' },
];
export const HAIR_STYLES: { id: Self['hairStyle']; name: string }[] = [
  { id: 'short', name: 'Short' },
  { id: 'shaved', name: 'Shaved' },
  { id: 'curly', name: 'Curly' },
  { id: 'long', name: 'Long' },
  { id: 'ponytail', name: 'Ponytail' },
];

const WHITE = '#ffffff';
const GREY = '#95a5a6';
const DEFAULT_SELF: Self = { skin: '#e0ad84', hair: '#4a3226', hairStyle: 'short' };

export const defaultCosmetics = (): Cosmetics => ({ kitColor: GREY, self: { ...DEFAULT_SELF }, outfits: Array(OUTFIT_SLOTS).fill(null) });

/** The gear that comes with a level, in the rider's kit color. */
export function levelGear(level: number, kit: string): Gear {
  const by = <T>(first: T, ...later: [number, T][]) => later.reduce((got, [at, x]) => (level >= at ? x : got), first);
  const polka = level >= 15 && kit.toLowerCase() === WHITE;
  return {
    frame: by('road', [20, 'tt']),
    paint: by(GREY, [5, WHITE], [20, 'carbon'], [30, 'gold']),
    front: by('box', [10, 'deep'], [20, 'blades'], [30, 'bladesGold']),
    rear: by('box', [10, 'deep'], [20, 'disc']),
    tape: '#111111',
    head: by('cap', [5, 'helmet'], [10, 'aero'], [30, 'aeroGold']),
    glasses: by('none', [15, 'shades']),
    // a white kit becomes the climber's jersey
    design: polka ? 'polka' : 'band',
    kit,
    accent: polka ? '#e74c3c' : level >= 30 && kit.toLowerCase() !== '#f1c40f' ? 'gold' : WHITE,
    socks: WHITE,
    shoes: WHITE,
    glow: by('off', [30, 'gold'], [40, 'ember']),
    wings: by('off', [40, 'on']),
    sparkles: by('off', [40, 'on']),
  };
}

/** What the rider has on. */
export function gearOf(c: Cosmetics, level: number): Gear {
  return c.gear ?? levelGear(level, c.kitColor);
}
export const lookOf = (c: Cosmetics, level: number): Look => ({ ...gearOf(c, level), ...c.self });

/** Whether a choice is the rider's to wear. Solid colors always are. */
export function lockedUntil(slot: Slot, id: string, level: number): number | null {
  const o = (SLOTS[slot].options as Option[]).find((x) => x.id === id);
  return o && o.level > level ? o.level : null;
}

/** Put one thing on. A kit color leaves the gear following the rider's level; anything else is their own look now. */
export function pick(c: Cosmetics, level: number, slot: Slot, id: string): Cosmetics {
  const next = slot === 'kit' ? { ...c, kitColor: id } : c;
  if (slot === 'kit' && !c.gear) return next;
  return { ...next, gear: { ...gearOf(c, level), [slot]: id } };
}

/** Back to gear that follows the rider's level. */
export const followLevel = ({ gear: _, ...c }: Cosmetics): Cosmetics => c;

/** Everything that comes with the levels after `from`, up to `to`. */
export function gearReached(from: number, to: number): { slot: Slot; option: Option }[] {
  return SLOT_IDS.flatMap((slot) => (SLOTS[slot].options as Option[]).filter((o) => o.level > from && o.level <= to).map((option) => ({ slot, option })));
}

/** The rider's own look with what a level-up brought: the parts that would have gone on by themselves. */
export function withNewGear(c: Cosmetics, from: number, to: number): Cosmetics {
  if (!c.gear) return c;
  const [was, now] = [levelGear(from, c.gear.kit), levelGear(to, c.gear.kit)];
  const changed = Object.fromEntries(SLOT_IDS.filter((s) => was[s] !== now[s]).map((s) => [s, now[s]]));
  return { ...c, gear: { ...c.gear, ...changed } };
}

export const saveOutfit = (c: Cosmetics, level: number, i: number, name: string): Cosmetics => ({ ...c, outfits: c.outfits.map((o, j) => (j === i ? { name, gear: gearOf(c, level) } : o)) });
export const renameOutfit = (c: Cosmetics, i: number, name: string): Cosmetics => ({ ...c, outfits: c.outfits.map((o, j) => (j === i && o ? { ...o, name } : o)) });
export function wearOutfit(c: Cosmetics, i: number): Cosmetics {
  const o = c.outfits[i];
  return o ? { ...c, kitColor: o.gear.kit, gear: { ...o.gear } } : c;
}

const isColor = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
const asRecord = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {});

/** Saved gear, with anything missing or unknown (a hand-edited file, a part since removed) back to a plain part. */
function cleanGear(raw: unknown): Gear {
  const g = asRecord(raw);
  const plain = levelGear(1, isColor(g.kit) ? g.kit : GREY);
  const known = (s: Slot) => (SLOTS[s].options as Option[]).some((o) => o.id === g[s]) || (!!SLOTS[s].colors && isColor(g[s]));
  return { ...plain, ...Object.fromEntries(SLOT_IDS.filter(known).map((s) => [s, g[s]])) };
}

/** Saved cosmetics of any version. */
export function cleanCosmetics(raw: unknown): Cosmetics {
  const c = asRecord(raw);
  const base = defaultCosmetics();
  const self = asRecord(c.self);
  const outfits = Array.isArray(c.outfits) ? c.outfits : [];
  return {
    kitColor: isColor(c.kitColor) ? c.kitColor : base.kitColor,
    self: {
      skin: isColor(self.skin) ? self.skin : base.self.skin,
      hair: isColor(self.hair) ? self.hair : base.self.hair,
      hairStyle: HAIR_STYLES.find((h) => h.id === self.hairStyle)?.id ?? base.self.hairStyle,
    },
    ...(c.gear ? { gear: cleanGear(c.gear) } : {}),
    outfits: base.outfits.map((_, i) => (asRecord(outfits[i]).gear ? { name: String(outfits[i].name ?? '').slice(0, 24), gear: cleanGear(outfits[i].gear) } : null)),
  };
}
