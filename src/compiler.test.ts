import { compilerOff } from './compiler';

it('is off only when the loop is never quick', async () => {
  expect(await compilerOff(() => 28, 0)).toBe(true);
  // slow until the compiler has got to it
  const took = [40, 35, 12, 2];
  expect(await compilerOff(() => took.shift()!, 0)).toBe(false);
});

it('stops as soon as it knows', async () => {
  let n = 0;
  await compilerOff(() => (n++, 2), 0);
  expect(n).toBe(1);
});

it('is on here', async () => {
  expect(await compilerOff()).toBe(false);
});
