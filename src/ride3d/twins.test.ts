import { twins } from './twins';

it('finds shaders that only differ in a number, and says where', () => {
  const faded = (by: string) => `let a = color * 0.5;\nlet b = a * ${by};`;
  const found = twins([faded('0.111'), faded('0.111'), faded('2.5')]);
  expect(found).toHaveLength(1);
  expect(found[0]).toContain('  let b = a * 0.111;\n  let b = a * 2.5;');
  expect(found[0]).not.toContain('color');
});

it('leaves those alone that count something else, or do something else', () => {
  expect(twins(['at[ i * 4u ] * 0.5', 'at[ i * 5u ] * 0.5', 'at[ i * 4u ] + 0.5'])).toEqual([]);
});
