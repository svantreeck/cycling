import { rng } from './kit';
import { Lists, type List } from './lists';

const LONG = 4096;
const make = (long?: number) => {
  const made: number[] = [];
  return { made, lists: new Lists(LONG, (size) => ({ size, destroy: () => made.splice(made.indexOf(size), 1) }) as unknown as GPUBuffer, long) };
};

it('gives nobody what someone else has, and knows what is free', () => {
  const { lists } = make();
  const rand = rng(5);
  const taken: { list: List; from: number; to: number }[] = [];
  /** by list, byte by byte: is it taken? */
  const all: Uint8Array[] = [];
  let most = 0;
  for (let i = 0; i < 6000; i++) {
    // more and more is there, and then less again
    if (rand() < (i < 3000 ? 0.6 : 0.4)) {
      const each = [4, 12, 16, 20, 28][Math.floor(rand() * 5)];
      const bytes = each * Math.floor(rand() ** 3 * 60);
      let room = lists.take(bytes, each);
      if (!room) {
        lists.add(bytes);
        room = lists.take(bytes, each)!;
      }
      const { list, from, at } = room;
      const mine = (all[list.n] ??= new Uint8Array(list.size));
      expect([at % each, at - from < each, mine.subarray(from, at + bytes).includes(1)]).toEqual([0, true, false]);
      mine.fill(1, from, at + bytes);
      taken.push({ list, from, to: at + bytes });
    } else if (taken.length) {
      const [{ list, from, to }] = taken.splice(Math.floor(rand() * taken.length), 1);
      lists.leave(list, from, to);
      all[list.n].fill(0, from, to);
    }
    most = Math.max(most, lists.all.length);
    if (i % 50) continue;
    for (const { n, gaps, left, size } of lists.all) {
      const free: number[][] = [];
      all[n]?.forEach((is, at) => !is && (free.at(-1)?.[1] === at ? free.at(-1)![1]++ : free.push([at, at + 1])));
      expect(gaps).toEqual(all[n] ? free : [[0, size]]);
      expect(left).toBe(gaps.reduce((sum, [from, to]) => sum + to - from, 0));
    }
  }
  expect(most).toBeGreaterThan(5);
  for (const { list, from, to } of taken) lists.leave(list, from, to);
  for (const { gaps, left } of lists.all) expect([gaps, left]).toEqual([[[0, LONG]], LONG]);
});

it('fills the fullest list that has room, so the others keep theirs for what is long', () => {
  const { lists, made } = make();
  const put = (bytes: number) => lists.take(bytes, 4)?.list.n;
  expect(put(4)).toBeUndefined();
  for (let i = 0; i < 3; i++) lists.add(4);
  const [a, b, c] = lists.all;
  expect([put(4000), put(3000), put(3500)]).toEqual([0, 1, 2]);
  // there's only room for that much in the second
  expect([put(800), put(200), put(400)]).toEqual([1, 1, 2]);
  lists.leave(a, 0, 2000);
  lists.leave(b, 0, 1000);
  // the third is the fullest until it has no room, then the second, and the first is the last to be filled
  expect([put(100), put(200), put(800), put(200)]).toEqual([2, 1, 1, 0]);
  expect(c.left).toBe(LONG - 4000);
  lists.dispose();
  expect([lists.all, made]).toEqual([[], []]);
});

it('has a longer one for what is longer', () => {
  const { lists } = make();
  lists.add(LONG + 1);
  expect(lists.all[0].size).toBe(LONG + 256);
  // at the far end of it, as what's long goes there
  expect(lists.take(LONG + 4, 4)).toMatchObject({ from: 252, at: 252 });
});

it('has a few long ones, and after them short ones, but for what is longer', () => {
  const { lists } = make(2);
  for (const bytes of [4, 4, 4, LONG / 2, 4]) lists.add(bytes);
  expect(lists.all.map((l) => l.size)).toEqual([LONG, LONG, LONG / 8, LONG / 2, LONG / 8]);
});

it('keeps what is free in one long piece, whatever comes between long ones', () => {
  const { lists } = make();
  lists.add(LONG);
  const long = lists.take(1000, 4)!;
  for (let i = 0; i < 5; i++) lists.take(20, 4);
  const other = lists.take(1000, 4)!;
  lists.take(20, 4);
  lists.leave(long.list, long.from, long.at + 1000);
  lists.leave(other.list, other.from, other.at + 1000);
  expect(lists.all[0].gaps).toEqual([[120, LONG]]);
});
