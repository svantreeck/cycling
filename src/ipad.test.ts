import { isIPad } from './ipad';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';

it('knows an iPad, also one that says it is a Mac, from a Mac and an iPhone', () => {
  expect(isIPad({ userAgent: MAC, maxTouchPoints: 5 })).toBe(true);
  expect(isIPad({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 })).toBe(true);
  expect(isIPad({ userAgent: MAC, maxTouchPoints: 0 })).toBe(false);
  expect(isIPad({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 })).toBe(false);
});
