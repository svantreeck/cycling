/**
 * How the rider and bike look: a choice for each part, earned by leveling up. It never changes speed, which comes from
 * the upgrades in equipment.ts.
 *
 * Until riders choose something themselves, their gear follows their level. From then on nothing changes on its own.
 * Their kit color, skin and hair are theirs from the start, and don't stop the gear from following.
 */
import type { AchievementId } from './achievements';

type Wheel = 'box' | 'deep' | 'deepAccent' | 'five' | 'blades' | 'deepGold' | 'bladesGold' | 'oil' | 'bolt' | 'aurora' | 'galaxy' | 'light';

export interface Gear {
  frame: 'road' | 'climb' | 'aero' | 'tt' | 'steel' | 'cobbles' | 'track';
  /** the frame's color or finish */
  paint: string;
  /** the style of both wheels; a disc comes in its finish */
  wheels: Wheel;
  tanWalls: 'off' | 'on';
  rearDisc: 'off' | 'on';
  frontDisc: 'off' | 'on';
  tape: string;
  chain: 'black' | 'silver' | 'oil' | 'gold';
  head: 'cap' | 'helmet' | 'beanie' | 'aero' | 'visor' | 'aeroGold' | 'snow' | 'leather' | 'laurel';
  glasses: 'none' | 'shades' | 'mirror' | 'amber';
  design: 'plain' | 'band' | 'hoops' | 'split' | 'polka' | 'argyle' | 'fade' | 'checker' | 'stars' | 'summit' | 'sprint' | 'wool' | 'mud' | 'suit' | 'aurora' | 'night' | 'immortal';
  kit: string;
  /** the kit's second color: stripes, cuffs, dots */
  accent: string;
  sleeves: 'cuffs' | 'warmers' | 'ranks';
  socks: string;
  shoes: string;
  glow: 'off' | 'gold' | 'ember' | 'ice' | 'rose' | 'aurora' | 'night' | 'rainbow';
  wings: 'off' | 'on' | 'raven' | 'gold' | 'aurora' | 'ice' | 'phoenix' | 'immortal';
  sparkles: 'off' | 'on' | 'frost' | 'rainbow';
  trail: 'off' | 'embers' | 'confetti' | 'mud' | 'wind' | 'aurora' | 'stars' | 'light';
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
  /** the level that brings it, or what the rider has to do for it */
  level?: number;
  earn?: AchievementId;
  /** how it looks on its button (CSS) */
  swatch?: string;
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
  { id: '#95a5a6', name: 'Gray' },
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

/** Finishes, as a flat color for a drawing */
const FINISH: Record<string, string> = {
  metallic: '#7f95ad', stripes: '#2980b9', fade: '#2980b9', carbon: '#24262d', gold: '#d9b44a', pearl: '#efe6f5', chrome: '#c9d2dc', oil: '#4b3f7d', splatter: '#e9ecf2', checker: '#e9ecf2', marble: '#dfe1e6',
  mud: '#8a6a48', aurora: '#2fbf9a', night: '#2b2a66', ivory: '#f7f3e6', leather: '#8a5427',
  routes: '#d97b3f', candy: '#ffffff', streak: '#ff7a2f', hoops: '#ffffff', century: '#ffffff', rainbow: '#ffffff',
};
export const flatColor = (c: string) => FINISH[c] ?? c;
export const GLOWS: Record<Exclude<Gear['glow'], 'off'>, string> = { gold: '#ffd54f', ember: '#ff7043', ice: '#6fd3ff', rose: '#ff7ab8', aurora: '#5dffb4', night: '#8b7bff', rainbow: '#b388ff' };

const OIL = 'linear-gradient(120deg, #1fd1c1, #4b6bff, #b24bff, #ff7a59)';
const GOLD = 'linear-gradient(135deg, #fff1b0, #d9a92f)';
const AURORA = 'linear-gradient(120deg, #0b2a3f, #35e0a1 45%, #7a5cff 80%)';
const NIGHT = 'radial-gradient(circle at 30% 35%, #fff 0 8%, transparent 9%), radial-gradient(circle at 70% 60%, #fff 0 6%, transparent 7%), linear-gradient(135deg, #151a4a, #4a2a80)';
const RAINBOW = 'linear-gradient(90deg, #ff5a5a, #ffb84d, #ffe95a, #5ad17a, #4da3ff, #a66bff)';

/** Every choice, in the order it's earned; what's earned by achievement comes last. */
export const SLOTS: { [S in Slot]: SlotInfo<Gear[S]> } = {
  frame: {
    name: 'Frame',
    options: [
      { id: 'road', name: 'Road bike', level: 1 },
      { id: 'climb', name: 'Climbing bike', level: 8 },
      { id: 'aero', name: 'Aero road bike', level: 14 },
      { id: 'tt', name: 'TT bike', level: 20 },
      { id: 'steel', name: 'Vintage steel', level: 50 },
      { id: 'cobbles', name: 'Cobbles bike', level: 60 },
      { id: 'track', name: 'Track bike', level: 70 },
    ],
  },
  wheels: {
    name: 'Wheels',
    options: [
      { id: 'box', name: 'Classic spokes', level: 1 },
      { id: 'deep', name: 'Deep rims', level: 10 },
      { id: 'blades', name: 'Three-spoke', level: 20 },
      { id: 'deepAccent', name: 'Second-color rims', level: 23 },
      { id: 'five', name: 'Five-spoke', level: 28 },
      { id: 'deepGold', name: 'Golden deep rims', level: 30 },
      { id: 'bladesGold', name: 'Golden three-spoke', level: 30 },
      { id: 'aurora', name: 'Aurora rims', level: 80 },
      { id: 'oil', name: 'Oil-slick rims', level: 87 },
      { id: 'galaxy', name: 'Night-sky rims', level: 90 },
      { id: 'light', name: 'Wheels of light', level: 100 },
      { id: 'bolt', name: 'Lightning wheels', earn: 'stronger' },
    ],
  },
  tanWalls: {
    name: 'Tan walls',
    options: [
      { id: 'off', name: 'Off', level: 1 },
      { id: 'on', name: 'Tan-wall tires', level: 16 },
    ],
  },
  rearDisc: {
    name: 'Rear disc',
    options: [
      { id: 'off', name: 'Off', level: 1 },
      { id: 'on', name: 'Rear disc', level: 20 },
    ],
  },
  frontDisc: {
    name: 'Front disc',
    options: [
      { id: 'off', name: 'Off', level: 1 },
      { id: 'on', name: 'Front disc', level: 70 },
    ],
  },
  paint: {
    name: 'Frame paint',
    colors: true,
    options: [
      { id: 'metallic', name: 'Metallic', level: 9, swatch: 'linear-gradient(135deg, #dfe9f5, #5d7690 45%, #cfdced)' },
      { id: 'pearl', name: 'Pearl', level: 18, swatch: 'linear-gradient(135deg, #fff, #f3d9ea, #d8e8fb)' },
      { id: 'carbon', name: 'Bare carbon', level: 20, swatch: '#24262d' },
      { id: 'stripes', name: 'Racing stripes', level: 22, swatch: 'repeating-linear-gradient(115deg, #fff 0 3px, #2980b9 3px 7px)' },
      { id: 'fade', name: 'Two-color fade', level: 27, swatch: 'linear-gradient(90deg, #2980b9, #fff)' },
      { id: 'gold', name: 'Gold', level: 30, swatch: GOLD },
      { id: 'chrome', name: 'Chrome', level: 34, swatch: 'linear-gradient(180deg, #f8fbff, #6d7c8c 50%, #dfe7ef 55%, #9aa8b5)' },
      { id: 'splatter', name: 'Splatter', level: 43, swatch: 'radial-gradient(circle at 30% 35%, #e0559a 0 20%, transparent 21%), radial-gradient(circle at 70% 65%, #2980b9 0 24%, #e9ecf2 25%)' },
      { id: 'mud', name: 'Mud-splashed', level: 60, swatch: 'linear-gradient(0deg, #6b4a2c 35%, #2980b9 36%)' },
      { id: 'checker', name: 'Checkered', level: 62, swatch: 'repeating-conic-gradient(#15161a 0 25%, #fff 0 50%) 0 0 / 7px 7px' },
      { id: 'oil', name: 'Oil slick', level: 72, swatch: OIL },
      { id: 'aurora', name: 'Aurora', level: 80, swatch: AURORA },
      { id: 'night', name: 'Night sky', level: 90, swatch: NIGHT },
      { id: 'marble', name: 'Marble', level: 92, swatch: 'linear-gradient(125deg, #f4f5f7 40%, #8b8f99 45%, #f4f5f7 50%, #f4f5f7 70%, #b9a15a 74%, #f4f5f7 78%)' },
      { id: 'ivory', name: 'White and gold', level: 100, swatch: 'linear-gradient(115deg, #fff 45%, #d9a92f 46% 58%, #fff 59%)' },
      { id: 'routes', name: 'Five lands', earn: 'explorer', swatch: 'linear-gradient(90deg, #6fae4b 20%, #d9a441 20% 40%, #3b8fc4 40% 60%, #e79ab8 60% 80%, #c8482f 80%)' },
    ],
  },
  tape: {
    name: 'Bar tape',
    colors: true,
    options: [
      { id: 'candy', name: 'Candy stripe', level: 13, swatch: 'repeating-linear-gradient(115deg, #fff 0 3px, #e74c3c 3px 6px)' },
      { id: 'gold', name: 'Gold', level: 38, swatch: GOLD },
      { id: 'leather', name: 'Leather', level: 50, swatch: '#8a5427' },
      { id: 'streak', name: 'Hot streak', earn: 'streak', swatch: 'linear-gradient(90deg, #ffe95a, #ff8a1f, #e0301e)' },
    ],
  },
  chain: {
    name: 'Chain',
    options: [
      { id: 'black', name: 'Black', level: 1, swatch: '#15161a' },
      { id: 'silver', name: 'Silver', level: 12, swatch: '#b9c0c9' },
      { id: 'oil', name: 'Oil slick', level: 41, swatch: OIL },
      { id: 'gold', name: 'Gold', earn: 'thousand', swatch: GOLD },
    ],
  },
  head: {
    name: 'Headwear',
    options: [
      { id: 'cap', name: 'Cotton cap', level: 1 },
      { id: 'helmet', name: 'Vented helmet', level: 5 },
      { id: 'beanie', name: 'Winter beanie', level: 6 },
      { id: 'aero', name: 'Aero helmet', level: 10 },
      { id: 'visor', name: 'Visor helmet', level: 26 },
      { id: 'aeroGold', name: 'Golden aero helmet', level: 30 },
      { id: 'leather', name: 'Leather hairnet', level: 50 },
      { id: 'laurel', name: 'Laurel helmet', level: 100 },
      { id: 'snow', name: 'Snow-capped helmet', earn: 'everest' },
    ],
  },
  glasses: {
    name: 'Glasses',
    options: [
      { id: 'none', name: 'None', level: 1 },
      { id: 'shades', name: 'Shades', level: 15 },
      { id: 'mirror', name: 'Mirror shades', level: 21 },
      { id: 'amber', name: 'Amber shades', level: 29 },
    ],
  },
  design: {
    name: 'Kit design',
    options: [
      { id: 'plain', name: 'Plain', level: 1 },
      { id: 'band', name: 'Chest band', level: 1 },
      { id: 'hoops', name: 'Hoops', level: 4 },
      { id: 'split', name: 'Half and half', level: 11 },
      { id: 'polka', name: 'Polka dots', level: 15 },
      { id: 'argyle', name: 'Argyle', level: 24 },
      { id: 'fade', name: 'Fade', level: 33 },
      { id: 'checker', name: 'Checkered', level: 48 },
      { id: 'wool', name: 'Wool jersey', level: 50 },
      { id: 'mud', name: 'Mud-splashed', level: 60 },
      { id: 'suit', name: 'Speed suit', level: 70 },
      { id: 'stars', name: 'Stars', level: 75 },
      { id: 'aurora', name: 'Aurora', level: 80 },
      { id: 'night', name: 'Night sky', level: 90 },
      { id: 'immortal', name: 'White and gold', level: 100 },
      { id: 'summit', name: 'Summit jersey', earn: 'summits' },
      { id: 'sprint', name: "Green sprinter's jersey", earn: 'sprinter' },
    ],
  },
  kit: { name: 'Kit color', colors: true, options: [] },
  accent: { name: 'Second color', colors: true, options: [{ id: 'gold', name: 'Gold trim', level: 30, swatch: GOLD }] },
  sleeves: {
    name: 'Sleeves',
    options: [
      { id: 'cuffs', name: 'Cuffs', level: 1 },
      { id: 'warmers', name: 'Arm warmers', level: 19 },
      { id: 'ranks', name: 'Rank stripes', earn: 'block' },
    ],
  },
  socks: {
    name: 'Socks',
    colors: true,
    options: [
      { id: 'hoops', name: 'Striped', level: 31, swatch: 'repeating-linear-gradient(180deg, #fff 0 3px, #2980b9 3px 5px)' },
      { id: 'rainbow', name: 'Rainbow', level: 77, swatch: RAINBOW },
      { id: 'century', name: 'Century socks', earn: 'century', swatch: 'linear-gradient(180deg, #15161a 35%, #ffd54f 35% 50%, #15161a 50% 65%, #ffd54f 65% 80%, #15161a 80%)' },
    ],
  },
  shoes: { name: 'Shoes', colors: true, options: [{ id: 'gold', name: 'Golden', level: 36, swatch: GOLD }] },
  glow: {
    name: 'Glow',
    options: [
      { id: 'off', name: 'Off', level: 1 },
      { id: 'gold', name: 'Golden glow', level: 30 },
      { id: 'ember', name: 'Ember glow', level: 40 },
      { id: 'ice', name: 'Ice glow', level: 46 },
      { id: 'rose', name: 'Rose glow', level: 65 },
      { id: 'aurora', name: 'Aurora glow', level: 80 },
      { id: 'night', name: 'Starlight glow', level: 90 },
      { id: 'rainbow', name: 'Rainbow glow', level: 97 },
    ],
  },
  wings: {
    name: 'Wings',
    options: [
      { id: 'off', name: 'Off', level: 1 },
      { id: 'on', name: 'White wings', level: 40 },
      { id: 'raven', name: 'Raven wings', level: 52 },
      { id: 'gold', name: 'Golden wings', level: 67 },
      { id: 'aurora', name: 'Aurora wings', level: 80 },
      { id: 'ice', name: 'Ice wings', level: 82 },
      { id: 'phoenix', name: 'Phoenix wings', level: 95 },
      { id: 'immortal', name: 'White and gold wings', level: 100 },
    ],
  },
  sparkles: {
    name: 'Sparkles',
    options: [
      { id: 'off', name: 'Off', level: 1 },
      { id: 'on', name: 'White sparkles', level: 40 },
      { id: 'frost', name: 'Frost sparkles', level: 57 },
      { id: 'rainbow', name: 'Rainbow sparkles', level: 85 },
    ],
  },
  trail: {
    name: 'Trail',
    options: [
      { id: 'off', name: 'Off', level: 1 },
      { id: 'embers', name: 'Embers', level: 40 },
      { id: 'confetti', name: 'Confetti', level: 50 },
      { id: 'mud', name: 'Flying mud', level: 60 },
      { id: 'wind', name: 'Slipstream', level: 70 },
      { id: 'aurora', name: 'Aurora', level: 80 },
      { id: 'stars', name: 'Stardust', level: 90 },
      { id: 'light', name: 'Golden light', level: 100 },
    ],
  },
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
    frame: by('road', [20, 'tt'], [50, 'steel'], [60, 'cobbles'], [70, 'track'], [80, 'aero'], [90, 'tt'], [100, 'aero']),
    paint: by(GREY, [5, WHITE], [20, 'carbon'], [30, 'gold'], [50, kit], [60, 'mud'], [70, 'carbon'], [80, 'aurora'], [90, 'night'], [100, 'ivory']),
    wheels: by('box', [10, 'deep'], [20, 'blades'], [30, 'bladesGold'], [50, 'box'], [70, 'deep'], [80, 'aurora'], [90, 'galaxy'], [100, 'light']),
    tanWalls: by('off', [50, 'on'], [70, 'off']),
    rearDisc: by('off', [20, 'on'], [50, 'off'], [70, 'on'], [80, 'off'], [90, 'on'], [100, 'off']),
    frontDisc: by('off', [70, 'on'], [80, 'off'], [90, 'on'], [100, 'off']),
    tape: by('#111111', [50, 'leather'], [60, '#111111'], [100, 'gold']),
    chain: by('black', [50, 'silver']),
    head: by('cap', [5, 'helmet'], [10, 'aero'], [30, 'aeroGold'], [50, 'leather'], [60, 'helmet'], [70, 'visor'], [80, 'aero'], [100, 'laurel']),
    glasses: by('none', [15, 'shades'], [50, 'none'], [60, 'amber'], [70, 'none'], [80, 'mirror']),
    // a white kit becomes the climber's jersey
    design: by(polka ? 'polka' : 'band', [50, 'wool'], [60, 'mud'], [70, 'suit'], [80, 'aurora'], [90, 'night'], [100, 'immortal']),
    kit,
    // gold trim, unless the kit is much the same color
    accent: polka && level < 50 ? '#e74c3c' : level >= 30 && kit.toLowerCase() !== '#f1c40f' ? 'gold' : WHITE,
    sleeves: 'cuffs',
    socks: WHITE,
    shoes: by(WHITE, [50, '#111111'], [70, WHITE], [100, 'gold']),
    glow: by('off', [30, 'gold'], [40, 'ember'], [50, 'off'], [80, 'aurora'], [90, 'night'], [100, 'gold']),
    wings: by('off', [40, 'on'], [50, 'off'], [80, 'aurora'], [90, 'off'], [100, 'immortal']),
    sparkles: by('off', [40, 'on'], [50, 'off'], [90, 'frost'], [100, 'on']),
    trail: by('off', [40, 'embers'], [50, 'confetti'], [60, 'mud'], [70, 'wind'], [80, 'aurora'], [90, 'stars'], [100, 'light']),
  };
}

