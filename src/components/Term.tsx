import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { GLOSSARY, type GlossarySlug } from '../lib/glossary';

interface TermProps {
  id: GlossarySlug;
  /** Display text; defaults to the glossary term's canonical name. */
  children?: React.ReactNode;
}

/** Closest the card may come to the left or right edge of the screen. */
const EDGE_GAP = 8;

/** True when focus arrived by keyboard, not from a press on the button. */
function isKeyboardFocus(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return false; // Browsers without :focus-visible: Enter still opens it.
  }
}

/**
 * Inline glossary term with an accessible definition popover. The "Learn more →"
 * link deep-links into the matching Methodology section (handled by
 * ScrollManager). Definitions come from src/lib/glossary.ts.
 *
 * A mouse hover or keyboard focus opens it for as long as it lasts ('peek'); a
 * tap, click or Enter keeps it open ('pinned') until a second press, a press
 * elsewhere, or Escape. The two are separate because one tap fires hover, focus
 * and click in turn, and a plain toggle closed what the first two had opened.
 *
 * pointerenter/leave live on the wrapper (not the button) so moving the pointer
 * onto the popover — a descendant — doesn't dismiss it; the popover sits flush
 * at top-full with its gap as internal padding so there's no dead strip.
 */
export function Term({ id, children }: TermProps) {
  const entry = GLOSSARY[id];
  const [mode, setMode] = useState<'closed' | 'peek' | 'pinned'>('closed');
  const [shift, setShift] = useState(0);
  const open = mode !== 'closed';
  const tipId = useId();
  const wrapRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLSpanElement>(null);
  const returningFocus = useRef(false);

  const peek = () => setMode((m) => (m === 'closed' ? 'peek' : m));

  useEffect(() => {
    if (!open) return;
    // Tap-away / click-outside dismissal (covers touch, where there's no blur).
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setMode('closed');
    };
    // On the document, so Escape also closes a card opened by hover. Captured
    // and stopped, so it closes the card and not the state panel around it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setMode('closed');
      const active = document.activeElement;
      if (active !== buttonRef.current && wrapRef.current?.contains(active)) {
        // Focus was on "Learn more", which is about to disappear.
        returningFocus.current = true;
        buttonRef.current?.focus();
        returningFocus.current = false;
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  // Center the card on the term, then move it sideways as far as it takes to
  // keep it on the screen. Runs before paint, so it never flashes off the edge.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const wrap = wrapRef.current?.getBoundingClientRect();
      const width = cardRef.current?.offsetWidth ?? 0;
      if (!wrap) return;
      const left = wrap.left + wrap.width / 2 - width / 2;
      const overRight = left + width - (document.documentElement.clientWidth - EDGE_GAP);
      setShift(left < EDGE_GAP ? EDGE_GAP - left : -Math.max(0, overRight));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  return (
    <span
      ref={wrapRef}
      className="relative inline-block"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') peek();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setMode((m) => (m === 'peek' ? 'closed' : m));
      }}
      onBlur={(e) => {
        // No relatedTarget means focus went nowhere: a press on the card's text,
        // or on its link in Safari. Closing then would remove the link mid-click.
        if (e.relatedTarget && !wrapRef.current?.contains(e.relatedTarget)) setMode('closed');
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        data-term=""
        aria-describedby={open ? tipId : undefined}
        aria-expanded={open}
        onClick={() => setMode((m) => (m === 'pinned' ? 'closed' : 'pinned'))}
        onFocus={(e) => {
          if (!returningFocus.current && isKeyboardFocus(e.currentTarget)) peek();
        }}
        style={{ font: 'inherit', color: 'inherit' }}
        className="cursor-help border-b border-dotted border-stone-400 hover:border-stone-600"
      >
        {children ?? entry.term}
        <span aria-hidden="true" className="ml-0.5 align-super text-[0.65em] opacity-60">
          ⓘ
        </span>
      </button>
      {open && (
        <span
          role="tooltip"
          id={tipId}
          className="absolute left-1/2 top-full z-50 pt-1.5"
          style={{ transform: `translateX(calc(-50% + ${shift}px))` }}
        >
          <span
            ref={cardRef}
            className="block w-64 max-w-[calc(100vw-2rem)] rounded-md border border-stone-200 bg-white p-3 text-left text-xs font-normal normal-case not-italic leading-snug tracking-normal text-stone-700 shadow-lg"
          >
            <span className="block font-semibold text-stone-900">{entry.term}</span>
            <span className="mt-1 block text-stone-600">{entry.short}</span>
            {entry.anchor && (
              <Link
                to={`/methodology#${entry.anchor}`}
                className="mt-2 inline-block font-medium text-brand-navy underline underline-offset-2 hover:text-brand-navy-mid"
              >
                Learn more →
              </Link>
            )}
          </span>
        </span>
      )}
    </span>
  );
}
