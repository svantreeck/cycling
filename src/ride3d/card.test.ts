import { drop, openCard } from './card';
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