/** What the rider has on. */
export function gearOf(c: Cosmetics, level: number): Gear {
  return c.gear ?? levelGear(level, c.kitColor);
}
export const lookOf = (c: Cosmetics, level: number): Look => ({ ...gearOf(c, level), ...c.self });

/** What a rider has done to earn things. */
export interface Feats {
  level: number;
  achievements: Partial<Record<AchievementId, number>>;
}

/** Whether an option is still to be earned. */
export const isLocked = (o: Option, { level, achievements }: Feats) => (o.earn ? !achievements[o.earn] : (o.level ?? 1) > level);

/** The option still to be earned, if this choice is one. Solid colors never are. */
export function lockedOption(slot: Slot, id: string, feats: Feats): Option | null {
  const o = (SLOTS[slot].options as Option[]).find((x) => x.id === id);
  return o && isLocked(o, feats) ? o : null;
}

/** The part an achievement brings. */
export function prizeOf(earn: AchievementId): { slot: Slot; option: Option }[] {
  return SLOT_IDS.flatMap((slot) => (SLOTS[slot].options as Option[]).filter((o) => o.earn === earn).map((option) => ({ slot, option })));
}

/** what it is, for the parts whose own name doesn't always say */
const WHAT: Partial<Record<Slot, string>> = { paint: 'paint', wheels: 'wheels', tape: 'bar tape', chain: 'chain', design: 'kit', socks: 'socks', shoes: 'shoes', trail: 'trail' };
const SAYS_SO = /(rims|spokes|wheels|jersey|suit|socks)$|^Wheels/;

