/**
 * The page's one connection to the graphics card. The ride and the small portraits (portrait.ts) both draw with it: another
 * beside it, as for a level-up in the middle of a ride, is one more than a tablet can always give. It stays when a ride is
 * over, or all that the card has worked out (known.ts) would go with it.
 */
import { useLosses } from '../losses';
import { Known } from './known';

export interface Card {
  device: GPUDevice;
  known: Known;
  /** those who want to know when it's gone, whatever the reason: Safari also says `destroyed` when it takes one away */
  hear: Set<(why: GPUDeviceLostInfo) => void>;
  /** what hears of whatever goes wrong there: that's for the ride, if there's one */
  errors: GPUDevice['onuncapturederror'];
  /** Make a canvas to draw on with it. */
  canvas(): HTMLCanvasElement;
  /** Can it draw on that one? */
  fits(canvas: object): boolean;
}
let opening: Promise<Card> | undefined;
let card: Card | undefined;

/** Those who keep something for good that goes when one is lost, as what's painted on a canvas does (losses.ts). */
export const keepers = new Set<() => void>();

/** the same as three.js would ask for */
const WANTED = { powerPreference: 'high-performance', featureLevel: 'compatibility' } as GPURequestAdapterOptions;
const askFrom = (page: HTMLIFrameElement | undefined) => (page?.contentWindow ?? globalThis).navigator.gpu.requestAdapter(WANTED).catch(() => null);

/**
 * An empty page within this one that nobody sees, if it took that to get a card. Safari draws in a process of its own, which
 * an iPad ends when it's short of memory. There's another right away, but not for the pages that were open: whatever they ask
 * for from then on, they're told there's no graphics card. A page that's opened later does get one, and so does this.
 */
let within: HTMLIFrameElement | undefined;
/** those made there. A card only fits canvases that come from the same page as itself: with any other, Safari's whole tab crashes */
const madeIn = new WeakMap<object, HTMLIFrameElement>();
/** there has been a card, so there should be one again */
let had = false;

async function find() {
  const adapter = await askFrom(within);
  if (adapter || !had) return { adapter, page: within };
  const page = document.createElement('iframe');
  page.style.cssText = 'position: absolute; width: 0; height: 0; border: 0; visibility: hidden';
  document.body.append(page);
  const another = await askFrom(page);
  if (!another) page.remove();
  else {
    within?.remove();
    within = page;
  }
  return { adapter: another, page };
}
let finding: ReturnType<typeof find> | undefined;
/** Ask for one: several may do that at a time. */
const ask = () => (finding ??= find().finally(() => (finding = undefined)));

async function connect(): Promise<Card> {
  const { adapter, page } = await ask();
  if (!adapter) throw new Error("There's no graphics card for WebGPU");
  const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features] as GPUFeatureName[] });
  had = true;
  const own: Card = {
    device,
    known: new Known(device),
    hear: new Set(),
    errors: null,
    canvas() {
      const made = (page?.contentDocument ?? document).createElement('canvas');
      if (!page) return made;
      madeIn.set(made, page);
      // it belongs to where it was when it was first asked for this
      made.getContext('webgpu');
      return document.adoptNode(made);
    },
    fits: (canvas) => madeIn.get(canvas) === page,
  };
  void device.lost.then((why) => {
    drop(device);
    for (const then of [...keepers, ...own.hear]) then(why);
    void cardBack().then(
      (there) => there && useLosses.setState((n) => n + 1),
      () => {},
    );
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

/** The browser takes a moment to get it back, and longer if it's lost again soon: ask this often (ms), so many times. */
const ASK_MS = 1500;
const TRIES = 7;
const whenShown = () =>
  new Promise<void>((shown) => {
    const look = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', look);
      shown();
    };
    document.addEventListener('visibilitychange', look);
    look();
  });
/** Once it was lost, and somebody is looking: is there one again? */
export async function cardBack() {
  await whenShown();
  for (let i = 0; i < TRIES; i++) {
    await new Promise((done) => setTimeout(done, ASK_MS));
    if (card || (await ask()).adapter) return true;
  }
  return false;
}

/** Nobody is to draw with this one any more. */
export function drop(device: GPUDevice | undefined) {
  if (!device || card?.device !== device) return;
  opening = card = undefined;
}
