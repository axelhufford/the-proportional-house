import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lastSeatTie } from '../lib/lastSeatTie';
import { MAX_SEATS, SainteLagueDemo } from './SainteLagueDemo';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLElement;

const field = (label: string) =>
  [...el.querySelectorAll('label')].find((l) => l.textContent!.startsWith(label))!.querySelector('input')!;

function type(label: string, text: string) {
  const input = field(label);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const leave = (label: string) =>
  act(() => {
    field(label).dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
const seatRows = () => el.querySelectorAll('tbody tr').length;

describe('Sainte-Laguë calculator', () => {
  beforeEach(() => {
    el = document.body.appendChild(document.createElement('div'));
    root = createRoot(el);
    act(() => root.render(<SainteLagueDemo />));
  });
  afterEach(() => {
    act(() => root.unmount());
    el.remove();
  });

  it('counts a negative number as zero instead of crashing', () => {
    type('D votes', '-5');
    expect(el.textContent).toContain('D 0 (0%) / R 5 (100%)');
    leave('D votes');
    expect(field('D votes').value).toBe('0');
  });

  it('can be emptied, and says what is missing when both votes are', () => {
    type('D votes', '');
    expect(field('D votes').value).toBe('');
    type('R votes', '');
    expect(el.textContent).toContain('Enter votes for at least one party.');
    expect(seatRows()).toBe(0);
    type('D votes', '0700');
    leave('D votes');
    expect(field('D votes').value).toBe('700');
  });

  it('caps the seats, so a huge number cannot freeze the page', () => {
    type('Seats', '100000');
    expect(seatRows()).toBe(MAX_SEATS);
    leave('Seats');
    expect(field('Seats').value).toBe(String(MAX_SEATS));
  });

  it('uses whole seats', () => {
    type('Seats', '5.5');
    expect(el.textContent).toContain('D 3 (60%) / R 2 (40%)');
    expect(el.textContent).toContain('The 5 largest results win the 5 seats');
  });

  it('explains an exact tie for the last seat', () => {
    type('D votes', '550');
    type('R votes', '450');
    type('Seats', '10');
    expect(el.textContent).toContain('D votes ÷ 11 and R votes ÷ 9 are both 50.00');
    expect(el.textContent).toContain('gives the seat to D, the party with more votes');
    expect(el.textContent).toContain('+0.50 D seats');
  });

  it('writes a shortfall with a true minus sign', () => {
    type('D votes', '4330117');
    type('R votes', '3039739');
    type('Seats', '26');
    expect(el.textContent).toContain('−0.28 D seats');
  });
});

describe('lastSeatTie', () => {
  it('finds ties whichever party wins them', () => {
    expect(lastSeatTie(10, 45, 55)).toMatchObject({ winner: 'R', d_divisor: 9, r_divisor: 11 });
    expect(lastSeatTie(1, 500, 500)).toMatchObject({ winner: 'D', d_divisor: 1, r_divisor: 1 });
  });
  it('ignores equal quotients that both win', () => {
    expect(lastSeatTie(10, 500, 500)).toBeNull();
    expect(lastSeatTie(10, 60, 40)).toBeNull();
    expect(lastSeatTie(5, 100, 0)).toBeNull();
    expect(lastSeatTie(5, 0, 0)).toBeNull();
  });
});
