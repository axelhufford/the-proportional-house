import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useDocumentTitle } from './useDocumentTitle';

function Page({ path }: { path: string }) {
  useDocumentTitle(`Title ${path}`, `Generic ${path}`, path);
  return null;
}
const description = () => document.querySelector<HTMLMetaElement>('meta[name="description"]')!.content;

afterEach(() => vi.unstubAllGlobals());

it('keeps the built page’s own description, and replaces it on other routes', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.head.innerHTML =
    '<meta name="description" content="Built, with results">' +
    '<link rel="canonical" href="https://proportionalhouse.org/">';
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root.render(<Page path="/" />));
  expect(description()).toBe('Built, with results');
  await act(async () => root.render(<Page path="/sandbox" />));
  expect(description()).toBe('Generic /sandbox');
  await act(async () => root.render(<Page path="/" />));
  expect(description()).toBe('Built, with results');
  await act(async () => root.unmount());
});
