import { useEffect, useRef, useState } from 'react';

/**
 * Wide content that scrolls sideways when it does not fit. While it overflows
 * the box can be focused, so a keyboard can scroll it (arrow keys) and a screen
 * reader can name it; when everything fits it adds no extra Tab stop.
 */
export function ScrollArea({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => setOverflows(box.scrollWidth > box.clientWidth);
    if (typeof ResizeObserver === 'undefined') return measure();
    // Reports once at the start too. Measuring here instead would make the
    // browser lay out the whole page early, 0.2 seconds on a slow phone.
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    if (box.firstElementChild) ro.observe(box.firstElementChild);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`overflow-x-auto ${className}`}
      {...(overflows ? { role: 'region', 'aria-label': label, tabIndex: 0 } : {})}
    >
      {children}
    </div>
  );
}
