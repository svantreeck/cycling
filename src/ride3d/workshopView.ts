/**
 * The picture of the workshop behind the rider in the garage, and where the rider goes in it, in points of the design
 * (`--u`). It's taken ahead of time (workshopPicture.ts), with what the riders' own pictures are taken with (portrait.ts).
 */
export const WORKSHOP = {
  width: 1800,
  height: 860,
  /** how tall the rider's picture is in it. Its middle is in the middle of this one across, and so far up from the bottom */
  rider: 521,
  up: 337,
  /** a rider with wings has a picture this many times as large, to be as big in it as the others */
  wings: 1.15,
};
