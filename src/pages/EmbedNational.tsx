import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Topology } from 'topojson-specification';
import { USMap } from '../components/Map';
import { MapLegend } from '../components/MapLegend';
import { useEmbedHeightSync } from '../lib/embedPostMessage';
import { isFrozen, projectionCopy } from '../lib/election';
import { hasResults, resultsStatusLabel, resultsToProjectionPayload } from '../lib/results';
import { embedSourceLine } from '../lib/embedSources';
import { fmtMargin, fmtSigned, sandboxMargin } from '../lib/format';
import { cycleToProjectionPayload } from '../lib/retrospective';
import { recomputeWithSwing } from '../lib/swing';
import { withHouseVote2024 } from '../lib/houseVote2024';
import { fetchJson } from '../lib/fetchJson';
import type { ProjectionPayload, ResultsPayload, RetrospectivesPayload, ViewMode, ColorMode } from '../lib/types';

/**
 * /embed/national — chrome-less map + headline numbers for iframe embedding.
 *
 * No nav, no footer, no toggle UI. URL params still control the data
 * variant so host pages can pin the embed to a specific view:
 *   ?view=current|retrospective|sandbox|results
 *   ?color=balance|distortion
 *   ?ballot=<margin>   (sandbox only; one that prints like the polling average is the average)
 *   ?year=<cycle>      (retrospective only; 2024 if absent or unknown)
 *
 * Posts its height to the parent window via postMessage so the host can
 * size the iframe correctly. See `embedPostMessage.ts` for the protocol.
 */

const VIEW_MODES: ViewMode[] = ['current', 'retrospective', 'sandbox'];
const COLOR_MODES: ColorMode[] = ['balance', 'distortion'];

function parseViewMode(raw: string | null): ViewMode {
  return raw && (VIEW_MODES as string[]).includes(raw) ? (raw as ViewMode) : 'current';
}
function parseColorMode(raw: string | null): ColorMode {
  return raw && (COLOR_MODES as string[]).includes(raw) ? (raw as ColorMode) : 'balance';
}
function parseBallot(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < -15 || n > 15) return null;
  return Math.round(n * 10) / 10;
}
/** Fixed, so an embed pasted without ?year= never changes the election it shows. */
const RETRO_DEFAULT_YEAR = 2024;
function parseYear(raw: string | null): number {
  const n = raw ? Number(raw) : NaN;
  return Number.isInteger(n) ? n : RETRO_DEFAULT_YEAR;
}

