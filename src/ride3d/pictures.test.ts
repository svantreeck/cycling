import '../fastArrays';
import { defaultCosmetics, lookOf, SLOTS, type Look, type Slot } from '../game/look';
import { waysOfPictures } from './bake';
import { drop, openCard } from './card';
import type { Ways } from './known';
import { drawPart, Portrait } from './portrait';
import { pretend, refresh } from './pretend';
import { StartRider } from './startRider';
import { breathe } from './steps';

/** each way to draw, told by all there is to it */
const spelled = ({ texts, groups, ways }: Ways) => new Set(ways.map(({ vertex, fragment, told, rest }) => JSON.stringify([texts[vertex], texts[fragment!], told === 'auto' ? told : told.map((i) => groups[i]), rest])));

/** nobody wants a picture for a while: the next is taken by someone who knows nothing yet */
const forget = () => {
  vi.runAllTimers();
  vi.useRealTimers();
};
let listed: Set<string>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  listed = spelled(await waysOfPictures());
  forget();
});

const taken = async (picture: Promise<void>) => {
  let there = false;
  void picture.then(() => (there = true));
  for (; !there; await breathe()) refresh();
};
const plain = lookOf(defaultCosmetics(), 1);

it('has the list of shaders for pictures name all that the garage can ask for', async () => {
  await pretend(async (canvas) => {
    const slots = Object.entries(SLOTS) as [Slot, { options: { id: string }[] }][];
    for (const [slot, { options }] of slots) {
      for (const { id } of options.length ? options : [{ id: '#c0392b' }]) {
        const look = { ...plain, [slot]: id } as Look;
        await taken(drawPart(canvas, look, slot));
        const all = new Portrait(canvas, { look, mood: 'neutral', inRoom: true });
        await taken(all.draw(0, 0, 0));
        all.dispose();
      }
    }
    const asked = [...spelled((await openCard()).known.all)];
    expect(asked.length).toBeGreaterThan(15);
    expect(asked.filter((way) => !listed.has(way))).toEqual([]);
  });
});

it('names it all whoever is on Home first', async () => {
  // what's drawn first mustn't matter to how the shaders after it are written
  for (const some of [{ wheels: 'aurora' }, { head: 'visor', paint: 'night' }, { sparkles: 'on', glasses: 'mirror' }]) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const look = { ...plain, ...some } as Look;
    const missing = await pretend(async (canvas) => {
      const home = new StartRider(canvas, { start: 'town', sky: 'dusk', look, mood: 'neutral' });
      await taken(home.draw());
      const all = new Portrait(canvas, { look, mood: 'neutral' });
      await taken(all.draw(0, 0, 0));
      home.dispose();
      all.dispose();
      const { device, known } = await openCard();
      drop(device);
      return [...spelled(known.all)].filter((way) => !listed.has(way));
    });
    forget();
    expect(missing).toEqual([]);
  }
});
