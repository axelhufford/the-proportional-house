import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollArea } from './ScrollArea';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLElement;
const show = () => act(() => root.render(<ScrollArea label="Results by state"><table /></ScrollArea>));

beforeEach(() => {
  el = document.createElement('div');
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});

describe('ScrollArea', () => {
  it('can be focused and named while its content is too wide', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    show();
    expect(el.querySelector<HTMLElement>('[role="region"][aria-label="Results by state"]')?.tabIndex).toBe(0);
  });

  it('adds no Tab stop when everything fits', () => {
    show();
    expect(el.querySelector('[tabindex], [role]')).toBeNull();
  });
});