export function EmbedNational() {
  const [searchParams] = useSearchParams();
  const viewMode = parseViewMode(searchParams.get('view'));
  const colorMode = parseColorMode(searchParams.get('color'));
  const ballotParam = parseBallot(searchParams.get('ballot'));
  const yearParam = parseYear(searchParams.get('year'));
  // ?view=results: the election results once votes are counted. Until then
  // (or if the results file can't load) it shows the Current view, so an
  // embed placed ahead of election night works before and after.
  const wantsResults = searchParams.get('view') === 'results';

  const [payload, setPayload] = useState<ProjectionPayload | null>(null);
  const [results, setResults] = useState<ResultsPayload | null>(null);
  const [resultsFailed, setResultsFailed] = useState(false);
  const [retros, setRetros] = useState<RetrospectivesPayload | null>(null);
  const [topology, setTopology] = useState<Topology | null>(null);
  const [error, setError] = useState(false);

  // Embeds shouldn't claim canonical authority — point crawlers at the
  // full app. Side-effect set on mount since the static index.html
  // canonical defaults to the homepage.
  useEffect(() => {
    const existing = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const target = 'https://proportionalhouse.org/';
    if (existing) existing.href = target;
  }, []);

  useEffect(() => {
    Promise.all([
      fetchJson<ProjectionPayload>('/data/projection.json'),
      fetchJson<Topology>('/data/states-10m.json'),
    ])
      .then(([proj, topo]) => {
        setPayload(proj);
        setTopology(topo);
      })
      .catch((e) => {
        console.error(e);
        setError(true);
      });
  }, []);

  const resultsCycle = payload && isFrozen(payload.meta) ? payload.meta.election?.cycle : undefined;
  useEffect(() => {
    if (!wantsResults || !resultsCycle) return;
    fetchJson<ResultsPayload>(`/data/results_${resultsCycle}.json`)
      .then(setResults)
      .catch(() => setResultsFailed(true));
  }, [wantsResults, resultsCycle]);
  const showResults = wantsResults && hasResults(results);

  // 2024 comes with the projection (its baseline); earlier cycles need their
  // own file. If that can't load, say so: another year's numbers would be wrong
  // in an article about this one.
  const needsRetros = viewMode === 'retrospective' && yearParam !== RETRO_DEFAULT_YEAR;
  useEffect(() => {
    if (!needsRetros) return;
    fetchJson<RetrospectivesPayload>('/data/retrospectives.json')
      .then(setRetros)
      .catch((e) => {
        console.error(e);
        setError(true);
      });
  }, [needsRetros]);
  const retroCycle = needsRetros ? retros?.cycles[String(yearParam)] : undefined;
  const retroYear = retroCycle ? yearParam : RETRO_DEFAULT_YEAR;

  // Wait for the file the view asks for rather than flash other numbers first.
  const waiting =
    (wantsResults && !!resultsCycle && !results && !resultsFailed) || (needsRetros && !retros);

  const effectivePayload = useMemo<ProjectionPayload | null>(() => {
    if (!payload) return null;
    if (showResults && results) return resultsToProjectionPayload(results, payload);
    if (viewMode === 'current') return payload;
    if (viewMode === 'retrospective') {
      return retroCycle ? cycleToProjectionPayload(retroCycle, retroYear) : recomputeWithSwing(withHouseVote2024(payload), 0);
    }
    const ballot = sandboxMargin(ballotParam, payload.meta.generic_ballot_margin);
    const swing = ballot - payload.meta.baseline_2024_margin;
    return recomputeWithSwing(payload, swing);
  }, [payload, viewMode, ballotParam, showResults, results, retroCycle, retroYear]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  useEmbedHeightSync(containerRef);

  if (error) {
    return (
      <div ref={containerRef} className="p-6 text-sm text-red-700">
        Couldn’t load the numbers. Try refreshing the page.
      </div>
    );
  }

  if (!payload || !effectivePayload || !topology || waiting) {
    return (
      <div ref={containerRef} className="p-6 text-sm text-stone-500 text-center">
        Loading…
      </div>
    );
  }

  const { national, meta } = effectivePayload;
  const dGain = national.projected.d_seats - national.actual.d_seats;
  const average = payload.meta.generic_ballot_margin;
  const ballot = sandboxMargin(ballotParam, average);
  // Embeds live in other people's articles, written about the projection, so
  // after the election freeze the Current view keeps showing it — labeled as
  // the final projection, with a pointer to the results.
  const copy = projectionCopy(meta);
  const isRetro = viewMode === 'retrospective';
  const margin = fmtMargin(ballot);
  const modeLabel = showResults && results
    ? `${results.meta.cycle} results · ${resultsStatusLabel(results)}`
    : isRetro
      ? `${retroYear} Retrospective`
      : viewMode === 'sandbox'
        ? `Hypothetical · ${margin === 'Tie' ? 'Tied' : margin} national vote`
        : `${copy.frozen ? 'Final projection' : 'Current polling'} · ${fmtMargin(meta.generic_ballot_margin)}`;

  // Every race called and every state's vote in: only then are the two seat
  // splits complete, and the gap between them a finding.
  const complete =
    !showResults || !results || (results.meta.all_called && results.national.under_pr.pending_seats === 0);
  const electedYear = showResults && results ? results.meta.cycle : isRetro ? retroYear : 2024;
  const electedLabel = `${showResults && results && !results.meta.all_called ? 'Called so far' : 'As elected'} (${electedYear})`;
  const prLabel = showResults && results
    ? complete ? `Under PR (${results.meta.cycle} vote)` : 'Under PR (votes counted)'
    : isRetro
      ? `Under PR (${retroYear} vote)`
      : 'Projected under PR';

  return (
    <div ref={containerRef} role="main" className="relative bg-white text-stone-900 font-sans p-4">
      <div className="pb-3 border-b border-stone-200">
        <div className="text-xs uppercase tracking-wider text-stone-500 font-medium">{modeLabel}</div>
        <h1 className="font-serif text-xl mt-0.5 text-brand-navy">U.S. House under proportional representation</h1>
        {copy.frozen && viewMode === 'current' && !showResults && (
          <p className="mt-1 text-xs text-stone-600">
            The final projection{copy.frozenOn ? `, published ${copy.frozenOn}` : ''}.{' '}
            <a
              href="https://proportionalhouse.org/?utm_source=embed"
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-navy underline underline-offset-2"
            >
              See the {copy.cycle} results →
            </a>
          </p>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
        <SummaryStat label={prLabel} d={national.projected.d_seats} r={national.projected.r_seats} />
        <SummaryStat label={electedLabel} d={national.actual.d_seats} r={national.actual.r_seats} />
        <div>
          <div className="text-[10px] uppercase tracking-wider text-stone-500 font-medium">
            Difference
          </div>
          <div className="text-base sm:text-lg font-semibold mt-0.5 tabular-nums whitespace-nowrap">
            {!complete ? (
              <span className="text-stone-500 text-sm">Counting</span>
            ) : dGain === 0 ? (
              <span className="text-stone-500">±0</span>
            ) : (
              <span className={dGain > 0 ? 'text-dem' : 'text-rep'}>
                {dGain > 0
                  ? `${fmtSigned(dGain)} D / ${fmtSigned(-dGain)} R`
                  : `${fmtSigned(-dGain)} R / ${fmtSigned(dGain)} D`}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 bg-white">
        <USMap
          topology={topology}
          states={effectivePayload.states}
          colorMode={colorMode}
          selectedFips={null}
          retroYear={isRetro ? retroYear : undefined}
          // No onSelect: the embed has no panel to open, so its states aren't
          // buttons. The table below carries the same numbers.
        />
        <div className="sr-only">
          <table>
            <caption>House seats by state: {electedLabel}, and {prLabel}.</caption>
            <thead>
              <tr>
                <th scope="col">State</th>
                <th scope="col">Seats</th>
                <th scope="col">{electedLabel}</th>
                <th scope="col">{prLabel}</th>
              </tr>
            </thead>
            <tbody>
              {[...effectivePayload.states].sort((a, b) => a.name.localeCompare(b.name)).map((s) => (
                <tr key={s.fips}>
                  <th scope="row">{s.name}</th>
                  <td>{s.seats}</td>
                  <td>Democratic {s.actual.d_seats}, Republican {s.actual.r_seats}</td>
                  <td>
                    {s.result?.status === 'pending'
                      ? 'No votes counted yet'
                      : `Democratic ${s.projected.d_seats}, Republican ${s.projected.r_seats}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <MapLegend mode={colorMode} />
      </div>

      <div className="mt-3 pt-2 border-t border-stone-200 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-stone-500">
        <span>
          {embedSourceLine(
            showResults && results
              ? { view: 'results', certified: results.meta.all_certified, states: 'all' }
              : isRetro
                ? { view: 'retrospective', year: retroYear }
                : viewMode === 'sandbox' && ballot !== average
                  ? { view: 'hypothetical' }
                  : { view: 'projection' },
          )}
        </span>
        <a
          href="https://proportionalhouse.org/?utm_source=embed"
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

function SummaryStat({ label, d, r }: { label: string; d: number; r: number }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-stone-500 font-medium">{label}</div>
      <div className="text-base sm:text-lg font-semibold mt-0.5 tabular-nums whitespace-nowrap">
        <span className="text-dem">D {d}</span>
        <span className="text-stone-500"> / </span>
        <span className="text-rep">R {r}</span>
      </div>
    </div>
  );
}
