import { useEffect, type RefObject } from 'react';
import { ROOM, screen, type Room } from '../../ride3d/screen';

type Measure = (blocks: HTMLElement) => Room;

/** Tells the camera what the blocks over the 3D view leave for the rider, now and whenever the screen changes size or `when` does: they belong right above those at the bottom. */
export function useRoom(blocks: RefObject<HTMLElement | null>, measure: Measure, when?: unknown) {
  useEffect(() => tellRoom(blocks.current!, measure), [blocks, measure, when]);
}

/** The same without React, until it's called off. */
export function tellRoom(blocks: HTMLElement, measure: Measure) {
  const tell = () => {
    // hidden or taken off the page they have no size, which may be told before it's called off
    if (blocks.clientHeight) screen.room = measure(blocks);
  };
  const ro = new ResizeObserver(tell);
  ro.observe(blocks);
  tell();
  return () => {
    ro.disconnect();
    screen.room = ROOM;
  };
}
