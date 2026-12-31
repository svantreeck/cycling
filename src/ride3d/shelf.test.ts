import { fetchSoon, type Chapter } from './ahead';
import { Writing, type Page } from './book';
import { bookOf } from './shelf';
import { breathe } from './steps';

type Answer = () => Promise<Response>;
/** a chapter's file, which only says what it's called */
async function there(name: string): Promise<[string, Answer]> {
  const page = new Writing();
  page.next('name', () => name);
  page.close();
  const zipped = await new Response(new Blob([page.bytes]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return [name, async () => new Response(zipped)];
}
const never: Answer = () => new Promise(() => {});
const nowhere: Answer = async () => new Response('', { status: 404 });

let fetched: string[];
/** the chapters of a book, by their names, with what the server has to say for each */
function serve(files: [string, Answer][], ms = 1000): Chapter[] {
  const book = Math.random();
  fetched = [];
  vi.stubGlobal('fetch', (url: string) => {
    const name = url.split('/').at(-1)!;
    fetched.push(name);
    return files.find(([n]) => n === name)![1]();
  });
  return files.map(([name]) => ({ name, url: `/${book}/${name}`, bytes: 1, ms }));
}

/** Read all of it, as a scene does: what the chapters say, and how long they were waited for at most (ms), if at all. */
async function read(all: Chapter[], gently?: () => boolean) {
  const [book, said, waits] = [bookOf(all, gently), {} as Record<string, unknown>, [] as number[]];
  const timer = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((done: () => void, ms: number) => {
    waits.push(ms);
    // whatever is on its way at all is here by then
    void (async () => {
      for (let i = 0; i < 20; i++) await breathe();
      done();
    })();
  }) as never);
  for (const { name } of all) {
    const steps = book.open(name);
    await steps.next().value;
    said[name] = (steps.next().value as Page | undefined)?.next('name', () => expect.fail('it was worked out'));
  }
  timer.mockRestore();
  return { said, waits };
}

afterEach(() => void vi.unstubAllGlobals());

describe('the book a scene is read from', () => {
  it('has the chapters that are here, and each was only fetched once', async () => {
    const all = serve(await Promise.all(['land', 'roads', 'trees', 'far'].map(there)));
    await fetchSoon(all, () => false);
    expect((await read(all)).said).toEqual({ land: 'land', roads: 'roads', trees: 'trees', far: 'far' });
    expect(fetched).toEqual(['land', 'roads', 'trees', 'far']);
  });

  it('is fetched again for the next scene, as nothing of it is kept until then', async () => {
    const all = serve(await Promise.all(['land', 'roads'].map(there)));
    await read(all);
    expect((await read(all)).said).toEqual({ land: 'land', roads: 'roads' });
    expect(fetched).toEqual(['land', 'roads', 'land', 'roads']);
  });

  it("isn't waited for longer than the scene would take to work it out, and only once", async () => {
    const { said, waits } = await read(serve([['land', never], ['roads', never], await there('trees')]));
    expect(said).toEqual({ land: undefined, roads: undefined, trees: 'trees' });
    expect(waits).toEqual([1000]);
  });

  it('has all the time it takes while nobody waits for the scene', async () => {
    let asked = 0;
    const { said, waits } = await read(serve([['land', never]]), () => ++asked < 5);
    expect(said).toEqual({ land: undefined });
    expect(waits).toEqual([100, 100, 100, 100, 1000]);
  });

  it('is given a moment, also where there is little to work out', async () => {
    expect((await read(serve([await there('path')], 4))).waits).toEqual([300]);
  });

  it("does without what isn't on the server, or isn't what it should be", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { said } = await read(serve([['land', nowhere], ['roads', async () => new Response('<html>')], await there('trees')]));
    expect(said).toEqual({ land: undefined, roads: undefined, trees: 'trees' });
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe('fetching it ahead of a ride', () => {
  const five = async () => serve(await Promise.all(['a', 'b', 'c', 'd', 'e'].map(there)));

  it('begins with what saves the most for how large it is', async () => {
    const all = await five();
    all.forEach((c, i) => (c.bytes = [5, 1, 4, 2, 3][i]));
    await fetchSoon(all, () => false);
    expect(fetched).toEqual(['b', 'd', 'e', 'c', 'a']);
  });

  it('stops when it is told to, and lets go of what belongs to another sky', async () => {
    const day = await five();
    let n = 0;
    await fetchSoon(day, () => n++ > 2);
    expect(fetched).toEqual(['a', 'b', 'c']);
    await fetchSoon([], () => false);
    await fetchSoon(day, () => false);
    expect(fetched).toEqual(['a', 'b', 'c', 'a', 'b', 'c', 'd', 'e']);
  });

  it('leaves it to the scene once one has begun', async () => {
    const all = await five();
    await read(all);
    await fetchSoon(all, () => false);
    expect(fetched).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});
