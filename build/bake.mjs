/**
 * What riders' devices needn't work out for themselves: `npm run build` makes it first, for the app to fetch
 * (src/ride3d/ahead.ts). For each sky and level of graphics that's the book of the world (src/ride3d/book.ts), and for each
 * kind of device a list of every way to draw that a ride asks of the graphics card. The code for that is the app's own
 * (src/ride3d/bake.ts), bundled to run in Node.
 */
import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { promisify } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import * as zlib from 'node:zlib';
import { build } from 'vite';

const root = new URL('../', import.meta.url);
const to = new URL('baked/', root);
const bundled = new URL('node_modules/.bake/', root);
const DEVICES = { ios: 'iPhone', other: '' };
const zipped = (what) => promisify(zlib.gzip)(what, { level: 9 });

async function all() {
  const started = performance.now();
  await Promise.all([to, bundled].map((folder) => rm(folder, { recursive: true, force: true })));
  await mkdir(to);
  await build({
    root: root.pathname,
    configFile: false,
    logLevel: 'error',
    ssr: { noExternal: true },
    build: { ssr: 'src/ride3d/bake.ts', target: 'node24', minify: false, outDir: bundled.pathname, rolldownOptions: { output: { entryFileNames: 'bake.mjs' } } },
  });
  const kinds = ['ultra', 'medium', 'low'].flatMap((quality) => ['day', 'dusk'].map((sky) => ({ sky, quality })));
  const books = {};
  const rooms = [];
  // each takes a processor and two gigabytes, but for the pictures
  const next = [...kinds, 'pictures'].values();
  const some = async () => {
    for (const what of next) {
      await new Promise((done, failed) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: what });
        worker.on('message', ({ chapters, room }) => {
          books[`${what.sky} ${what.quality}`] = chapters;
          rooms.push(room);
        });
        worker.on('error', failed);
        worker.on('exit', (code) => (code ? failed(new Error(`${JSON.stringify(what)} stopped with ${code}`)) : done()));
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, some));
  await writeFile(new URL('books.json', to), JSON.stringify(books));
  const largest = Math.max(...Object.values(books).map((chapters) => chapters.reduce((sum, [, , bytes]) => sum + bytes, 0)));
  console.log(`worked out ${kinds.length} scenes in ${((performance.now() - started) / 1000).toFixed(1)} s: up to ${(largest / 1e6).toFixed(1)} MB each, and up to ${Math.max(...rooms).toFixed()} MB on a graphics card`);
}

const writeWays = async (name, ways) => writeFile(new URL(`ways-${name}.bin`, to), await zipped(JSON.stringify(ways)));

/** in a thread of its own, as there's one page and one graphics card to a thread */
async function one(kind) {
  const { bookOf, roomFor, waysOf, waysOfPictures } = await import(new URL('bake.mjs', bundled));
  if (kind === 'pictures') return writeWays(kind, await waysOfPictures());
  const book = await bookOf(kind);
  for (const [device, userAgent] of Object.entries(DEVICES)) await writeWays(`${device}-${kind.sky}-${kind.quality}`, await waysOf(kind, book, userAgent));
  // by day it's less, as no lamps are lit
  const room = kind.sky === 'dusk' ? await roomFor(kind, book) : 0;
  const chapters = book.map(async ({ name, bytes, ms }) => {
    // those that are the same in several books are one file
    const file = `chapter-${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.bin`;
    const zip = await zipped(bytes);
    await writeFile(new URL(file, to), zip);
    return [name, file, zip.length, Math.round(ms)];
  });
  parentPort.postMessage({ chapters: await Promise.all(chapters), room });
}

await (isMainThread ? all() : one(workerData));
