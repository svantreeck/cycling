/**
 * The page's one connection to the graphics card. The ride and the small portraits (portrait.ts) both draw with it: another
 * beside it, as for a level-up in the middle of a ride, is one more than a tablet can always give. It stays when a ride is
 * over, or all that the card has worked out (known.ts) would go with it.
 */
import { Known } from './known';

export interface Card {
  device: GPUDevice;
  known: Known;
  /** those who want to know when it's gone, whatever the reason: Safari also says `destroyed` when it takes one away */
  hear: Set<(why: GPUDeviceLostInfo) => void>;
  /** what hears of whatever goes wrong there: that's for the ride, if there's one */
  errors: GPUDevice['onuncapturederror'];
}
let opening: Promise<Card> | undefined;
let card: Card | undefined;

async function connect(): Promise<Card> {
  // the same as three.js would ask for
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance', featureLevel: 'compatibility' } as GPURequestAdapterOptions);
  if (!adapter) throw new Error("There's no graphics card for WebGPU");
  const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features] as GPUFeatureName[] });
  const own: Card = { device, known: new Known(device), hear: new Set(), errors: null };
  void device.lost.then((why) => {
    drop(device);
    for (const then of own.hear) then(why);
  });
  // three.js waits for that as well, with no way to stop it, and all it drew with would be kept as long as this is
  Object.defineProperty(device, 'lost', { get: () => new Promise(() => {}) });
  return own;
}

/** Get hold of it: a new one if there's none yet, or it's gone. */
export function openCard(): Promise<Card> {
  const own = (opening ??= connect());
  own.then(
    (c) => opening === own && (card = c),
    () => opening === own && (opening = undefined),
  );
  return own;
}

/** Nobody is to draw with this one any more. */
export function drop(device: GPUDevice | undefined) {
  if (!device || card?.device !== device) return;
  opening = card = undefined;
}
