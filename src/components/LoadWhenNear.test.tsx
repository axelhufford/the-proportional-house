import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoadWhenNear } from './LoadWhenNear';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let notify: (near: boolean) => void;
const host = document.createElement('div');

function show(hover: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: hover }));
  const root = createRoot(host);
  act(() => root.render(<LoadWhenNear placeholder="wait">chart</LoadWhenNear>));
  return () => act(() => root.unmount());
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        notify = (near) => callback([{ isIntersecting: near }]);
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('LoadWhenNear', () => {
  it('waits on a phone until the reader is close', () => {
    const done = show(false);
    act(() => notify(false));
    act(() => vi.advanceTimersByTime(60_000));
    expect(host.textContent).toBe('wait');
    act(() => notify(true));
    expect(host.textContent).toBe('chart');
    done();
  });

  it('loads a few seconds later on a computer, and at once before printing', () => {
    let done = show(true);
    act(() => vi.advanceTimersByTime(3000));
    expect(host.textContent).toBe('chart');
    done();
    done = show(false);
    act(() => void window.dispatchEvent(new Event('beforeprint')));
    expect(host.textContent).toBe('chart');
    done();
  });
});
