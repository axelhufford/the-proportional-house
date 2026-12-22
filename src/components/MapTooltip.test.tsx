import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { MapTooltip, underCard } from './MapTooltip';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('MapTooltip', () => {
  it('moves to the left corner only for states the right corner would cover', () => {
    expect(underCard([920, 90])).toBe(true); // Maine
    expect(underCard([650, 180])).toBe(true); // Michigan
    expect(underCard([110, 300])).toBe(false); // California
    expect(underCard([800, 520])).toBe(false); // Florida
  });

  it('closes on a press outside the map, not on one inside it', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    const onDismiss = vi.fn();
    act(() =>
      root.render(
        <div className="relative">
          <svg />
          <MapTooltip anchor={[0, 0]} onDismiss={onDismiss}>
            Texas
          </MapTooltip>
        </div>,
      ),
    );
    const press = (el: Element) => act(() => void el.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    press(host.querySelector('svg')!);
    expect(onDismiss).not.toHaveBeenCalled();
    press(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    host.remove();
  });
});
