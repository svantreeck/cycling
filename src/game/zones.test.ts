import { zoneFor } from './zones';

describe('power zones', () => {
  it('splits by % of FTP, each zone up to its upper bound', () => {
    expect([0, 109, 110, 151, 152, 181, 182, 211, 212, 241, 242, 301, 302, 900].map((w) => zoneFor(w, 200).id)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
  });
});