/** An option away from the list it's in, where "Gold" alone could be anything: "Gold chain", "Polka dot kit". */
export function partName(slot: Slot, { name }: Option): string {
  const what = WHAT[slot];
  if (!what || SAYS_SO.test(name)) return name;
  // dots make a dot kit, but five lands stay five
  return `${slot === 'paint' ? name : name.replace(/s$/, '')} ${what}`;
}

/** What an achievement brings, by name. */
export function prizeName(earn: AchievementId): string {
  const [{ slot, option }] = prizeOf(earn);
  return partName(slot, option);
}

/** Put one thing on. A kit color leaves the gear following the rider's level; anything else is their own look now. */
export function pick(c: Cosmetics, level: number, slot: Slot, id: string): Cosmetics {
  const next = slot === 'kit' ? { ...c, kitColor: id } : c;
  if (slot === 'kit' && !c.gear) return next;
  return { ...next, gear: { ...gearOf(c, level), [slot]: id } };
}

export const sameGear = (a: Gear, b: Gear) => SLOT_IDS.every((s) => a[s] === b[s]);

/** Back to gear that follows the rider's level. */
export const followLevel = ({ gear: _, ...c }: Cosmetics): Cosmetics => c;

/** Everything that comes with the levels after `from`, up to `to`. */
export function gearReached(from: number, to: number): { slot: Slot; option: Option }[] {
  return SLOT_IDS.flatMap((slot) => (SLOTS[slot].options as Option[]).filter(({ level = 0 }) => level > from && level <= to).map((option) => ({ slot, option })));
}

