import { vi } from 'vitest';
import { cleanSettings, DEFAULT_SETTINGS, pictureOf } from './settings';

/** what Safari says it is on a Mac, and on an iPad or iPhone that asks for a desktop site, as iPads do unless told otherwise */
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const PAD = 'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

describe('the picture', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it.each([
    ['an iPad Air', MAC, [820, 1180], 'smooth'],
    ['an iPad on its side', MAC, [1180, 820], 'smooth'],
    ['an iPad mini that says what it is', PAD, [744, 1133], 'smooth'],
    ['an iPhone', PHONE, [402, 874], 'smooth77'],
    ['a big iPhone that asks for a desktop site', MAC, [440, 956], 'smooth77'],
  ])('is as big as suits %s, until the rider picks another', (_, userAgent, [width, height], usual) => {
    vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 5 });
    vi.stubGlobal('screen', { width, height });
    expect(pictureOf(DEFAULT_SETTINGS)).toBe(usual);
    expect(pictureOf(cleanSettings({ picture: 'huge' as never }))).toBe(usual);
    for (const picture of ['smooth77', 'smooth', 'sharp'] as const) expect(pictureOf(cleanSettings({ picture }))).toBe(picture);
  });
});

it.each([[0, 0], [1000, 1000], [-5, 150], [1500, 150], ['lots', 150], [undefined, 150]])("the simulator's watts from a file: %s becomes %s", (simWatts, watts) => {
  expect(cleanSettings({ simWatts: simWatts as number }).simWatts).toBe(watts);
});
