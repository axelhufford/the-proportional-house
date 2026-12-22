import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { EMBED_RESIZE_MESSAGE_TYPE } from './embedPostMessage';
import { buildEmbedSnippet, nationalEmbedPath, stateEmbedPath } from './embedSnippet';
import { SITE_ORIGIN } from './routeMeta';

/** Paste a snippet into the page the way a host would, and run its script. */
function paste(snippet: string): { frame: HTMLIFrameElement; stop: () => void } {
  const box = document.createElement('div');
  box.innerHTML = snippet;
  document.body.appendChild(box);
  const handlers: EventListener[] = [];
  const win = {
    addEventListener: (type: string, fn: EventListener) => {
      handlers.push(fn);
      window.addEventListener(type, fn);
    },
  };
  new Function('window', box.querySelector('script')!.textContent!)(win);
  return {
    frame: box.querySelector('iframe')!,
    stop: () => handlers.forEach((fn) => window.removeEventListener('message', fn)),
  };
}

function post(from: HTMLIFrameElement, data: unknown) {
  window.dispatchEvent(new MessageEvent('message', { data, source: from.contentWindow }));
}

describe('buildEmbedSnippet', () => {
  const stops: (() => void)[] = [];
  afterEach(() => {
    stops.splice(0).forEach((stop) => stop());
    document.body.innerHTML = '';
  });
  const pasted = (path: string) => {
    const { frame, stop } = paste(buildEmbedSnippet(path, 't'));
    stops.push(stop);
    return frame;
  };
  const size = (height: number) => ({ type: EMBED_RESIZE_MESSAGE_TYPE, embed: '/embed/national', height });

  it('embeds the absolute src and title in the iframe', () => {
    const snippet = buildEmbedSnippet('/embed/national', 'The Proportional House');
    expect(snippet).toContain(`src="${SITE_ORIGIN}/embed/national"`);
    expect(snippet).toContain('title="The Proportional House"');
    expect(snippet).toContain('loading="lazy"');
  });

  it('resizes the iframe when the address has several parameters', () => {
    const frame = pasted('/embed/national?view=sandbox&ballot=5.0');
    expect(frame.src).toBe(`${SITE_ORIGIN}/embed/national?view=sandbox&ballot=5.0`);
    post(frame, size(612));
    expect(frame.style.height).toBe('612px');
  });

  it('resizes only the sender when the same embed is pasted twice', () => {
    const a = pasted('/embed/national');
    const b = pasted('/embed/national');
    post(b, size(500));
    expect(a.style.height).toBe('');
    expect(b.style.height).toBe('500px');
  });

  it('ignores other messages', () => {
    const frame = pasted('/embed/national');
    post(frame, { type: 'something-else', height: 10 });
    post(frame, null);
    expect(frame.style.height).toBe('');
  });

  it('has no characters in the script that an HTML editor would escape', () => {
    const script = buildEmbedSnippet('/embed/national?view=sandbox&ballot=5.0', 't').match(/<script>([\s\S]*)<\/script>/)![1];
    expect(script).not.toMatch(/[&<]/);
  });

  it('escapes query params and quotes for the attribute context', () => {
    const snippet = buildEmbedSnippet('/embed/national?view=sandbox&ballot=5.0', 'A "quoted" title');
    expect(snippet).toContain('view=sandbox&amp;ballot=5.0');
    expect(snippet).toContain('title="A &quot;quoted&quot; title"');
  });

  it('lowercases state codes, the only spelling that has a page', () => {
    expect(buildEmbedSnippet('/embed/state/TX', 't')).toContain(`src="${SITE_ORIGIN}/embed/state/tx"`);
    expect(buildEmbedSnippet('/embed/state/TX?view=results', 't')).toContain('/embed/state/tx?view=results"');
  });
});

describe('stateEmbedPath', () => {
  it('asks for the results only when told to', () => {
    expect(stateEmbedPath('TX')).toBe('/embed/state/tx');
    expect(stateEmbedPath('TX', { results: true })).toBe('/embed/state/tx?view=results');
  });

  it('has a redirect from the uppercase address of every state', () => {
    const rules = readFileSync('public/_redirects', 'utf8').split('\n').map((l) => l.trim().split(/\s+/).join(' '));
    const { states } = JSON.parse(readFileSync('public/data/projection.json', 'utf8')) as { states: { code: string }[] };
    expect(states).toHaveLength(50);
    for (const { code } of states) {
      expect(rules).toContain(`/embed/state/${code} ${stateEmbedPath(code)} 301`);
    }
  });
});

describe('nationalEmbedPath', () => {
  it('maps the plain current view to the bare embed path', () => {
    expect(nationalEmbedPath('https://proportionalhouse.org/')).toBe('/embed/national');
  });

  it('carries view, color, and sandbox ballot through', () => {
    expect(nationalEmbedPath('https://proportionalhouse.org/sandbox?ballot=5.0&color=distortion')).toBe(
      '/embed/national?view=sandbox&color=distortion&ballot=5.0',
    );
  });

  it('carries the margin on screen when the Sandbox starts from another average', () => {
    expect(nationalEmbedPath('https://proportionalhouse.org/sandbox?avg=lv', 8.8)).toBe('/embed/national?view=sandbox&ballot=8.8');
    expect(nationalEmbedPath('https://proportionalhouse.org/sandbox', 8.9)).toBe('/embed/national?view=sandbox');
  });

  it('carries the retrospective year', () => {
    expect(nationalEmbedPath('https://proportionalhouse.org/retrospective?year=2022')).toBe(
      '/embed/national?view=retrospective&year=2022',
    );
    expect(nationalEmbedPath('https://proportionalhouse.org/retrospective')).toBe(
      '/embed/national?view=retrospective',
    );
  });

  it('drops params the embed does not read', () => {
    expect(
      nationalEmbedPath('https://proportionalhouse.org/?state=CA&color=balance'),
    ).toBe('/embed/national');
    // ballot only applies in sandbox view, year only in retrospective
    expect(nationalEmbedPath('https://proportionalhouse.org/?ballot=5.0&year=2016')).toBe('/embed/national');
  });
});