/** The rider's look with several things put on. */
export const putOn = (c: Cosmetics, level: number, items: { slot: Slot; option: Option }[]): Cosmetics => ({
  ...c,
  gear: { ...gearOf(c, level), ...Object.fromEntries(items.map(({ slot, option }) => [slot, option.id])) },
});

/**
 * The rider's look with what a level-up brought on: the parts that belong to the new level's own gear, which riders
 * without a look of their own have on already, or else the new part itself.
 */
export function withNewGear(c: Cosmetics, from: number, to: number): Cosmetics {
  const { kit } = gearOf(c, to);
  const [was, now] = [levelGear(from, kit), levelGear(to, kit)];
  const changed = SLOT_IDS.filter((s) => was[s] !== now[s]);
  if (!changed.length) return putOn(c, to, gearReached(from, to));
  return c.gear ? { ...c, gear: { ...c.gear, ...Object.fromEntries(changed.map((s) => [s, now[s]])) } } : c;
}

export const saveOutfit = (c: Cosmetics, level: number, i: number, name: string): Cosmetics => ({ ...c, outfits: c.outfits.map((o, j) => (j === i ? { name, gear: gearOf(c, level) } : o)) });
export const renameOutfit = (c: Cosmetics, i: number, name: string): Cosmetics => ({ ...c, outfits: c.outfits.map((o, j) => (j === i && o ? { ...o, name } : o)) });
export function wearOutfit(c: Cosmetics, i: number): Cosmetics {
  const o = c.outfits[i];
  return o ? { ...c, kitColor: o.gear.kit, gear: { ...o.gear } } : c;
}

const isColor = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
const asRecord = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {});

/** Wheels saved when the front and rear were chosen apart, and discs and tan-wall tires were wheels of their own. */
function wheelsOf(g: Record<string, unknown>): Record<string, unknown> {
  const disc = (x: unknown) => (x === 'disc' || x === 'discGold' || x === 'galaxy' ? 'on' : 'off');
  const apart = !g.wheels && !!g.front;
  const wheels = !apart ? g.wheels : g.front !== 'disc' ? g.front : g.rear === 'discGold' ? 'deepGold' : 'deep';
  return {
    ...(apart ? { rearDisc: disc(g.rear), frontDisc: disc(g.front) } : {}),
    ...(wheels === 'tan' || wheels === 'cobbles' ? { wheels: 'box', tanWalls: 'on' } : { wheels }),
  };
}

/** Saved gear, with anything missing or unknown (a hand-edited file, a part since removed) back to a plain part. */
function cleanGear(raw: unknown): Gear {
  const saved = asRecord(raw);
  const g = { ...saved, ...wheelsOf(saved) };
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
