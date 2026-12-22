import { Link, Outlet, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';
import { easternDateTime, electionPhase, projectionCopy } from '../lib/election';
import { HOME_VIEW_PATHS } from '../lib/homeViews';
import { Masthead } from './Masthead';
import type { ProjectionMeta } from '../lib/types';

interface LayoutProps {
  meta?: ProjectionMeta;
}

/**
 * Fallback staleness threshold, in hours.
 *
 * The pipeline publishes its own `stale_after_hours` in meta.json; that value
 * wins. This is only used when the field is absent (an older cached payload),
 * so changing the cadence in the pipeline no longer requires a matching edit
 * here.
 */
const DEFAULT_STALE_AFTER_HOURS = 48;

export function Layout({ meta }: LayoutProps) {
  const staleAfterHours = meta?.stale_after_hours ?? DEFAULT_STALE_AFTER_HOURS;
  const copy = projectionCopy(meta);
  // After the election freeze the projection's timestamp stops moving on
  // purpose, so "stale" no longer means anything went wrong.
  const isStale = meta && !copy.frozen ? isStaleData(meta.generated_at, staleAfterHours) : false;
  const { pathname } = useLocation();

  return (
    <div className="min-h-screen flex flex-col">
      {/* Thin masthead accent rule — a small editorial cue at the very top. */}
      <div className="h-1 bg-brand-navy" aria-hidden="true" />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-brand-navy focus:text-white focus:px-3 focus:py-2 focus:rounded focus:no-underline"
      >
        Skip to main content
      </a>
      {meta?.election?.rehearsal && (
        <div className="bg-red-700 text-white text-sm font-medium">
          <div className="max-w-6xl mx-auto px-6 py-2">
            REHEARSAL BUILD: the election phase is simulated with test overrides. Not for publication.
          </div>
        </div>
      )}
      {isStale && meta && (
        <div className="bg-blue-50 border-b border-blue-200 text-blue-900 text-sm">
          <div className="max-w-6xl mx-auto px-6 py-2 flex items-center justify-between gap-4">
            <span>
              <strong>Data may be stale.</strong>{' '}
              Last updated {easternDateTime(meta.generated_at)}{' '}
              (over {staleAfterHours} hours ago). It normally updates every night.
            </span>
          </div>
        </div>
      )}

      <Masthead />

      {/* tabIndex: the skip link moves keyboard focus here, not only the scroll. */}
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* Keyed by route so each page mounts fresh — except the Home views,
            which share one key. They're one page with a view control, and
            remounting Home on every switch refetched all its data and threw
            away its state. resetKey still clears a caught error on any path
            change, e.g. "Back to the map" from a crashed /sandbox. */}
        <ErrorBoundary key={HOME_VIEW_PATHS.has(pathname) ? 'home' : pathname} resetKey={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <footer className="py-4 text-xs text-stone-600">
        <div className="max-w-6xl mx-auto px-6 space-y-2">
          <div className="space-y-1 max-w-prose mx-auto sm:mx-0 text-center sm:text-left">
            {meta && copy.frozen ? (
              <>
                <p>
                  Final projection published {easternDateTime(meta.generated_at)}, from {meta.election?.baseline_cycle ?? 2024}{' '}
                  results (U.S. House Clerk) and
                  {meta.n_polls_in_average !== undefined ? ` ${meta.n_polls_in_average}` : ''} polls over{' '}
                  {meta.poll_window_days ?? 30} days (Silver Bulletin).
                </p>
                <p>
                  {copy.cycle} results:{' '}
                  {electionPhase(meta.election) === 'results'
                    ? 'each state’s official results'
                    : 'the Associated Press count as published by NBC News until a state certifies, then the state’s official results'}
                  .{' '}
                  <Link
                    to="/methodology#election-day"
                    className="underline underline-offset-2 hover:text-brand-navy transition-colors"
                  >
                    How the results are sourced
                  </Link>
                </p>
              </>
            ) : meta ? (
              <p>
                {copy.updatedLabel} {easternDateTime(meta.generated_at)}
                {' · '}Source: {meta.data_source}
                {meta.n_polls_in_average !== undefined &&
                  ` · ${meta.n_polls_in_average} polls over ${meta.poll_window_days ?? 30} days`}
              </p>
            ) : (
              <p>
                The Proportional House is open source. See the{' '}
                <Link to="/methodology" className="underline underline-offset-2 hover:text-brand-navy transition-colors">
                  Methodology page
                </Link>{' '}
                for sources.
              </p>
            )}
          </div>
          <nav className="flex flex-wrap gap-x-3 items-center justify-center sm:justify-start border-t border-stone-200/60 pt-2" aria-label="Footer">
            <Link to="/" className="py-1 hover:text-brand-navy transition-colors">Map</Link>
            <span aria-hidden="true" className="text-stone-300">·</span>
            <Link to="/rankings" className="py-1 hover:text-brand-navy transition-colors">Rankings</Link>
            <span aria-hidden="true" className="text-stone-300">·</span>
            <Link to="/methodology" className="py-1 hover:text-brand-navy transition-colors">Methodology</Link>
            <span aria-hidden="true" className="text-stone-300">·</span>
            <Link to="/about" className="py-1 hover:text-brand-navy transition-colors">About</Link>
          </nav>
          <div className="flex flex-wrap items-center justify-center sm:justify-between gap-x-3 gap-y-1 text-stone-500">
            <span className="text-center sm:text-left">
              Open source ·{' '}
              <a
                href="https://github.com/axelhufford/the-proportional-house"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-brand-navy transition-colors"
              >
                View source on GitHub
              </a>
              {' · '}
              <a
                href="https://github.com/axelhufford/the-proportional-house/blob/main/LICENSE"
                target="_blank"
                rel="noopener noreferrer"
                className="whitespace-nowrap underline underline-offset-2 hover:text-brand-navy transition-colors"
              >
                MIT License
              </a>
            </span>
            <span className="text-center sm:text-right">
              A website by Axel Hufford ·{' '}
              <a
                href="https://axelhufford.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-brand-navy transition-colors"
              >
                axelhufford.com
              </a>
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-x-3 gap-y-1 text-stone-500">
            <span className="text-center sm:text-right">
              Also by Axel Hufford:{' '}
              <a
                href="https://timesplacesandmanner.org"
                target="_blank"
                rel="noopener noreferrer"
                className="whitespace-nowrap underline underline-offset-2 hover:text-brand-navy transition-colors"
              >
                Times, Places and Manner
              </a>
              {' · '}
              <a
                href="https://goodbehaviour.org"
                target="_blank"
                rel="noopener noreferrer"
                className="whitespace-nowrap underline underline-offset-2 hover:text-brand-navy transition-colors"
              >
                Good Behaviour
              </a>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function isStaleData(generatedAt: string, staleHours: number): boolean {
  const generated = Date.parse(generatedAt);
  if (Number.isNaN(generated)) return false;
  const ageHours = (Date.now() - generated) / (1000 * 60 * 60);
  return ageHours > staleHours;
}
