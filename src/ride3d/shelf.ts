/** The book that a scene can be read from (book.ts), with as much of it as has come by the time it's needed (ahead.ts). */
import type { Settings } from '../settings';
import { chaptersOf, fetchNow, fileOf, forgetFile, isSparing, unzipped, type Chapter } from './ahead';
import { Reading, type Book } from './book';
import type { Quality } from './quality';
import { waitFor } from './steps';

/** what's in them isn't about the scenes that this device builds (Astray, book.ts), so it's to do without */
let unfit = false;
export const doWithout = () => (unfit = true);

/** The one for that sky and level of graphics, if there is one. */
export function bookFor(sky: Settings['sky'], quality: Quality, gently?: () => boolean): Book | undefined {
  const all = chaptersOf(sky, quality);
  return all.length && !unfit && !isSparing() ? bookOf(all, gently) : undefined;
}

/** a chapter that's nearly here is worth waiting for, however little there is in it (ms) */
const A_MOMENT = 300;

/**
 * A book with those chapters. The scene waits for one as long as it would take to work out, and if it still isn't there, does
 * without. While nobody waits for the scene (`gently`) there's no hurry.
 */
export function bookOf(all: Chapter[], gently?: () => boolean): Book {
  const read = new Set<string>();
  void fetchNow(all, (c) => !read.has(c.name));
  /** has one taken longer to come than it was worth? Then so would the next, so only those that are here already are read */
  let slow = false;
  return {
    *open(name) {
      const chapter = all.find((c) => c.name === name);
      if (!chapter) return undefined;
      let page: Reading | undefined;
      const get = async () => {
        const file = await waitFor(fileOf(chapter), () => (slow ? 0 : Math.max(chapter.ms, A_MOMENT)), gently);
        slow ||= !file;
        if (!file) return;
        page = new Reading(name, new Uint8Array(await unzipped(file).arrayBuffer()));
        read.add(name);
        forgetFile(chapter);
      };
      yield get().catch((e) => console.warn(`The scene does without ${name}`, e));
      return page;
    },
  };
}
