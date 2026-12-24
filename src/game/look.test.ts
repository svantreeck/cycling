import {
  cleanCosmetics, defaultCosmetics, followLevel, gearReached, levelGear, lockedUntil, lookOf, pick, renameOutfit, saveOutfit, SLOTS, wearOutfit, withNewGear, type Slot,
} from './look';

const slots = Object.keys(SLOTS) as Slot[];

describe('gear that follows the level', () => {
  it('is always gear the rider has earned', () => {
    for (let level = 1; level <= 100; level++)
      for (const kit of ['#ffffff', '#2980b9', '#f1c40f']) {
        const gear = levelGear(level, kit);
        for (const s of slots) expect([s, gear[s], lockedUntil(s, gear[s], level)]).toEqual([s, gear[s], null]);
      }
  });

  it('keeps following after a new kit color, but not after choosing a part', () => {
    const blue = pick(defaultCosmetics(), 3, 'kit', '#2980b9');
    expect(lookOf(blue, 3)).toMatchObject({ kit: '#2980b9', head: 'cap' });
    expect(lookOf(blue, 12)).toMatchObject({ kit: '#2980b9', head: 'aero' });
    const own = pick(blue, 12, 'head', 'helmet');
    expect(lookOf(own, 12)).toMatchObject({ kit: '#2980b9', head: 'helmet', front: 'deep' });
    expect(lookOf(own, 40)).toMatchObject({ head: 'helmet', front: 'deep', frame: 'road' });
    expect(lookOf(followLevel(own), 40)).toMatchObject({ kit: '#2980b9', head: 'aeroGold', frame: 'tt' });
  });
});

describe('leveling up in a look of your own', () => {
  it('leaves it alone until you put the new gear on, and then changes only that', () => {
    const own = pick(pick(defaultCosmetics(), 19, 'socks', '#e74c3c'), 19, 'glasses', 'none');
    expect(lookOf(own, 20).frame).toBe('road');
    const on = lookOf(withNewGear(own, 19, 20), 20);
    expect(on).toMatchObject({ frame: 'tt', rear: 'disc', paint: 'carbon', socks: '#e74c3c', glasses: 'none' });
  });

  it('lists what each level brings', () => {
    expect(gearReached(19, 20).map((g) => g.option.name)).toContain('TT bike');
    expect(gearReached(20, 29)).toEqual([]);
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
});
