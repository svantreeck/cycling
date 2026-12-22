import { finish, inSlices, type Steps } from './steps';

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
});
