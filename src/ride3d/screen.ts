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

/** Where something is on the screen: its left and top edge, and how wide and tall it is, as shares of the screen's own width and height. */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** how wide the pictures of the starts are for their height */
export const PICTURE_ASPECT = 1.8;
/** where the rider goes in them, with room for wings, and for whatever glows and glitters round them */
export const RIDER_IN_PICTURE: Frame = { x: 0.49, y: 0.17, w: 0.4, h: 0.64 };

export const screen = {
  /** measured by the blocks */
  room: ROOM,
  /** where Home has the picture of the start (startPictures.ts): a ride that begins there is seen just like it at first. Set by Home as you press Start. */
  start: null as Frame | null,
  /** Puts the pacer's tag over a spot so far across and down the screen (0…1): their head, or yours if they aren't in view (`seen`). Set by the tag, while there is one. */
  tag: null as ((x: number, y: number, seen: boolean) => void) | null,
  /** The camera goes round the rider, who's resting, or it's back. Set by the blocks, which then step aside. */
  round: null as ((on: boolean) => void) | null,
};
