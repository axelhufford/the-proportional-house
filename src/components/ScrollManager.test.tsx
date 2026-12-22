import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollManager } from './ScrollManager';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let navigate: NavigateFunction;
function Nav() {
  navigate = useNavigate();
  return null;
}

/** A page that can only scroll as far as its height allows. */
let maxScroll = 0;
let y = 0;
const scrollBy = (to: number) => {
  y = Math.min(to, maxScroll);
  window.dispatchEvent(new Event('scroll'));
};

describe('ScrollManager', () => {
  let root: Root;
  const go = (to: string) => act(() => void navigate(to));
  const back = async () => {
    const popped = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
    await act(async () => {
      window.history.back();
      await popped;
    });
  };
  const later = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
  const mount = (path: string) => {
    window.history.replaceState(null, '', path);
    root = createRoot(document.createElement('div'));
    act(() =>
      root.render(
        <StrictMode>
          <BrowserRouter>
            <ScrollManager />
            <Nav />
          </BrowserRouter>
        </StrictMode>,
      ),
    );
  };

  beforeEach(() => {
    y = 0;
    maxScroll = 5000;
    window.sessionStorage.clear();
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y);
    vi.spyOn(window, 'scrollTo').mockImplementation(((o: ScrollToOptions) => scrollBy(o.top ?? 0)) as typeof window.scrollTo);
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('does not inherit the position of an earlier visit to the same address', () => {
    window.sessionStorage.setItem('ph-scroll-positions', JSON.stringify([['default|/rankings', 1500]]));
    window.history.replaceState(null, '', '/rankings');
    mount('/rankings');
    expect(window.history.state.key).toBeTruthy();
  });

  it('starts a new page at the top and leaves search-param changes alone', () => {
    mount('/rankings');
    scrollBy(800);
    go('/rankings?x=1');
    expect(y).toBe(800);
    go('/about');
    expect(y).toBe(0);
  });

  it('returns to the old position on Back once the page is tall enough', async () => {
    mount('/rankings');
    scrollBy(3000);
    go('/about');
    maxScroll = 100; // the page being returned to is still loading
    await back();
    expect(y).toBe(100);
    maxScroll = 5000;
    await later(120);
    expect(y).toBe(3000);
  });

  it('stops moving the page once the reader takes over', async () => {
    mount('/rankings');
    scrollBy(3000);
    go('/about');
    maxScroll = 100;
    await back();
    window.dispatchEvent(new Event('wheel'));
    maxScroll = 5000;
    await later(120);
    expect(y).toBe(100);
  });

  it('waits for a late hash target, then follows it when it moves', async () => {
    mount('/about');
    go('/rankings#all-states');
    await later(120);
    const el = document.createElement('section');
    el.id = 'all-states';
    let top = 0;
    el.getBoundingClientRect = () => ({ top }) as DOMRect;
    el.scrollIntoView = vi.fn(() => void (top = 0));
    document.body.append(el);
    await later(120);
    expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
    top = 240; // a paragraph above it arrived
    await later(120);
    expect(el.scrollIntoView).toHaveBeenCalledTimes(2);
  });
});
