import { achievement } from '../../game/achievements';
import { defaultCosmetics, lookOf, SLOTS, type Slot } from '../../game/look';
import { defaultProfile } from '../../store/persistence';
import { cardsOf, howToGet, PARTS, tried, whenYours } from './lookParts';

const parts = Object.values(PARTS).flat();
const part = (name: string) => parts.find((p) => p.name === name)!;
const look = lookOf(defaultCosmetics(), 14);
const names = (cards: { option: { name: string } }[]) => cards.map((c) => c.option.name);

describe('the parts in the garage', () => {
  it('leave nothing out, and have nothing twice', () => {
    const all = parts.flatMap((p) => [...new Set([...p.slots, ...(p.colors ? [p.colors] : [])])]);
    expect([...all].sort()).toEqual((Object.keys(SLOTS) as Slot[]).sort());
  });

  it('have solid colors where any will do', () => {
    for (const slot of Object.keys(SLOTS) as Slot[]) expect([slot, parts.some((p) => p.colors === slot)]).toEqual([slot, !!SLOTS[slot].colors]);
  });
});

describe('the cards for a part', () => {
  it('are first what you have, then what is still to be earned', () => {
    const { have, toEarn } = cardsOf(part('Frame'), look, { level: 14, achievements: {} });
    expect(names(have)).toEqual(['Road bike', 'Climbing bike', 'Aero road bike']);
    expect(names(toEarn)).toEqual(['TT bike', 'Vintage steel', 'Cobbles bike', 'Track bike']);
    expect(have.filter((c) => c.on).map((c) => c.option.id)).toEqual(['road']);
  });

  it('put what an achievement brought with the rest of what you have', () => {
    const { have, toEarn } = cardsOf(part('Chain'), look, { level: 14, achievements: { thousand: 1 } });
    expect(names(have)).toEqual(['Black', 'Silver', 'Gold']);
    expect(names(toEarn)).toEqual(['Oil slick']);
  });

  it('are one for each thing that is only on or off', () => {
    const { have, toEarn } = cardsOf(part('Tires and discs'), { ...look, tanWalls: 'on' }, { level: 16, achievements: {} });
    expect(have.map((c) => [c.option.name, c.on])).toEqual([['Tan-wall tires', true]]);
    expect(names(toEarn)).toEqual(['Rear disc', 'Front disc']);
  });

  it('have one to take an effect off with', () => {
    expect(names(cardsOf(part('Wings'), look, { level: 40, achievements: {} }).have)).toEqual(['Off', 'White wings']);
  });
});

describe('trying on', () => {
  it('is only for what you have yet to earn', () => {
    const trying = { frame: 'tt', chain: 'gold' };
    expect(tried(trying, { level: 14, achievements: {} }).map((t) => t.name)).toEqual(['TT bike', 'Gold chain']);
    expect(tried(trying, { level: 20, achievements: { thousand: 1 } })).toEqual([]);
  });

  it('says what it takes', () => {
    const p = { ...defaultProfile(), totals: { ...defaultProfile().totals, climbM: 4100 } };
    p.settings.speedUnit = 'mph';
    const option = (slot: Slot, id: string) => SLOTS[slot].options.find((o) => o.id === id)!;
    expect(howToGet(option('frame', 'tt'), p)).toBe('Yours at level 20');
    expect(whenYours(option('frame', 'tt'))).toBe('Level 20');
    expect(howToGet(option('head', 'snow'), p)).toBe('Climb 29,032 ft in total, the height of Everest: 13,451 of 29,032 ft so far');
    expect(whenYours(option('head', 'snow'))).toBe('Everest');
    // there's no part of a training block
    expect(howToGet(option('sleeves', 'ranks'), p)).toBe(achievement('block').how);
  });
});
