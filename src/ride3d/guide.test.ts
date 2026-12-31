import { gradeColor, isFlat } from './guide';

it('has a color of its own for flat road, warmer ones for climbs and blues for descents', () => {
  const colors = [-9, -6, -3, 0, 3, 6, 9].map(gradeColor);
  expect(new Set(colors).size).toBe(7);
  expect(gradeColor(-1)).toBe(gradeColor(1));
  expect(gradeColor(-5)).toBe('#4fc3f7');
  for (let g = -12; g <= 12; g += 0.5) expect(isFlat(g)).toBe(gradeColor(g) === gradeColor(0));
});
