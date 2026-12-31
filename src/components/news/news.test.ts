import { ACHIEVEMENTS } from '../../game/achievements';
import { followLevel, gearOf, pick, sameGear, type Cosmetics } from '../../game/look';
import { defaultProfile } from '../../store/persistence';
import { levelUp, type Celebration } from '../../store/rideSession';
import { flip, newGear, newParts, oldGear } from './newGear';
import { newsBlocks } from './newsWords';

const { cosmetics } = defaultProfile();
const levels = (level: number, xp = 0) => ({ level, xp, totalXp: 5000 });

describe('what is said of news', () => {
  it('has a new level with the title it brings, or how far it is to the next', () => {
    expect(newsBlocks([levelUp(14, 15)], levels(15))).toEqual([{ title: 'New level', big: 15, name: 'Climber', about: 'Shades, and the polka-dot jersey.' }]);
    const [plain] = newsBlocks([levelUp(15, 16)], levels(16));
    expect(plain).toMatchObject({ title: 'New level', big: 16, name: undefined });
    expect(plain.about).toMatch(/^[\d,]+ XP to level 17\.$/);
  });

  it('has several levels at once, and says why when it was not for riding', () => {
    expect(newsBlocks([levelUp(8, 11)], levels(11))[0]).toMatchObject({ title: 'Up 3 levels', big: 11, name: 'Rouleur' });
    expect(newsBlocks([{ ...levelUp(8, 11), cheaper: true }], levels(11))[0].about).toBe("Levels cost less XP now, so what you've earned so far takes you from level 8 to 11.");
  });

  it('puts the level first, then stars, then achievements', () => {
    const [a, b, c] = ACHIEVEMENTS;
    const news: Celebration[] = [{ kind: 'earned', ids: [a.id, b.id, c.id] }, { kind: 'star', stars: 1 }, levelUp(99, 100)];
    const blocks = newsBlocks(news, levels(100));
    expect(blocks.map((x) => x.title)).toEqual(['New level', 'New star', '3 achievements']);
    expect(blocks[1].about).toBe('Your first for all you ride past level 100. It shows beside your level.');
    expect(blocks[2].list).toEqual([a, b, c].map(({ name, how }) => ({ name, about: how })));
    expect(newsBlocks([{ kind: 'earned', ids: [a.id] }], levels(3))).toEqual([{ title: 'Achievement', name: a.name, about: a.how }]);
  });
});

describe('new things to wear', () => {
  const own: Cosmetics = pick(cosmetics, 14, 'frame', 'road');
  const news = [levelUp(14, 15)];

  it('are all there is with the levels and achievements', () => {
    expect(newParts(news).map((p) => p.name)).toEqual(['Shades', 'Polka dot kit']);
    expect(newParts([{ kind: 'earned', ids: ['century'] }]).map((p) => p.name)).toEqual(['Century socks']);
    expect(newParts([{ kind: 'star', stars: 2 }])).toEqual([]);
  });

  it('are on already for someone whose gear follows their level', () => {
    expect(sameGear(newGear(followLevel(cosmetics), 15, news), gearOf(cosmetics, 15))).toBe(true);
  });

  it('go on over a look of their own, and come off again one by one', () => {
    const all = newGear(own, 15, news);
    const old = oldGear(own, 15, news);
    // of the two the shades are part of the level's own look
    expect(all).toMatchObject({ frame: 'road', glasses: 'shades', design: old.design });
    expect(sameGear(all, gearOf(own, 15))).toBe(false);
    const [shades, dots] = newParts(news);
    const both = flip(all, old, dots);
    expect(both).toMatchObject({ glasses: 'shades', design: 'polka' });
    expect(flip(both, old, dots)).toEqual(all);
    expect(flip(all, old, shades)).toEqual(old);
  });

  it('take turns in the same place', () => {
    const both: Celebration[] = [{ kind: 'earned', ids: ['sprinter', 'summits'] }];
    const all = newGear(own, 15, both);
    const [green, summit] = newParts(both);
    expect(all.design).toBe(summit.option.id);
    expect(flip(all, oldGear(own, 15, both), green).design).toBe(green.option.id);
  });
});
