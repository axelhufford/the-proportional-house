import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchJson } from '../lib/fetchJson';
import type { ProjectionPayload, StateProjection } from '../lib/types';

/**
 * Jump-to-state search input in the masthead.
 *
 * Implementation: a plain <input list="…"> backed by a <datalist>. The
 * browser handles the dropdown, fuzzy match, and keyboard navigation —
 * no library, no JS overhead, fully accessible. Trade-off vs a custom
 * Combobox: limited styling control over the dropdown. Submitting text that
 * matches no state shows a short message under the box.
 *
 * The component fetches /data/projection.json itself the first time it
 * mounts. The browser caches the file so subsequent mounts are free.
 * This keeps the Layout/Masthead pipeline simple — no need to thread a
 * states prop through every page.
 */
export function StateSearch() {
  const navigate = useNavigate();
  const [states, setStates] = useState<StateProjection[] | null>(null);
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchJson<ProjectionPayload>('/data/projection.json')
      .then((payload) => {
        if (!cancelled) setStates(payload.states);
      })
      .catch(() => {
        // Leaves the list empty; submitting then says it hasn't loaded.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const needle = value.trim().toLowerCase();
    if (!needle) return;
    if (!states) {
      setMessage('The list of states hasn’t loaded. Try again in a moment.');
      return;
    }
    // Match against name (datalist sets this on selection) or 2-letter code.
    const match = states.find(
      (s) =>
        s.name.toLowerCase() === needle ||
        s.code.toLowerCase() === needle,
    );
    if (!match) {
      setMessage(`No state matches “${value.trim().slice(0, 30)}”. Try a full name or a two-letter code.`);
      return;
    }
    navigate(`/?state=${match.code}`);
    setValue('');
    inputRef.current?.blur();
  };

  // When the user picks an option from the datalist, the input's change
  // event fires with the full state name. Auto-navigate so they don't
  // have to also press Enter.
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setValue(next);
    setMessage('');
    if (!states) return;
    const exact = states.find((s) => s.name === next);
    if (exact) {
      navigate(`/?state=${exact.code}`);
      setValue('');
      inputRef.current?.blur();
    }
  };

  return (
    <form
      role="search"
      onSubmit={handleSubmit}
      // Always its own row below sm: sharing one with the nav left the input
      // 26 px wide on a 390 px phone. Fixed 176 px on sm+.
      className="relative w-full sm:w-auto sm:flex-none"
      aria-label="Jump to a state"
    >
      <label htmlFor="state-search-input" className="sr-only">
        Jump to a state
      </label>
      <input
        ref={inputRef}
        id="state-search-input"
        list="state-search-list"
        type="text"
        value={value}
        onChange={handleChange}
        placeholder="Jump to state…"
        autoComplete="off"
        spellCheck="false"
        aria-invalid={message !== ''}
        aria-describedby="state-search-message"
        className="block w-full sm:w-44 min-w-0 px-3 py-1.5 text-sm rounded-full border border-stone-300 bg-white text-stone-800 placeholder:text-stone-500 focus:outline-none focus:border-brand-navy focus:ring-1 focus:ring-brand-navy"
      />
      <datalist id="state-search-list">
        {states?.map((s) => (
          <option key={s.fips} value={s.name} />
        ))}
      </datalist>
      {/* Always rendered, so screen readers announce it when the text arrives.
          Below the box on phones; over the header's padding on sm+, so the nav
          doesn't move. */}
      <p
        id="state-search-message"
        role="status"
        className="text-xs text-stone-700 not-empty:mt-1 not-empty:px-3 sm:absolute sm:top-full sm:left-0 sm:z-20 sm:w-72 sm:bg-brand-cream"
      >
        {message}
      </p>
    </form>
  );
}
