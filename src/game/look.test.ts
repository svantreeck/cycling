import {
  cleanCosmetics, defaultCosmetics, followLevel, gearReached, levelGear, lockedOption, lookOf, pick, renameOutfit, saveOutfit, SLOTS, wearOutfit, withNewGear, partName, prizeName, prizeOf, type Option, type Slot,
} from './look';
import { ACHIEVEMENTS } from './achievements';

const slots = Object.keys(SLOTS) as Slot[];

describe('gear that follows the level', () => {
  it('is always gear the rider has earned', () => {
    for (let level = 1; level <= 100; level++)
      for (const kit of ['#ffffff', '#2980b9', '#f1c40f']) {
        const gear = levelGear(level, kit);
        for (const s of slots) expect([s, gear[s], lockedOption(s, gear[s], { level, achievements: {} })]).toEqual([s, gear[s], null]);
      }
  });

  it('keeps following after a new kit color, but not after choosing a part', () => {
    const blue = pick(defaultCosmetics(), 3, 'kit', '#2980b9');
    expect(lookOf(blue, 3)).toMatchObject({ kit: '#2980b9', head: 'cap' });
    expect(lookOf(blue, 12)).toMatchObject({ kit: '#2980b9', head: 'aero' });
    const own = pick(blue, 12, 'head', 'helmet');
    expect(lookOf(own, 12)).toMatchObject({ kit: '#2980b9', head: 'helmet', wheels: 'deep' });
    expect(lookOf(own, 40)).toMatchObject({ head: 'helmet', wheels: 'deep', frame: 'road' });
    expect(lookOf(followLevel(own), 40)).toMatchObject({ kit: '#2980b9', head: 'aeroGold', frame: 'tt' });
  });
});

describe('leveling up in a look of your own', () => {
  it('leaves it alone until you put the new gear on, and then changes only that', () => {
    const own = pick(pick(defaultCosmetics(), 19, 'socks', '#e74c3c'), 19, 'glasses', 'none');
    expect(lookOf(own, 20).frame).toBe('road');
    const on = lookOf(withNewGear(own, 19, 20), 20);
    expect(on).toMatchObject({ frame: 'tt', wheels: 'blades', rearDisc: 'on', paint: 'carbon', socks: '#e74c3c', glasses: 'none' });
  });

  it('lists what each level brings', () => {
    expect(gearReached(19, 20).map((g) => g.option.name)).toContain('TT bike');
    expect(gearReached(20, 21).map((g) => g.option.name)).toEqual(['Mirror shades']);
    expect(gearReached(24, 25)).toEqual([]);
  });
});

describe('the catalog', () => {
  const options = slots.flatMap((s) => (SLOTS[s].options as Option[]).map((o) => ({ s, ...o })));

  it('has something new at least every few levels, all the way up', () => {
    const levels = [...new Set([...options.map((o) => o.level ?? 0), 100])].filter((l) => l > 0).sort((a, b) => a - b);
    for (let i = 1; i < levels.length; i++) expect([levels[i], levels[i] - levels[i - 1] <= 5]).toEqual([levels[i], true]);
  });

  it('brings one thing for every achievement, and nothing without a way to earn it', () => {
    for (const a of ACHIEVEMENTS) expect(prizeOf(a.id).length).toBeGreaterThan(0);
    for (const o of options) expect([o.s, o.id, !!o.level !== !!o.earn]).toEqual([o.s, o.id, true]);
  });

  it('names a part so that it says what it is, wherever it stands', () => {
    const name = (slot: Slot, id: string) => partName(slot, (SLOTS[slot].options as Option[]).find((o) => o.id === id)!);
    expect([name('socks', 'hoops'), name('socks', 'century'), name('design', 'polka'), name('design', 'wool'), name('wheels', 'five'), name('wheels', 'deep'), name('trail', 'embers'), name('head', 'aero')]).toEqual([
      'Striped socks', 'Century socks', 'Polka dot kit', 'Wool jersey', 'Five-spoke wheels', 'Deep rims', 'Ember trail', 'Aero helmet',
    ]);
    expect(['explorer', 'streak', 'thousand', 'stronger', 'summits'].map((id) => prizeName(id as Parameters<typeof prizeName>[0]))).toEqual(['Five lands paint', 'Hot streak bar tape', 'Gold chain', 'Lightning wheels', 'Summit jersey']);
  });

  it('unlocks a prize with its achievement, whatever the level', () => {
    expect(lockedOption('chain', 'gold', { level: 100, achievements: {} })?.earn).toBe('thousand');
    expect(lockedOption('chain', 'gold', { level: 1, achievements: { thousand: 1 } })).toBeNull();
  });

  it("puts a single new part on, for a level that doesn't change its own gear", () => {
    expect(lookOf(withNewGear(defaultCosmetics(), 7, 8), 8)).toMatchObject({ frame: 'climb', head: 'helmet' });
    expect(withNewGear(defaultCosmetics(), 9, 10)).toEqual(defaultCosmetics());
  });
});

describe('outfits', () => {
  it('are saved, renamed and worn, and leave skin and hair alone', () => {
    let c = saveOutfit(pick(defaultCosmetics(), 10, 'kit', '#c0392b'), 10, 1, 'Red');
    c = renameOutfit(c, 1, 'Race day');
    c = pick(c, 10, 'kit', '#111111');
    c = wearOutfit({ ...c, self: { ...c.self, hairStyle: 'curly' } }, 1);
    expect(c.outfits.map((o) => o?.name)).toEqual([undefined, 'Race day', undefined]);
    expect(lookOf(c, 10)).toMatchObject({ kit: '#c0392b', hairStyle: 'curly' });
  });
});

describe('saved looks', () => {
  it('keep the kit color from before there was a garage', () => {
    expect(cleanCosmetics({ kitColor: '#8e44ad' })).toEqual({ ...defaultCosmetics(), kitColor: '#8e44ad' });
  });

  it('survive a round trip, and fall back to plain parts where a file makes no sense', () => {
    const c = saveOutfit(pick(defaultCosmetics(), 30, 'accent', '#ff6fae'), 30, 0, 'Mine');
    expect(cleanCosmetics(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(cleanCosmetics({ kitColor: 7, self: 'x', gear: { frame: 'jet', kit: '#111111', head: 'aero' }, outfits: [3, { gear: {} }] })).toMatchObject({
      kitColor: '#95a5a6',
      gear: { frame: 'road', kit: '#111111', head: 'aero' },
      outfits: [null, { name: '' }, null],
    });
    expect(cleanCosmetics(undefined)).toEqual(defaultCosmetics());
  });

  it.each([
    ['blades', 'disc', { wheels: 'blades', rearDisc: 'on', frontDisc: 'off' }],
    ['disc', 'discGold', { wheels: 'deepGold', rearDisc: 'on', frontDisc: 'on' }],
    ['tan', 'deep', { wheels: 'box', tanWalls: 'on', rearDisc: 'off', frontDisc: 'off' }],
    ['cobbles', 'disc', { wheels: 'box', tanWalls: 'on', rearDisc: 'on', frontDisc: 'off' }],
    ['galaxy', 'galaxy', { wheels: 'galaxy', rearDisc: 'on', frontDisc: 'on' }],
  ])('keep wheels from when front and rear were chosen apart: %s and %s', (front, rear, now) => {
    const { gear } = cleanCosmetics({ gear: { front, rear } });
    expect(gear).toMatchObject(now);
    expect(gear).not.toHaveProperty('front');
  });
});
