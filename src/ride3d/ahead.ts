/**
 * What a ride needs can take a device half a minute to work out, the first time. Much of that is the same everywhere, so it
 * was worked out when the app was built (bake.ts), and is fetched while the rider is still on another page: what will be asked
 * of the graphics card, which is told to get on with it, and the chapters of the book that the scene is read from (book.ts).
 * Whatever hasn't come by the time they ride, or isn't ready, the scene waits for or works out itself. In development
 * there's none of this: it would soon be out of date.
 */
import { isIOS } from '../device';
import type { Settings } from '../settings';
import { openCard } from './card';
import type { Ways } from './known';
import { levelFor, type Quality } from './quality';
import { quiet } from './quiet';

/** where the lists for the graphics card are, by what they're called */
const LISTS: Record<string, string | undefined> = import.meta.env.PROD ? import.meta.glob<string>('/baked/ways-*.bin', { query: '?url&no-inline', import: 'default', eager: true }) : {};
/** and the chapters, which are named after what's in them: books share those that are alike */
const CHAPTERS: Record<string, string> = import.meta.env.PROD ? import.meta.glob<string>('/baked/chapter-*.bin', { query: '?url&no-inline', import: 'default', eager: true }) : {};
/** what each book has, in the order it's read in: a name, the file, how large that is (bytes), and how long it took to work out (ms) */
type Books = Record<string, [name: string, file: string, bytes: number, ms: number][]>;
const [BOOKS = {}] = import.meta.env.PROD ? Object.values(import.meta.glob<Books>('/baked/books.json', { import: 'default', eager: true })) : [];

export interface Chapter {
  name: string;
  url: string;
  bytes: number;
  ms: number;
}
/** What there is of the book for that sky and level of graphics. */
export const chaptersOf = (sky: Settings['sky'], quality: Quality): Chapter[] => (BOOKS[`${sky} ${quality}`] ?? []).map(([name, file, bytes, ms]) => ({ name, url: CHAPTERS[`/baked/${file}`], bytes, ms }));

/** the browser keeps them as well, and what's in a file never changes */
async function fetchFile(url: string) {
  const got = await fetch(url, { cache: 'force-cache' });
  if (!got.ok) throw new Error(`${url} isn't there: ${got.status}`);
  return got.blob();
}
/** chapters that have come, or are on their way, still zipped */
const files = new Map<string, Promise<Blob>>();
/** A chapter's file: it's only fetched if nobody has asked for it yet. */
export function fileOf({ url }: Chapter) {
  let file = files.get(url);
  if (!file) {
    files.set(url, (file = fetchFile(url)));
    // it may be there the next time
    file.catch(() => files.delete(url));
  }
  return file;
}
/** It's been read, and needn't be kept here any more. */
export const forgetFile = ({ url }: Chapter) => files.delete(url);

export const unzipped = (file: Blob) => new Response(file.stream().pipeThrough(new DecompressionStream('gzip')));

/** so many are fetched at a time */
const TOGETHER = 3;
/** Fetch these chapters, in that order: those that are still `wanted` once it's their turn. */
async function fetchAll(all: Chapter[], wanted: (c: Chapter) => boolean) {
  // of another sky's, or level's
  for (const url of files.keys()) if (all.every((c) => c.url !== url)) files.delete(url);
  const next = all.values();
  const some = async () => {
    for (const chapter of next) if (wanted(chapter)) await fileOf(chapter).catch(() => {});
  };
  await Promise.all(Array.from({ length: TOGETHER }, some));
}
/** what scenes have asked for since the page was opened, which nobody else needs to see to */
const asked = new Set<string>();
/** Fetch the book for a scene that has begun, in the order it's read in. */
export function fetchNow(all: Chapter[], wanted: (c: Chapter) => boolean) {
  for (const { url } of all) asked.add(url);
  return fetchAll(all, wanted);
}
/** Fetch it for one that's yet to come, until it's `stopped`: first the chapters that save the most for how large they are. */
export const fetchSoon = (all: Chapter[], stopped: () => boolean) => fetchAll([...all].sort((a, b) => b.ms / b.bytes - a.ms / a.bytes), ({ url }) => !stopped() && !asked.has(url));

/** Does the rider want as little fetched as can be? Then the device works it all out. */
export const isSparing = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

/** the lists that a card has been through */
const through = new WeakMap<object, Set<string>>();
/** Have the graphics card work out what's in one of those lists: that's done once it has all that's always needed. */
async function workOut(what: string, stopped?: () => boolean, atOnce?: () => number | undefined) {
  const list = LISTS[`/baked/ways-${what}.bin`];
  if (!list) return;
  const { known } = await openCard();
  const had = through.get(known) ?? new Set();
  if (had.has(what)) return;
  const text = await unzipped(await fetchFile(list)).text();
  if (stopped?.()) return;
  // all it says is the same everywhere, but for how a canvas likes its colors
  const ways = JSON.parse(text.replaceAll('bgra8unorm', navigator.gpu.getPreferredCanvasFormat())) as Ways;
  const { others } = await known.ahead(ways, stopped, atOnce, () => quiet(() => !!atOnce?.()));
  void others.then(() => !stopped?.() && through.set(known, had.add(what)));
}

let pictures: Promise<void> | undefined;
/** Get ready for the pictures of riders (portrait.ts). There's one on the first page already, so this is the first thing to do. */
export const readyForPictures = () => (pictures ??= workOut('pictures', undefined, () => Infinity).catch(() => {}));

const forRide = (sky: Settings['sky'], quality: Quality) => `${isIOS() ? 'ios' : 'other'}-${sky}-${quality}`;
/** so many at a time for a scene that's being built meanwhile: with more, the building itself takes longer */
const MEANWHILE = 8;
/** Have the graphics card get on with what a scene will ask of it that isn't there yet. `gently`: is nobody waiting for it? */
export const shadersNow = (sky: Settings['sky'], quality: Quality, gently = () => false) => workOut(forRide(sky, quality), undefined, () => (gently() ? undefined : MEANWHILE)).catch(() => {});

/** Get ready for a ride with that sky and those graphics, until it's `stopped`. */
export async function getReady({ sky, graphics }: Pick<Settings, 'sky' | 'graphics'>, stopped: () => boolean) {
  const quality = levelFor(graphics);
  // one after the other: there are twenty times as many for a ride
  const shaders = readyForPictures().then(() => (stopped() ? undefined : workOut(forRide(sky, quality), stopped)));
  await Promise.all([shaders, !isSparing() && fetchSoon(chaptersOf(sky, quality), stopped)]);
}
