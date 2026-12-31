/**
 * How often the page has lost its graphics card and been given one again (ride3d/card.ts). Whatever was on a canvas is gone
 * then, even if it's only a copy: Safari keeps all of them where it draws. So what shows a picture has this as its `key`, and
 * starts over with a canvas of its own.
 */
import { create } from 'zustand';

export const useLosses = create(() => 0);
