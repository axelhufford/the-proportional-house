import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { StateDetailContent } from '../components/StateDetailContent';
import { useEmbedHeightSync } from '../lib/embedPostMessage';
import { isFrozen, projectionCopy } from '../lib/election';
import { embedSourceLine } from '../lib/embedSources';
import { hasResults, resultsToProjectionPayload } from '../lib/results';
import { fetchJson } from '../lib/fetchJson';
import type { ProjectionPayload, ResultsPayload } from '../lib/types';

/**
 * /embed/state/:code — chrome-less state-detail card for iframe embedding.
 *
 * Renders `StateDetailContent` directly with no shell — no close button,
 * no slide animation, no body-scroll lock. Posts height to the parent.
 *
 * Without parameters it shows the projection, which since the freeze is the
 * final one, and says so: cards pasted before the election sit in articles
 * about it. `?view=results` shows the state's election result once votes are
 * counted, and the projection until then or if the results can't load.
 */
export function EmbedState() {
  const { code } = useParams<{ code: string }>();
  const [searchParams] = useSearchParams();
  const wantsResults = searchParams.get('view') === 'results';
  const [projection, setProjection] = useState<ProjectionPayload | null>(null);
  const [results, setResults] = useState<ResultsPayload | null>(null);
  const [resultsFailed, setResultsFailed] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const existing = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const target = code
      ? `https://proportionalhouse.org/state/${code.toLowerCase()}`
      : 'https://proportionalhouse.org/';
    if (existing) existing.href = target;
  }, [code]);

  useEffect(() => {
    fetchJson<ProjectionPayload>('/data/projection.json')
      .then(setProjection)
      .catch((e) => {
        console.error(e);
        setError(true);
      });
  }, []);

  const resultsCycle = projection && isFrozen(projection.meta) ? projection.meta.election?.cycle : undefined;
  useEffect(() => {
    if (!wantsResults || !resultsCycle) return;
    fetchJson<ResultsPayload>(`/data/results_${resultsCycle}.json`)
      .then(setResults)
      .catch(() => setResultsFailed(true));
  }, [wantsResults, resultsCycle]);
  const waiting = wantsResults && !!resultsCycle && !results && !resultsFailed;

  const payload = useMemo(
    () =>
      projection && wantsResults && hasResults(results)
        ? resultsToProjectionPayload(results, projection)
        : projection,
    [projection, wantsResults, results],
  );

  const state = useMemo(() => {
    if (!payload || !code) return null;
    const upper = code.toUpperCase();
    return payload.states.find((s) => s.code === upper) ?? null;
  }, [payload, code]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  useEmbedHeightSync(containerRef);

  if (error) {
    return (
      <div ref={containerRef} className="p-6 text-sm text-red-700">
        Couldn’t load the numbers. Try refreshing the page.
      </div>
    );
  }

  if (!payload || waiting) {
    return (
      <div ref={containerRef} className="p-6 text-sm text-stone-500 text-center">
        Loading…
      </div>
    );
  }

  if (!state) {
    return (
      <div ref={containerRef} className="p-6 text-sm text-stone-600">
        Unknown state: <code className="font-mono">{code}</code>. Try a two-letter postal code
        like <code className="font-mono">ca</code>.
      </div>
    );
  }

  const copy = projectionCopy(payload.meta);
  const siteUrl = `https://proportionalhouse.org/state/${state.code.toLowerCase()}?utm_source=embed`;
  // A state with no votes counted still shows the projection (labeled as such).
  const showsResult = !!state.result && state.result.status !== 'pending';

  return (
    <div ref={containerRef} role="main" className="bg-white text-stone-900 font-sans">
      {copy.frozen && !state.result && (
        <p className="px-5 pt-4 text-xs text-stone-600">
          The final projection{copy.frozenOn ? `, published ${copy.frozenOn}` : ''}.{' '}
          <a
            href={siteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-navy underline underline-offset-2"
          >
            See the {copy.cycle} result →
          </a>
        </p>
      )}
      <StateDetailContent
        state={state}
        meta={payload.meta}
        allStates={payload.states}
        // Embed has no close affordance — pass a no-op so the typings hold;
        // the controls are hidden anyway.
        onClose={() => {}}
        showHeaderControls={false}
        autoFocusHeading={false}
      />
      <div className="px-5 pb-4 pt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-stone-500 border-t border-stone-100">
        <span>
          {embedSourceLine(
            showsResult
              ? { view: 'results', certified: state.result?.status === 'certified', states: 'one' }
              : { view: 'projection' },
          )}
        </span>
        <a
          href={siteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-brand-navy hover:underline font-medium"
        >
          The Proportional House →
        </a>
      </div>
    </div>
  );
}
