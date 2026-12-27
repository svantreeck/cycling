/**
 * The ride's connection to the graphics card, for the small portraits (portrait.ts) to draw with too. One of their own
 * beside it, as for a level-up in the middle of a ride, is one more than a tablet can always give.
 */
let card: GPUDevice | undefined;
let told = () => {};

/** `then` is called when there's a connection to share, or it's gone. */
export const whenShared = (then: () => void) => void (told = then);
export const sharedCard = () => card;

export function shareCard(device: GPUDevice) {
  card = device;
  told();
}

/** It's gone, or about to be: whoever draws with it must stop. */
export function takeBack(device: GPUDevice | undefined) {
  if (!device || card !== device) return;
  card = undefined;
  told();
}
