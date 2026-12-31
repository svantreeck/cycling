import noted from '../assets/workshop/seen.json';
import { PORTRAIT_CAMERA } from './portrait';
import { workshopSeen } from './workshopSeen';
import { WORKSHOP } from './workshopView';

describe('the picture of the workshop', () => {
  it('shows what the workshop is like now (if not: npm run workshop)', () => {
    expect(workshopSeen()).toEqual(noted);
  });

  it('has room for wings where the rider does', () => {
    expect(WORKSHOP.wings).toBe(PORTRAIT_CAMERA.wings);
  });
});
