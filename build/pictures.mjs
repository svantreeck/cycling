/**
 * Takes the pictures that the app shows where drawing the 3D world would take too long: `npm run starts` for the starts on
 * Home, `npm run workshop` for the one behind the rider in the garage. It takes a graphics card and Chrome (CHROME says where
 * that is), so it isn't part of the build, and the pictures are kept with the code. They have to be taken again when
 * something in them has changed, which a test beside each of the pages below notices.
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

/** what takes them, and where they go */
const ALL = {
  starts: ['src/ride3d/startPictures.ts', 'src/assets/starts/'],
  workshop: ['src/ride3d/workshopPicture.ts', 'src/assets/workshop/'],
};
const which = process.argv[2];
if (!ALL[which]) throw new Error(`Which ones? ${Object.keys(ALL).join(' or ')}`);
const [by, folder] = ALL[which];

const root = new URL('../', import.meta.url);
const to = new URL(folder, root);
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** what the page has sent, by file name */
const taken = new Map();
let over;
const done = new Promise((yes, no) => (over = { done: yes, failed: (why) => no(new Error(why)) }));

/** The page sends each file here, and then says that it's done (src/ride3d/taking.ts). */
const receive = async (req, res) => {
  const parts = [];
  for await (const part of req) parts.push(part);
  res.end();
  const [name, body] = [req.url.slice(1), Buffer.concat(parts)];
  if (name in over) return over[name](body.toString());
  taken.set(name, body);
  console.log(`${name.padEnd(28)} ${(body.length / 1000).toFixed(0).padStart(4)} KB`);
};
const show = (_, res) => res.setHeader('content-type', 'text/html').end(`<!doctype html><meta charset="utf-8"><body><script type="module" src="/${by}"></script>`);
const server = await createServer({
  root: root.pathname,
  logLevel: 'error',
  // the pictures are written where it watches
  server: { hmr: false, port: Number(process.env.PORT ?? 5389) },
  plugins: [{ name: 'take-pictures', configureServer: ({ middlewares }) => void middlewares.use('/taken/', receive).use('/take', show) }],
});
await server.listen();

const profile = await mkdtemp(join(tmpdir(), 'pictures-'));
const page = new URL('take', server.resolvedUrls.local[0]);
const chrome = spawn(CHROME, ['--headless=new', '--enable-unsafe-webgpu', '--use-angle=metal', '--no-first-run', `--user-data-dir=${profile}`, page.href], { stdio: 'ignore' });
const closed = new Promise((yes) => chrome.on('close', yes));
chrome.on('error', (e) => over.failed(`Chrome didn't start: ${e.message}`));
void closed.then(() => over.failed('Chrome has closed'));
try {
  await done;
  await rm(to, { recursive: true, force: true });
  await mkdir(to, { recursive: true });
  for (const [name, body] of taken) await writeFile(new URL(name, to), body);
} finally {
  chrome.kill();
  await closed;
  await server.close();
  await rm(profile, { recursive: true, force: true });
}
