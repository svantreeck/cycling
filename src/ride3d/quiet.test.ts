import { pretend, refresh } from './pretend';
import { breathe } from './steps';

it('waits until the rider has left the page alone for a while, and whoever goes first is done', () =>
  pretend(async () => {
    const page = new EventTarget();
    vi.stubGlobal('window', page);
    vi.useFakeTimers({ toFake: ['performance'] });
    onTestFinished(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });
    vi.resetModules();
    const { goesFirst, quiet } = await import('./quiet');
    const time = vi.fn();
    const ask = () => void quiet().then(time);
    const next = async (ms = 16) => {
      vi.advanceTimersByTime(ms);
      refresh();
      await breathe();
      await breathe();
    };
    ask();
    await breathe();
    // what's on the page is shown first
    expect(time).not.toHaveBeenCalled();
    await next();
    expect(time).toHaveBeenCalledTimes(1);

    page.dispatchEvent(new Event('pointerdown'));
    ask();
    await next(300);
    page.dispatchEvent(new Event('scroll'));
    await next(300);
    expect(time).toHaveBeenCalledTimes(1);
    await next(300);
    expect(time).toHaveBeenCalledTimes(2);

    let busy = true;
    goesFirst(() => busy);
    ask();
    await next();
    expect(time).toHaveBeenCalledTimes(2);
    busy = false;
    await next();
    expect(time).toHaveBeenCalledTimes(3);
  }));
