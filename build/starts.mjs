/**
 * Takes the pictures of the starts that Home shows: `npm run starts`. It takes a graphics card and Chrome (CHROME says
 * where that is), so it isn't part of the build, and the pictures are kept with the code. They have to be taken again when
 * something in them has changed: src/ride3d/startPictures.test.ts notices when a start, its road or its landmarks have.
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

const root = new URL('../', import.meta.url);
const to = new URL('src/assets/starts/', root);
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** what the page has sent, by file name */
const taken = new Map();
let over;
const done = new Promise((yes, no) => (over = { done: yes, failed: (why) => no(new Error(why)) }));

/** The page (src/ride3d/startPictures.ts) sends each file here, and then says that it's done. */
const receive = async (req, res) => {
  const parts = [];
  for await (const part of req) parts.push(part);
  res.end();
  const [name, body] = [req.url.slice(1), Buffer.concat(parts)];
  if (name in over) return over[name](body.toString());
  taken.set(name, body);
  console.log(`${name.padEnd(28)} ${(body.length / 1000).toFixed(0).padStart(4)} KB`);
};
const server = await createServer({
  root: root.pathname,
  logLevel: 'error',
  // the pictures are written where it watches
  server: { hmr: false, port: Number(process.env.PORT ?? 5389) },
  plugins: [{ name: 'receive-pictures', configureServer: ({ middlewares }) => void middlewares.use('/taken/', receive) }],
});
await server.listen();

const profile = await mkdtemp(join(tmpdir(), 'starts-'));
const page = new URL('start-pictures.html', server.resolvedUrls.local[0]);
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
