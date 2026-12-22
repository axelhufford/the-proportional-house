import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Term } from './Term';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLElement;
const button = () => el.querySelector('button')!;
const card = () => el.querySelector<HTMLElement>('[role="tooltip"]');

const pointer = (target: Element, type: string, pointerType: string) => {
  const e = new MouseEvent(type, { bubbles: true });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  act(() => void target.dispatchEvent(e));
};
// React derives enter/leave from pointerover/pointerout.
const enter = (pointerType: string) => pointer(button(), 'pointerover', pointerType);
const leave = (pointerType: string) => pointer(button(), 'pointerout', pointerType);
/** What a browser fires for one tap or click, focus included. */
const press = (pointerType: string) => {
  pointer(button(), 'pointerdown', pointerType);
  act(() => {
    button().focus();
    button().click();
  });
};
const keyboardFocus = (on: boolean) =>
  vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation((s) => s === ':focus-visible' && on);

describe('Term', () => {
  beforeEach(() => {
    keyboardFocus(false);
    el = document.body.appendChild(document.createElement('div'));
    root = createRoot(el);
    act(() =>
      root.render(
        <MemoryRouter>
          <Term id="sainte-lague" />
        </MemoryRouter>,
      ),
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    el.remove();
    vi.restoreAllMocks();
  });

  it('opens on the first tap and closes on the second', () => {
    enter('touch');
    press('touch');
    expect(card()).not.toBeNull();
    press('touch');
    expect(card()).toBeNull();
  });

  it('opens on mouse hover, and a click keeps it open', () => {
    enter('mouse');
    expect(card()).not.toBeNull();
    press('mouse');
    expect(card()).not.toBeNull();
    leave('mouse');
    expect(card()).not.toBeNull();
    pointer(document.body, 'pointerdown', 'mouse');
    expect(card()).toBeNull();
  });

  it('closes when a mouse that only hovered moves away', () => {
    enter('mouse');
    leave('mouse');
    expect(card()).toBeNull();
  });

  it('opens on keyboard focus, and Escape closes it from the link inside', () => {
    keyboardFocus(true);
    act(() => button().focus());
    const link = card()!.querySelector('a')!;
    act(() => link.focus());
    expect(card()).not.toBeNull();
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    act(() => void link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    document.removeEventListener('keydown', outer);
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(button());
    // A panel around the term must not take the same Escape as its own.
    expect(outer).not.toHaveBeenCalled();
  });

  it('moves the card sideways to stay on a 320px screen', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(320);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(256);
    const at = (left: number) =>
      vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({ left, width: 60 } as DOMRect);
    at(250); // centered, the card would span 152 to 408
    press('touch');
    expect(card()!.style.transform).toContain('-96px'); // 56 to 312
    press('touch');
    at(10); // centered, it would span -88 to 168
    press('touch');
    expect(card()!.style.transform).toContain('+ 96px'); // 8 to 264
  });
});
