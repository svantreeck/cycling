import { useEffect, useRef, type RefObject } from 'react';
import { ROOM, screen, type Room } from '../../ride3d/screen';

/** Tells the camera what the blocks over the 3D view leave for the rider, now and whenever the screen changes size or `when` does: they belong right above those at the bottom. */
export function useRoom(root: RefObject<HTMLElement | null>, measure: () => Room | null, when?: unknown) {
  const latest = useRef(measure);
  latest.current = measure;
  useEffect(() => {
    const set = () => {
      const room = latest.current();
      if (room) screen.room = room;
    };
    const ro = new ResizeObserver(set);
    ro.observe(root.current!);
    set();
    return () => {
      ro.disconnect();
      screen.room = ROOM;
    };
  }, [root, when]);
}
