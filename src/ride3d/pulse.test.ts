import { Pulse } from './pulse';

const FRAME = 16;
/** ride on for `n` frames; `each` says what happens in one */
const ride = (p: Pulse, n: number, each: (i: number, now: number) => void, from = 0) => {
  for (let i = 0; i < n; i++) {
    each(i, from + i * FRAME);
    const why = p.stopped(from + i * FRAME);
    if (why) return why;
  }
  return null;
};
/** an answer every few frames, having moved on */
const fine = (p: Pulse) => (i: number) => {
  p.drew();
  if (i % 3 === 0) p.answered(false, 0.4);
};

it('lets a ride be that goes well', () => {
  const p = new Pulse();
  expect(ride(p, 5000, fine(p))).toBeNull();
});

it('notices when every frame breaks off, but not when one does', () => {
  const p = new Pulse();
  expect(ride(p, 300, (i) => (i % 5 ? p.drew() : p.broke(new Error('once'))))).toBeNull();
  expect(ride(p, 300, () => p.broke(new Error('null is not an object')))).toMatch('null is not an object');
});

it('notices when the graphics card turns down frame after frame, but not a few things at the start', () => {
  const p = new Pulse();
  expect(ride(p, 600, (i, now) => (fine(p)(i), i < 60 && p.complained('no such shader', now)))).toBeNull();
  expect(ride(p, 600, (i, now) => (fine(p)(i), p.complained('Invalid buffer', now)), 60_000)).toMatch('Invalid buffer');
});

it('notices when nothing comes back any more, unless nothing ever did', () => {
  const p = new Pulse();
  expect(ride(p, 2000, () => p.drew())).toBeNull();
  p.answered(false, 0.4);
  expect(ride(p, 2000, () => p.drew())).toMatch('nothing came back');
});

it('notices when the same comes back however far you ride, but not while you stand still', () => {
  const p = new Pulse();
  expect(ride(p, 2000, () => (p.drew(), p.answered(true, 0)))).toBeNull();
  expect(ride(p, 2000, () => (p.drew(), p.answered(true, 0.4)))).toMatch('the same picture');
});
