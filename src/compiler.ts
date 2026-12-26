/**
 * Is the browser's JavaScript compiler off? Ad blockers can turn it off in Safari, and so does Lockdown Mode. Everything
 * then takes about ten times as long: building the world took an iPad Air (M1) 109 s instead of 11.
 */

const TURNS = 1_000_000;
/**
 * A turn of the loop below takes 1.2 ns on an M5 with the compiler and 12 without; on an M1, 1.8 and 28. Anything slow
 * enough to take this long with it couldn't draw the world anyway.
 */
const SLOW_NS = 8;
/** the compiler needs a moment to get to it, and the page may be busy: only when it's never quick is it off */
const TRIES = 8;
const REST_MS = 150;

/** How long a turn of a simple loop takes now (ns). */
function timeLoop() {
  const t = performance.now();
  let x = 0;
  for (let i = 0; i < TURNS; i++) x = (Math.imul(x, 31) + i) | 0;
  // always true, but it has to be worked out for that
  return x === (x | 0) ? ((performance.now() - t) * 1e6) / TURNS : 0;
}

/** Takes a second or so, most of it resting, and hardly any time if it's on. */
export async function compilerOff(time = timeLoop, restMs = REST_MS) {
  for (let i = 0; i < TRIES; i++) {
    if (time() < SLOW_NS) return false;
    await new Promise((done) => setTimeout(done, restMs));
  }
  return true;
}
