import { SLOTS, type Gear } from '../game/look';
import { bikeGeometry, CRANK_R, TIRE_R, TOE } from './bikeGeometry';

const frames = SLOTS.frame.options.map((o) => o.id) as Gear['frame'][];

/** how much of the shoe is past the back of the front tire with that pedal forward (m): less than 0 is clear of it */
const toeOverlap = (frame: Gear['frame']) => {
  const { bb, front } = bikeGeometry(frame);
  return bb.z + CRANK_R + TOE - (front.z - TIRE_R);
};
/** the angle of a line from the ground (degrees) */
const angle = (low: { y: number; z: number }, high: { y: number; z: number }) => (Math.atan2(high.y - low.y, low.z - high.z) * 180) / Math.PI;
const headAngle = (f: Gear['frame']) => angle(bikeGeometry(f).headLow, bikeGeometry(f).headTop);
const seatAngle = (f: Gear['frame']) => angle(bikeGeometry(f).bb, bikeGeometry(f).seat);

it.each(frames)('keeps the front tire off the down tube and the head tube of the %s bike', (frame) => {
  const { bb, front, downTop, headLow } = bikeGeometry(frame);
  const along = downTop.clone().sub(bb).normalize();
  const gap = front.clone().sub(bb).cross(along).length() - TIRE_R;
  // the thickest tube's radius, and a finger's width
  expect(gap).toBeGreaterThan(0.028 + 0.01);
  expect(headLow.distanceTo(front) - TIRE_R).toBeGreaterThan(0.045);
});

it('leaves little toe overlap, and none on the cobbles bike', () => {
  for (const f of frames) expect([f, toeOverlap(f) < 0.035]).toEqual([f, true]);
  expect(toeOverlap('cobbles')).toBeLessThan(0);
});

it('makes the racy bikes steep and the relaxed ones slack', () => {
  const slackToSteep = ['cobbles', 'steel', 'road', 'climb', 'aero', 'tt', 'track'] as const;
  const rising = (xs: number[]) => xs.every((x, i) => !i || x > xs[i - 1] - 1e-6);
  expect(rising(slackToSteep.map(headAngle))).toBe(true);
  expect(rising(slackToSteep.map(seatAngle))).toBe(true);
});
