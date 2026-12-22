import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { EMBED_RESIZE_MESSAGE_TYPE, useEmbedHeightSync } from './embedPostMessage';

function Card() {
  const ref = useRef<HTMLDivElement | null>(null);
  useEmbedHeightSync(ref);
  return <div ref={ref} />;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('posts the full height, padding included, on mount and on every resize', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const postMessage = vi.fn();
  vi.spyOn(window, 'parent', 'get').mockReturnValue({ postMessage } as unknown as Window);
  let resized = () => {};
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb: () => void) { resized = cb; }
    observe() {}
    disconnect() {}
  });
  const box = vi.spyOn(Element.prototype, 'getBoundingClientRect');
  box.mockReturnValue({ height: 80 } as DOMRect);

  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Card />));
  box.mockReturnValue({ height: 612.4 } as DOMRect);
  resized();
  resized();

  // Hosts have already pasted snippets that read these fields.
  expect(postMessage.mock.calls.map(([m]) => m)).toEqual([
    { type: EMBED_RESIZE_MESSAGE_TYPE, embed: '/', height: 80 },
    { type: EMBED_RESIZE_MESSAGE_TYPE, embed: '/', height: 613 },
  ]);
  await act(async () => root.unmount());
});
