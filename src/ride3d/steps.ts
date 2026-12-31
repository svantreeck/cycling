/**
 * Work done a little at a time, so the page can draw and answer in between: a generator that stops after each piece. If it
 * says what for, it can only go on once that's there.
 */
export type Steps<T = void> = Generator<Promise<unknown> | void, T, void>;

/** Do all of it now, if there's nothing it has to wait for. */
export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** A part of something is made in one go, or in steps: do it, whichever it is. */
export function* partOf<T>(part: T | Steps<T>): Steps<T> {
  return part && typeof (part as Steps<T>).next === 'function' ? yield* part as Steps<T> : (part as T);
}

/** Something that's made once, when it's first asked for (`now`), or before that, a little at a time (`inSteps`). */
export class Once<T> {
  private made?: T;

  constructor(private make: () => Steps<T>) {}

  get now() {
    return (this.made ??= finish(this.make()));
  }
  *inSteps(): Steps {
    if (this.made) return;
    const own = yield* this.make();
    // somebody may not have waited for it
    this.made ??= own;
  }
  /** It's no good any more: next time it's made again. */
  forget() {
    this.made = undefined;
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

/** is somebody in a hurry by now? It's asked this often (ms) */
const ASK_MS = 100;
/** Wait for it: for as long as it takes while nobody is in a hurry (`gently`), and for `ms` at most from then on. */
export async function waitFor<T>(what: Promise<T>, ms: () => number, gently = () => false): Promise<T | undefined> {
  let over = false;
  const late = async () => {
    while (gently() && !over) await breathe(ASK_MS);
    if (!over) await breathe(ms());
    return undefined;
  };
  try {
    return await Promise.race([what, late()]);
  } finally {
    over = true;
  }
}

/** Do it in slices, resting between them. It's left unfinished, and undefined, once `stopped` says so. */
export async function inSlices<T>(steps: Steps<T>, stopped: () => boolean = () => false, rest: () => Promise<void> = breathe): Promise<T | undefined> {
  for (;;) {
    if (stopped()) return undefined;
    const until = performance.now() + SLICE_MS;
    do {
      const r = steps.next();
      if (r.done) return r.value;
      if (r.value) {
        await r.value;
        break;
      }
    } while (performance.now() < until);
    await rest();
  }
}
