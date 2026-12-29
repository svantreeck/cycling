import { Pool } from './blocks';

const pool = (size: number) => {
  const made: { size: number }[] = [];
  return { made, of: new Pool((how) => { made.push(how); return how as unknown as GPUBuffer; }, 'shapes', size, 0) };
};

it('gives pieces that keep out of each other\'s way', () => {
  const { of, made } = pool(4096);
  const got = [10, 256, 257, 1500, 700, 4, 2048].map((n) => of.piece(n)!);
  expect(made.length).toBe(2);
  for (const a of got) {
    expect(a.from % 256).toBe(0);
    expect(a.from + a.size).toBeLessThanOrEqual(4096);
    for (const b of got) if (b !== a && b.block === a.block) expect(a.from + a.size <= b.from || b.from + b.size <= a.from).toBe(true);
  }
});

it('leaves what is large to have a buffer of its own', () => {
  expect(pool(4096).of.piece(2049)).toBeUndefined();
});

it('gives pieces of the same length again', () => {
  const { of, made } = pool(4096);
  // as when the same stretch of land goes and comes again
  for (let round = 0; round < 20; round++) {
    const got = [100, 300, 200, 900].map((n) => of.piece(n)!);
    for (const p of got) p.destroy();
    of.tidy();
  }
  expect(made.length).toBe(1);
  expect(of.blocks[0].used).toBe(256 + 512 + 256 + 1024);
});
