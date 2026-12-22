import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { About } from './About';
import { Methodology } from './Methodology';

const render = (page: React.ReactNode) => {
  const el = document.createElement('div');
  el.innerHTML = renderToStaticMarkup(<MemoryRouter>{page}</MemoryRouter>);
  return el;
};
const methodology = render(<Methodology />);
const about = render(<About />);
/** Visible prose, without code samples or structured data. */
const prose = (page: HTMLElement) => {
  const copy = page.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('code, pre, script').forEach((n) => n.remove());
  return copy.textContent!.replace(/\s+/g, ' ');
};

describe('Methodology and About', () => {
  // Other pages, saved links and outside sites point at these.
  it.each([
    'short-version', 'data-sources', 'retrospectives', 'ballot-variants', 'the-math', 'sainte-lague',
    'sandbox-view', 'methods', 'house-size', 'the-reveal', 'election-day', 'polling-uncertainty',
    'limitations', 'reconstructed-history', 'api', 'embeds', 'neutrality',
  ])('keeps the #%s anchor', (id) => {
    expect(methodology.querySelector(`#${id}`)).not.toBeNull();
  });

  it('links only to sections that exist', () => {
    const hashes = [methodology, about].flatMap((page) =>
      [...page.querySelectorAll('a')]
        .map((a) => a.getAttribute('href')!)
        .filter((h) => /^(\/methodology)?#/.test(h))
        .map((h) => h.split('#')[1]),
    );
    expect(hashes.length).toBeGreaterThan(20);
    for (const id of hashes) expect(methodology.querySelector(`[id="${id}"]`), id).not.toBeNull();
  });

  it('states the projection and the 2026 miss without waiting for a data file', () => {
    const text = prose(methodology);
    expect(text).toContain('D 240 / R 195');
    expect(text).toContain('D 234–242 (R 193–201)');
    expect(text).toContain('The final polls had D+8.9, and the 2026 vote was D+14.4, a miss of 5.5 points');
    expect(text).toContain('D 250 / R 185, outside the range');
    expect(text).toContain('19.5 points');
  });

  it('documents every API endpoint, CSV column and embed option', () => {
    const text = methodology.textContent!.replace(/\s+/g, ' ');
    for (const s of [
      '/api/v1/projection.json', '/api/v1/projection.csv', '/api/v1/history.json',
      '/embed/national', '/embed/state/ca', '?view=results', '?view=retrospective', 'year=2016',
      '?view=sandbox', 'color=distortion',
    ]) expect(text).toContain(s);
    const header = readFileSync('src/lib/apiShape.ts', 'utf8').match(/const headers = \[([^\]]+)\]/)![1];
    expect(text).toContain([...header.matchAll(/'(\w+)'/g)].map((m) => m[1]).join(', '));
  });

  it('uses curly quotes in prose', () => {
    for (const page of [methodology, about]) expect(prose(page)).not.toMatch(/["']/);
  });
});
