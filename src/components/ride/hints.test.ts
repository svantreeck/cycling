import { Hints, needOf, type Riding } from './hints';

/** riding along at 90 rpm in the 13th of 24 gears */
const easy: Riding = { rpm: 90, watts: 190, ftp: 230, gear: 13, most: 24, target: null, since: 0, everyStep: false };
const erg: Riding = { ...easy, gear: null, target: 200, watts: 200, since: 60, everyStep: true };

describe('what would help', () => {
  it('is another gear when the legs go too slowly or too fast', () => {
    expect(needOf(easy, null)).toBeNull();
    expect(needOf({ ...easy, rpm: 65 }, null)).toBe('smaller');
    expect(needOf({ ...easy, rpm: 116 }, null)).toBe('bigger');
    // until they're clearly fine again
    expect([74, 77].map((rpm) => needOf({ ...easy, rpm }, 'smaller'))).toEqual(['smaller', null]);
    expect([74, 101].map((rpm) => needOf({ ...easy, rpm }, null))).toEqual([null, null]);
    expect([101, 98].map((rpm) => needOf({ ...easy, rpm }, 'bigger'))).toEqual(['bigger', null]);
  });

  it('is nothing when there is no such gear, no Click, no cadence, or someone just rolls along', () => {
    expect(needOf({ ...easy, rpm: 65, gear: 1 }, null)).toBeNull();
    expect(needOf({ ...easy, rpm: 116, gear: 24 }, null)).toBeNull();
    expect(needOf({ ...easy, rpm: 65, gear: null }, null)).toBeNull();
    expect(needOf({ ...easy, rpm: null }, null)).toBeNull();
    expect(needOf({ ...easy, rpm: 65, watts: 70 }, null)).toBeNull();
    expect(needOf({ ...easy, rpm: 20 }, null)).toBeNull();
  });

  it('is fewer watts when the trainer holds more than the legs can turn', () => {
    expect(needOf(erg, null)).toBeNull();
    expect(needOf({ ...erg, rpm: 55 }, null)).toBe('less');
    expect(needOf({ ...erg, watts: 170 }, null)).toBe('less');
    // not in the first seconds of a step, nor while someone isn't pedaling
    expect(needOf({ ...erg, rpm: 55, since: 5 }, null)).toBeNull();
    expect(needOf({ ...erg, rpm: 0, watts: 0 }, null)).toBeNull();
    // and in ERG the gears make no difference
    expect(needOf({ ...erg, rpm: 116 }, null)).toBeNull();
  });
});

describe('when it is said', () => {
  const heavy = { ...easy, rpm: 65 };

  it('is only once it has gone on for a while, and until it is over', () => {
    const h = new Hints(5);
    expect(h.update(heavy, 0)).toBeNull();
    expect(h.update(heavy, 2900)).toBeNull();
    expect(h.update(heavy, 3000)).toEqual({ press: 'down', say: 'Shift down', why: '65 rpm is heavy going' });
    // the number doesn't run about
    expect(h.update({ ...heavy, rpm: 68 }, 4000)?.why).toBe('65 rpm is heavy going');
    expect(h.update(easy, 5000)).toBeNull();
    // one slow moment isn't enough
    expect(h.update(heavy, 6000)).toBeNull();
    expect(h.update(easy, 7000)).toBeNull();
    expect(h.update(heavy, 9500)).toBeNull();
  });

  it('stops after a while, and then leaves the rider alone for two minutes', () => {
    const h = new Hints(5);
    h.update(heavy, 0);
    h.update(heavy, 3000);
    expect(h.update(heavy, 15_000)).not.toBeNull();
    expect(h.update(heavy, 15_100)).toBeNull();
    expect(h.update(heavy, 100_000)).toBeNull();
    // and says so once more if it's still so
    expect(h.update(heavy, 136_000)).not.toBeNull();
    expect(h.update(heavy, 148_000)).not.toBeNull();
    expect(h.update(heavy, 148_100)).toBeNull();
  });

  it('starts afresh after a press', () => {
    const h = new Hints(5);
    h.update(heavy, 0);
    expect(h.update(heavy, 3000)).not.toBeNull();
    h.hush();
    expect(h.update({ ...heavy, gear: 12 }, 3100)).toBeNull();
    expect(h.update({ ...heavy, gear: 12 }, 6100)).not.toBeNull();
  });

  it('says what the button does with the watts', () => {
    const say = (r: Riding) => {
      const h = new Hints(5);
      h.update(r, 0);
      return h.update(r, 3000);
    };
    expect(say({ ...erg, rpm: 55 })).toEqual({ press: 'down', say: 'Too much?', why: 'Take 5 W off every step' });
    expect(say({ ...erg, rpm: 55, everyStep: false })?.why).toBe('Take 5 W off');
    expect(say({ ...easy, rpm: 116.4 })).toEqual({ press: 'up', say: 'Shift up', why: '116 rpm is spinning out' });
  });
});
