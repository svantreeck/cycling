/** Home comes first. Once it's there, with the rider on it, there's time for what may be wanted next. */

/** or else after this long: it may not be the first page, or its rider may not come (ms) */
const AT_MOST_MS = 6000;

let there = () => {};
export const homeThere = Promise.race([new Promise<void>((done) => (there = done)), new Promise<void>((done) => setTimeout(done, AT_MOST_MS))]);
export const tellHomeThere = () => there();
