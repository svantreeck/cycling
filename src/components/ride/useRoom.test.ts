import { ROOM, screen } from '../../ride3d/screen';
import { tellRoom } from './useRoom';

const observers: { tell(): void; on: boolean }[] = [];
beforeEach(() => {
  observers.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      on = false;
      constructor(readonly tell: () => void) {
        observers.push(this);
      }
      observe() {
        this.on = true;
      }
      disconnect() {
        this.on = false;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const room = { numbers: 0.7, between: 0.8 };

it('tells the camera what the blocks leave for the rider, now and when they change size', () => {
  const blocks = { clientHeight: 800 } as HTMLElement;
  let left = room;
  tellRoom(blocks, () => left);
  expect(screen.room).toEqual(room);
  left = { numbers: 0.6, between: 0.6 };
  observers[0].tell();
  expect(screen.room).toEqual(left);
});

it("doesn't measure blocks that are hidden, or already off the page, and leaves the camera where it is", () => {
  const blocks = { clientHeight: 800 };
  const measure = vi.fn(() => room);
  const stop = tellRoom(blocks as HTMLElement, measure);
  blocks.clientHeight = 0;
  observers[0].tell();
  expect(measure).toHaveBeenCalledTimes(1);
  expect(screen.room).toEqual(room);
  stop();
  expect(observers[0].on).toBe(false);
  expect(screen.room).toBe(ROOM);
});
