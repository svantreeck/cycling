/**
 * Work done a little at a time, so the page can draw and answer in between: a generator that stops after each piece.
 */
export type Steps<T = void> = Generator<void, T, void>;

/** Do all of it now. */
export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** work this long at a time (ms): a frame's worth, less what the page needs of it */
const SLICE_MS = 12;

/** Let the page draw and answer, for at least `ms`. */
export const breathe = (ms = 0) =>
  new Promise<void>((done) => {
    if (ms) return void setTimeout(done, ms);
    // unlike a timer's, a message's turn comes at once, and in a hidden tab too
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(0);
  });

/** Do it in slices, resting between them. It's left unfinished, and undefined, once `stopped` says so. */
export async function inSlices<T>(steps: Steps<T>, stopped: () => boolean = () => false): Promise<T | undefined> {
  for (;;) {
    const until = performance.now() + SLICE_MS;
    do {
      const r = steps.next();
      if (r.done) return r.value;
    } while (performance.now() < until);
    await breathe();
    if (stopped()) return undefined;
  }
}
