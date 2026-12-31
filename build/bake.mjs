/**
 * What riders' devices needn't work out for themselves: `npm run build` makes it first, for the app to fetch
 * (src/ride3d/ahead.ts). It's a list of every way to draw that a ride asks of the graphics card, for each kind of
 * device, sky and level of graphics. The code for that is the app's own (src/ride3d/bake.ts), bundled to run in Node.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { isMainThread, Worker, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const root = new URL('../', import.meta.url);
const to = new URL('baked/', root);
const bundled = new URL('node_modules/.bake/', root);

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
  const kinds = ['ios', 'other'].flatMap((device) => ['day', 'dusk'].flatMap((sky) => ['ultra', 'medium', 'low'].map((quality) => ({ device, sky, quality }))));
  // each takes a processor and a gigabyte
  const next = kinds.values();
  const some = async () => {
    for (const workerData of next) {
      await new Promise((done, failed) => {
        const worker = new Worker(new URL(import.meta.url), { workerData });
        worker.on('error', failed);
        worker.on('exit', (code) => (code ? failed(new Error(`${JSON.stringify(workerData)} stopped with ${code}`)) : done()));
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, some));
  console.log(`made ${kinds.length} lists of shaders in ${((performance.now() - started) / 1000).toFixed(1)} s`);
}

/** in a thread of its own, as there's one page and one graphics card to a thread */
async function one({ device, sky, quality }) {
  const { waysOf } = await import(new URL('bake.mjs', bundled));
  const ways = await waysOf(sky, quality, device === 'ios' ? 'iPhone' : '');
  await writeFile(new URL(`ways-${device}-${sky}-${quality}.bin`, to), gzipSync(JSON.stringify(ways), { level: 9 }));
}

await (isMainThread ? all() : one(workerData));
