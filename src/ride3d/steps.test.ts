import { breathe, finish, inSlices, waitFor, type Steps } from './steps';

function* count(to: number, seen: number[] = []): Steps<number[]> {
  for (let i = 0; i < to; i++) {
    seen.push(i);
    yield;
  }
  return seen;
}

it('does the same work all at once or in slices', async () => {
  expect(finish(count(5))).toEqual([0, 1, 2, 3, 4]);
  expect(await inSlices(count(5))).toEqual([0, 1, 2, 3, 4]);
});

it('lets other things have a turn, and gives up when told to', async () => {
  const seen: number[] = [];
  let stop = false;
  setTimeout(() => (stop = true), 30);
  // it would never end by itself
  expect(await inSlices(count(Infinity, seen), () => stop)).toBeUndefined();
  expect(seen.length).toBeGreaterThan(0);
  // nor does it begin, if it was told so while it wasn't its turn yet
  const some: number[] = [];
  expect(await inSlices(count(3, some), () => stop)).toBeUndefined();
  expect(some).toEqual([]);
});

it('rests as it is told to in between', async () => {
  let rests = 0;
  const seen: number[] = [];
  const slow = (function* () {
    for (const i of count(3, seen)) {
      yield i;
      yield breathe();
    }
  })();
  await inSlices(slow, undefined, async () => void rests++);
  expect(seen).toEqual([0, 1, 2]);
  expect(rests).toBeGreaterThan(2);
});

it('waits for something only so long, but for as long as it takes while nobody is in a hurry', async () => {
  const later = async (ms: number) => {
    await breathe(ms);
    return 'there';
  };
  expect(await waitFor(later(5), () => 1000)).toBe('there');
  expect(await waitFor(later(1000), () => 5)).toBeUndefined();
  expect(await waitFor(later(30), () => 5, () => true)).toBe('there');
  let hurry = false;
  setTimeout(() => (hurry = true), 5);
  expect(await waitFor(later(1000), () => 5, () => !hurry)).toBeUndefined();
});
