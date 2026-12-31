import '../fastArrays';
import { defaultCosmetics, lookOf, SLOTS, type Look, type Slot } from '../game/look';
import { waysOfPictures } from './bake';
import { openCard } from './card';
import type { Ways } from './known';
import { drawPart, Portrait } from './portrait';
import { pretend, refresh } from './pretend';
import { breathe } from './steps';

/** each way to draw, told by all there is to it */
const spelled = ({ texts, groups, ways }: Ways) => new Set(ways.map(({ vertex, fragment, told, rest }) => JSON.stringify([texts[vertex], texts[fragment!], told === 'auto' ? told : told.map((i) => groups[i]), rest])));

it('has the list of shaders for pictures name all that the garage can ask for', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const listed = spelled(await waysOfPictures());
  // nobody wants a picture for a while: the next is taken by someone who knows nothing yet
  vi.runAllTimers();
  vi.useRealTimers();
  await pretend(async (canvas) => {
    const taken = async (picture: Promise<void>) => {
      let there = false;
      void picture.then(() => (there = true));
      for (; !there; await breathe()) refresh();
    };
    const plain = lookOf(defaultCosmetics(), 1);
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
