import { vi } from 'vitest';
import { autoLevel, cleanSettings, fromOldPicture } from './settings';

/** what Safari says it is on a Mac, and on an iPad or iPhone that asks for a desktop site, as iPads do unless told otherwise */
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const PAD = 'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

/** each device, and the level Auto starts with there */
const DEVICES = [
  ['a computer', MAC, 0, [1440, 900], 'ultra'],
  ['an iPad Air', MAC, 5, [820, 1180], 'ultra'],
  ['an iPad on its side', MAC, 5, [1180, 820], 'ultra'],
  ['an iPad mini that says what it is', PAD, 5, [744, 1133], 'ultra'],
  ['an iPhone', PHONE, 5, [402, 874], 'high'],
  ['a big iPhone that asks for a desktop site', MAC, 5, [440, 956], 'high'],
] as const;
const on = (name: (typeof DEVICES)[number][0]) => {
  const [, userAgent, maxTouchPoints, [width, height]] = DEVICES.find(([n]) => n === name)!;
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints });
  vi.stubGlobal('screen', { width, height });
};
afterEach(() => void vi.unstubAllGlobals());

it.each(DEVICES)('on %s, Auto starts with what suits it', (name, _agent, _touch, _size, level) => {
  on(name);
  expect(autoLevel()).toBe(level);
});

describe('graphics saved before there was a Medium', () => {
  const now = (graphics: string, picture?: string) => {
    const s = fromOldPicture({ graphics, picture });
    return `${s.graphics} ${s.smooth ? 'smooth' : 'sharp'}`;
  };
  it.each(DEVICES)('look the same on %s', (name) => {
    on(name);
    expect(now('low')).toBe('low smooth');
    expect(now('high', 'sharp77')).toBe('medium sharp');
    expect(now('auto')).toBe('auto smooth');
    expect(now('ultra')).toBe(`${autoLevel()} smooth`);
  });
  it('with the picture picked on an iPhone', () => {
    on('an iPhone');
    expect(['smooth', 'sharp', 'smooth77', 'sharp77', 'huge'].map((p) => now('ultra', p))).toEqual(['ultra smooth', 'ultra sharp', 'high smooth', 'high sharp', 'high smooth']);
    expect(['smooth', 'sharp', 'smooth77', 'sharp77'].map((p) => now('auto', p))).toEqual(['ultra smooth', 'ultra sharp', 'auto smooth', 'auto sharp']);
  });
  it('with the picture picked on an iPad', () => {
    on('an iPad Air');
    expect(['smooth', 'sharp', 'smooth77', 'sharp77'].map((p) => now('auto', p))).toEqual(['auto smooth', 'auto sharp', 'high smooth', 'high sharp']);
  });
  it('and on a computer, where it never counted', () => {
    on('a computer');
    expect([now('ultra', 'sharp77'), now('auto', 'smooth77')]).toEqual(['ultra sharp', 'auto smooth']);
  });
});

it.each([[0, 0], [1000, 1000], [-5, 150], [1500, 150], ['lots', 150], [undefined, 150]])("the simulator's watts from a file: %s becomes %s", (simWatts, watts) => {
  expect(cleanSettings({ simWatts: simWatts as number }).simWatts).toBe(watts);
});
