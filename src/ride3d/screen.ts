/**
 * What the 3D view and the blocks over it tell each other, frame by frame and without React in between. It's in a file of
 * its own because the blocks are there before three.js is.
 */

/** What a screen leaves for the rider: places on it go from its top (0) to its bottom (1). */
export interface Room {
  /** where the numbers at its bottom begin */
  numbers: number;
  /** how low the rider may come between those over a junction: no lower than that where they fill the width */
  between: number;
}
/** an iPad's, held sideways */
export const ROOM: Room = { numbers: 0.78, between: 0.85 };

export const screen = {
  /** measured by the blocks */
  room: ROOM,
  /** Puts the pacer's tag over a spot so far across and down the screen (0…1): their head, or yours if they aren't in view (`seen`). Set by the tag, while there is one. */
  tag: null as ((x: number, y: number, seen: boolean) => void) | null,
  /** The camera goes round the rider, who's resting, or it's back. Set by the blocks, which then step aside. */
  round: null as ((on: boolean) => void) | null,
};
