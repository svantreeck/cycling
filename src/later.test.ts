import { createElement, Suspense } from 'react';
import { renderToString } from 'react-dom/server';
import { later } from './later';

it('shows a part whose file has come at once, and waits for one whose file has not', async () => {
  const get = vi.fn(async () => ({ name }: { name: string }) => `hello ${name}`);
  const Part = later(get);
  const page = () => renderToString(createElement(Suspense, { fallback: 'not yet' }, createElement(Part, { name: 'rider' })));
  expect(page()).toContain('not yet');
  await Part.fetch();
  expect(page()).toContain('hello rider');
  expect(page()).not.toContain('not yet');
});
