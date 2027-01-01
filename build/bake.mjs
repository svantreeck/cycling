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
import { table, tooMuch, worst } from '../src/ride3d/budget.ts';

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
  // those with the most to do come first
  const kinds = ['dusk', 'day'].flatMap((sky) => ['ultra', 'medium', 'low'].map((quality) => ({ sky, quality })));
  const books = {};
  const counted = { ultra: [], medium: [], low: [] };
  const again = {};
  const waitedFor = [];
  // each takes a processor and two gigabytes, but for the pictures
  const next = [...kinds, 'pictures'].values();
  const some = async () => {
    for (const what of next) {
      await new Promise((done, failed) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: what });
        worker.on('message', ({ chapters, costs, still, late = [] }) => {
          books[`${what.sky} ${what.quality}`] = chapters;
          counted[what.quality].push(...costs);
          if (still) again[what.quality] = still;
          waitedFor.push(...late.map((line) => `${what.quality}: ${line}`));
        });
        worker.on('error', failed);
        worker.on('exit', (code) => (code ? failed(new Error(`${JSON.stringify(what)} stopped with ${code}`)) : done()));
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, some));
  await writeFile(new URL('books.json', to), JSON.stringify(books));
  console.log(`worked out ${kinds.length} scenes in ${((performance.now() - started) / 1000).toFixed(1)} s`);

  const costs = Object.fromEntries(Object.entries(counted).map(([quality, all]) => [quality, worst(all)]));
  console.log(`\nwhat a ride costs at the most, and what it may (src/ride3d/budget.ts), and where that is:\n${table(costs, 'built with the book, against without', again)}\n`);
  const wrong = {
    'A ride costs more than it may. See src/ride3d/budget.ts for what to do.': tooMuch(costs),
    "A ride asks the graphics card for what isn't on the list that it goes through on Home, so a rider waits for it. Have that drawn in `waysOf` as well (src/ride3d/bake.ts). If it's told the same in another order, that goes by what was drawn first (src/ride3d/texts.ts).": waitedFor,
  };
  for (const [what, lines] of Object.entries(wrong)) {
    if (!lines.length) continue;
    console.error(`${what}\n${lines.map((line) => `  ${line}\n`).join('')}`);
    process.exitCode = 1;
  }
}

const writeWays = async (name, ways) => writeFile(new URL(`ways-${name}.bin`, to), await zipped(JSON.stringify(ways)));

/** in a thread of its own, as there's one page and one graphics card to a thread */
async function one(kind) {
  const { bookOf, rideAll, shadersOf, waysOf, waysOfPictures } = await import(new URL('bake.mjs', bundled));
  if (kind === 'pictures') return writeWays(kind, await waysOfPictures());
  const { chapters: book, ms } = await bookOf(kind);
  const costs = [];
  const lists = {};
  for (const [device, userAgent] of Object.entries(DEVICES)) {
    const ways = (lists[device] = await waysOf(kind, book, userAgent));
    costs.push(shadersOf(ways, `${device} ${kind.sky}`));
    await writeWays(`${device}-${kind.sky}-${kind.quality}`, ways);
  }
  // by day there's less on the card, as no lamps are lit, and as much to draw, give or take 3%
  const ride = kind.sky === 'dusk' ? await rideAll(kind, book, lists.ios) : undefined;
  if (ride) costs.push(ride.costs);
  const chapters = await Promise.all(
    book.map(async ({ name, bytes, ms }) => {
      // those that are the same in several books are one file
      const file = `chapter-${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.bin`;
      const zip = await zipped(bytes);
      await writeFile(new URL(file, to), zip);
      return [name, file, zip.length, Math.round(ms)];
    }),
  );
  const sizes = chapters.map(([name, , bytes]) => [name, bytes / 1e6]);
  costs.push({ download: { n: sizes.reduce((sum, [, mb]) => sum + mb, 0), at: kind.sky, of: Object.fromEntries(sizes) } });
  parentPort.postMessage({ chapters, costs, still: ride && stillTakes(ride, ms), late: ride?.late });
}

/** What a device works out itself though it has the book, as a share of working out all of it. It's by the clock, so it's never the same twice. */
function stillTakes({ ms, parts }, all) {
  const share = (part) => `${((100 * part) / all).toFixed()}%`;
  const longest = parts.sort(([, a], [, b]) => b - a).slice(0, 3);
  return `${share(ms)}: ${longest.map(([name, part]) => `${name} ${share(part)}`).join(', ')}`;
}

await (isMainThread ? all() : one(workerData));
