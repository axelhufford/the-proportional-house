import { useEffect, useRef, useState, type ReactNode } from 'react';

/** How far below the screen counts as near: about one phone screen. */
const NEAR_PX = 800;
/** Computers load the rest after this long, so that a page printed later is whole. */
const DESKTOP_DELAY_MS = 3000;

/**
 * Hold back something heavy (a chart and its library) until the reader is close
 * to it. Phones may never load it, which saves about 120 KB for a reader who
 * doesn't scroll that far. Computers load it a few seconds after the page.
 * Printing starts the load, but only the next print can include the result.
 * Loads at once where IntersectionObserver is missing.
 */
export function LoadWhenNear({ placeholder, children }: { placeholder: ReactNode; children: ReactNode }) {
  const [load, setLoad] = useState(typeof IntersectionObserver === 'undefined');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (load || !ref.current) return;
    const start = () => setLoad(true);
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && start(), {
      rootMargin: `${NEAR_PX}px 0px`,
    });
    observer.observe(ref.current);
    const hasMouse = window.matchMedia?.('(hover: hover)').matches;
    const timer = hasMouse ? setTimeout(start, DESKTOP_DELAY_MS) : undefined;
    window.addEventListener('beforeprint', start);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      window.removeEventListener('beforeprint', start);
    };
  }, [load]);

  return <div ref={ref}>{load ? children : placeholder}</div>;
}
