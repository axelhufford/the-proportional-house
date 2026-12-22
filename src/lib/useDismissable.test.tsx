import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDismissable } from './useDismissable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Sheet() {
  const ref = useRef<HTMLDivElement>(null);
  useDismissable({ ref, onDismiss: () => {}, modal: true });
  return (
    <>
      <button id="page">page</button>
      <div ref={ref}>
        <h2 id="heading" tabIndex={-1}>State</h2>
        <button id="first">first</button>
        <button id="last">last</button>
      </div>
    </>
  );
}

describe('useDismissable focus trap', () => {
  let root: Root;
  const container = document.createElement('div');
  const tabFrom = (id: string, shiftKey: boolean) => {
    document.getElementById(id)!.focus();
    const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(e);
    return { to: document.activeElement!.id, handled: e.defaultPrevented };
  };
  beforeEach(() => {
    // jsdom has no layout, so every offsetParent is null.
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Sheet />));
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('wraps backward from the heading, which is not itself a tab stop', () => {
    expect(tabFrom('heading', true)).toEqual({ to: 'last', handled: true });
    expect(tabFrom('heading', false).handled).toBe(false); // the browser goes to "first"
  });

  it('wraps at both ends and pulls focus back in from the page', () => {
    expect(tabFrom('first', true).to).toBe('last');
    expect(tabFrom('last', false).to).toBe('first');
    expect(tabFrom('page', false).to).toBe('first');
  });
});
