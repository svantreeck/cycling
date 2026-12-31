/** What draws the riders in the menus and popups. It brings three.js with it. */
export const openPortraits = () => import('./ride3d/portrait');

/** Have the graphics card work out how to draw them, which takes longer than all else: long before three.js is there to ask. */
export const getReadyForPortraits = () => import('./ride3d/ahead').then((m) => m.readyForPictures());
