import { useLosses } from '../losses';
import { drop, keepers, openCard } from './card';
import { pretend } from './pretend';

/** a graphics card that can be taken away */
function breakable() {
  let lose = (_: Partial<GPUDeviceLostInfo>) => {};
  const device = { lost: new Promise((then) => (lose = then as never)) };
  const adapter = { features: new Set(), requestDevice: vi.fn(async () => device) };
  (navigator.gpu as unknown as { requestAdapter: unknown }).requestAdapter = async () => adapter;
  return { device, lose, asked: adapter.requestDevice };
}

it('is one connection for all who draw, until the graphics card is gone', () =>
  pretend(async () => {
    const first = breakable();
    const [a, b] = await Promise.all([openCard(), openCard()]);
    expect(a).toBe(b);
    expect(first.asked).toHaveBeenCalledOnce();
    const heard = vi.fn();
    a.hear.add(heard);
    // three.js would wait for that itself, and be kept for as long
    expect(a.device.lost).not.toBe(a.device.lost);
    first.lose({ reason: 'destroyed' });
    await vi.waitFor(() => expect(heard).toHaveBeenCalledOnce());
    breakable();
    const next = await openCard();
    expect(next).not.toBe(a);
    // that one's gone already
    drop(a.device);
    expect(await openCard()).toBe(next);
    drop(next.device);
    expect(await openCard()).not.toBe(next);
  }));

it('has whoever kept something give that up when it is gone, and all pictures start over once there is another', () =>
  pretend(async () => {
    vi.useFakeTimers();
    try {
      Object.assign(document, { hidden: false, addEventListener() {}, removeEventListener() {} });
      drop((await openCard()).device);
      const first = breakable();
      const card = await openCard();
      const order: string[] = [];
      const kept = () => void order.push('kept');
      keepers.add(kept);
      card.hear.add(() => order.push('drawn'));
      const had = useLosses.getState();
      first.lose({ reason: 'unknown' });
      await vi.advanceTimersByTimeAsync(0);
      // before anyone starts again with it
      expect(order).toEqual(['kept', 'drawn']);
      expect(useLosses.getState()).toBe(had);
      await vi.advanceTimersByTimeAsync(2000);
      expect(useLosses.getState()).toBe(had + 1);
      keepers.delete(kept);
    } finally {
      vi.useRealTimers();
    }
  }));

it('is asked for again when there was none', () =>
  pretend(async () => {
    drop((await openCard()).device);
    const { gpu } = navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } };
    const { requestAdapter } = gpu;
    gpu.requestAdapter = async () => null;
    await expect(openCard()).rejects.toThrow();
    gpu.requestAdapter = requestAdapter;
    expect((await openCard()).device).toBeDefined();
  }));

describe('on a page that is never given a graphics card again, though there is one', () => {
  interface Within {
    there: boolean;
    asked: ReturnType<typeof vi.fn>;
  }
  /** as in Safari, once the process that it draws with has died; pages opened within this one are given one, or not */
  function cutOff(given: () => boolean) {
    const { gpu } = navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } };
    const { requestAdapter } = gpu;
    gpu.requestAdapter = async () => null;
    const opened: Within[] = [];
    const { createElement } = document;
    const open = () => {
      const page = { there: false, asked: vi.fn(async () => (given() ? requestAdapter() : null)) };
      return Object.assign(page, {
        style: {},
        contentWindow: { navigator: { gpu: { requestAdapter: page.asked } } },
        contentDocument: { createElement: () => Object.assign(createElement.call(document, 'canvas'), { from: page }) },
        remove: () => (page.there = false),
      });
    };
    Object.assign(document, {
      body: { append: (page: Within) => ((page.there = true), opened.push(page)) },
      adoptNode: (node: unknown) => node,
      createElement: (kind: string) => (kind === 'iframe' ? open() : createElement.call(document, kind)),
    });
    return opened;
  }
  /** a page of its own for each of these: what it once had stays with it */
  let own: typeof import('./card');
  beforeEach(async () => {
    vi.resetModules();
    own = await import('./card');
  });
  /** there was one, and it's gone */
  const lose = async () => own.drop((await own.openCard()).device);

  it('gets one through a page of its own, with canvases that are from there too', () =>
    pretend(async () => {
      const ours = document.createElement('canvas');
      expect((await own.openCard()).fits(ours)).toBe(true);
      await lose();
      const opened = cutOff(() => true);
      const card = await own.openCard();
      expect(opened.map((p) => p.there)).toEqual([true]);
      const canvas = card.canvas();
      expect(canvas).toMatchObject({ from: opened[0] });
      expect([card.fits(canvas), card.fits(ours)]).toEqual([true, false]);
      // and the next from there as well, without another
      await lose();
      expect((await own.openCard()).fits(canvas)).toBe(true);
      expect(opened).toHaveLength(1);
      // unless that has been cut off too
      opened[0].asked.mockImplementation(async () => null);
      await lose();
      const next = await own.openCard();
      expect(opened.map((p) => p.there)).toEqual([false, true]);
      expect([next.fits(canvas), next.fits(next.canvas())]).toEqual([false, true]);
    }));

  it('says whether there is one again, however many ask', () =>
    pretend(async () => {
      vi.useFakeTimers();
      try {
        await lose();
        let given = false;
        const opened = cutOff(() => given);
        Object.assign(document, { hidden: false, addEventListener() {}, removeEventListener() {} });
        const answers = [own.cardBack(), own.cardBack()];
        await vi.advanceTimersByTimeAsync(4000);
        // none so far, and nothing's left behind
        expect(opened.filter((p) => p.there)).toEqual([]);
        given = true;
        await vi.advanceTimersByTimeAsync(2000);
        expect(await Promise.all(answers)).toEqual([true, true]);
        expect(opened.filter((p) => p.there)).toHaveLength(1);
        given = false;
        opened.forEach((p) => p.asked.mockImplementation(async () => null));
        const none = own.cardBack();
        await vi.advanceTimersByTimeAsync(20_000);
        expect(await none).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    }));
});
