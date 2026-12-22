import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Topology } from 'topojson-specification';
import { RankingRow } from '../components/RankingRow';
import { Reveal } from '../components/Reveal';
import { StateTable } from '../components/StateTable';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { ROUTE_META } from '../lib/routeMeta';
import { buildStateSilhouettes } from '../lib/stateSilhouettes';
import { withHouseVote2024 } from '../lib/houseVote2024';
import { fetchJson } from '../lib/fetchJson';
import { easternDate } from '../lib/election';
import { PageLoadError, PageLoading } from '../lib/pageStatus';
import type { ProjectionPayload, StateProjection } from '../lib/types';

/**
 * /rankings: four boards and the full table, none of which use the 2026
 * results, so every title or caption says which election it does use:
 *   1. Most distorted delegations elected in 2024 (votes-vs-seats gap)
 *   2. Biggest D gains, final projection against the 2024 House
 *   3. Biggest R gains, same comparison
 *   4. Most one-sided delegations elected in 2024 (single-party sweeps)
 *
 * All four are derived client-side from /data/projection.json. Each
 * leaderboard emits a JSON-LD ItemList schema so Google can render the rankings as rich SERP results.
 *
 * Routing rationale: this page is read-heavy and indexable, so the URL
 * design (/rankings, anchor IDs per board) supports deep linking from
 * tweets, articles, etc.
 */
const TOP_N = 10;

interface Leaderboard {
  id: string;
  title: string;
  blurb: string;
  rows: { state: StateProjection; rank: number; caption?: string }[];
}

/**
 * States that gain seats, most first. States level with the tenth are kept, and
 * equal gains share a rank: cutting at ten would drop some of a tie by name.
 */
export function rankGains(states: StateProjection[], party: 'D' | 'R') {
  const seats = party === 'D' ? 'd_seats' : 'r_seats';
  const gains = states
    .map((state) => ({ state, gain: state.projected[seats] - state.actual[seats] }))
    .filter((x) => x.gain > 0)
    .sort((a, b) => b.gain - a.gain || a.state.name.localeCompare(b.state.name));
  const cutoff = gains[TOP_N - 1]?.gain ?? 0;
  return gains
    .filter((x) => x.gain >= cutoff)
    .map((x) => ({ ...x, rank: gains.findIndex((g) => g.gain === x.gain) + 1 }));
}

export function Rankings() {
  useDocumentTitle(
    ROUTE_META['/rankings'].title,
    ROUTE_META['/rankings'].description,
    ROUTE_META['/rankings'].canonicalPath,
  );

  const [payload, setPayload] = useState<ProjectionPayload | null>(null);
  const [topology, setTopology] = useState<Topology | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchJson<ProjectionPayload>('/data/projection.json')
      .then(setPayload)
      .catch((e) => {
        console.error(e);
        setError(true);
      });
  }, []);

  // Topology drives the per-row state silhouettes. Fetched separately (and
  // best-effort) so a slow/failed map file never blocks the leaderboards —
  // rows just render without their shape chip until it resolves.
  useEffect(() => {
    fetchJson<Topology>('/data/states-10m.json')
      .then(setTopology)
      .catch(() => setTopology(null));
  }, []);

  const silhouettes = useMemo(
    () => (topology ? buildStateSilhouettes(topology) : null),
    [topology],
  );

  const leaderboards = useMemo<Leaderboard[] | null>(() => {
    if (!payload) return null;

    // One seat can't be split, so single-seat states are left out of boards 1
    // and 4. The blurbs say so: the table below does list them.
    const multiSeat = payload.states.filter((s) => s.seats > 1);

    // Board 1: D share of the seats elected in 2024 against the D share of the
    // 2024 vote. Largest absolute gap first.
    const mostDistorted = multiSeat
      .map((s) => {
        const actualDPct = s.actual.d_seats / s.seats;
        const gap = actualDPct - s.baseline_2024.d_share;
        return { state: s, gap };
      })
      .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
      .slice(0, TOP_N)
      .map(({ state, gap }, i) => {
        const pctPts = Math.round(Math.abs(gap) * 100);
        const towardParty = gap > 0 ? 'Democrats' : 'Republicans';
        return {
          state,
          rank: i + 1,
          caption: `${pctPts}-point gap between vote share and seat share in 2024, in favor of ${towardParty}`,
        };
      });

    // Boards 2 & 3: seats gained in the final projection over the 2024 House.
    const gainRows = (party: 'D' | 'R') =>
      rankGains(payload.states, party).map(({ state, rank, gain }) => ({
        state,
        rank,
        caption: `${gain} more ${party === 'D' ? 'Democratic' : 'Republican'} ${gain === 1 ? 'seat' : 'seats'} than in 2024`,
      }));

    // Board 4: states where one party won every seat in 2024, ordered by the
    // other party's vote share.
    const sweeps = multiSeat
      .map((s) => {
        const allD = s.actual.d_seats === s.seats;
        const allR = s.actual.r_seats === s.seats;
        if (!allD && !allR) return null;
        const losingShare = allD ? s.baseline_2024.r_share : s.baseline_2024.d_share;
        const losingParty = allD ? 'Republicans' : 'Democrats';
        return { state: s, losingShare, losingParty };
      })
      .filter((x): x is { state: StateProjection; losingShare: number; losingParty: string } => x !== null)
      .sort((a, b) => b.losingShare - a.losingShare);
    const oneSided = sweeps.slice(0, TOP_N).map(({ state, losingShare, losingParty }, i) => ({
      state,
      rank: i + 1,
      caption: `All-${state.actual.d_seats === state.seats ? 'D' : 'R'} delegation. ${losingParty} got ${Math.round(losingShare * 100)}% of the 2024 House vote and no seats`,
    }));

    return [
      {
        id: 'most-distorted-today',
        title: 'Most distorted delegations elected in 2024',
        blurb: 'States where the share of seats won in 2024 was furthest from the share of the statewide House vote. States with a single seat are left out, because one seat can’t be split.',
        rows: mostDistorted,
      },
      {
        id: 'biggest-d-gains',
        title: 'Biggest projected Democratic gains under PR',
        blurb: 'States where Democrats would gain the most seats over the delegation elected in 2024 if seats followed the statewide vote in the final projection. Tied states share a rank.',
        rows: gainRows('D'),
      },
      {
        id: 'biggest-r-gains',
        title: 'Biggest projected Republican gains under PR',
        blurb: 'States where Republicans would gain the most seats over the delegation elected in 2024 if seats followed the statewide vote in the final projection. Tied states share a rank.',
        rows: gainRows('R'),
      },
      {
        id: 'most-one-sided',
        title: 'Most one-sided delegations elected in 2024',
        blurb: `States with two or more seats where one party won every seat in 2024.${
          sweeps.length > TOP_N
            ? ` There were ${sweeps.length}; these are the ${TOP_N} where the other party’s share of the vote was largest.`
            : ''
        }`,
        rows: oneSided,
      },
    ];
  }, [payload]);

  // JSON-LD ItemList per leaderboard. Google uses these for rich result
  // rendering. Each item points at its /state/{code} page so the schema
  // matches the visible link target.
  const jsonLd = useMemo(() => {
    if (!leaderboards) return null;
    return leaderboards.map((board) => ({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: board.title,
      itemListElement: board.rows.map(({ state }, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `https://proportionalhouse.org/state/${state.code.toLowerCase()}`,
        name: state.name,
      })),
    }));
  }, [leaderboards]);

  if (error) return <PageLoadError />;
  if (!payload || !leaderboards) return <PageLoading />;

  return (
    <article className="max-w-3xl mx-auto px-6 py-8">
      <h1 className="font-serif text-3xl sm:text-4xl font-medium text-brand-navy tracking-tight">
        House rankings under proportional representation
      </h1>
      <p className="mt-3 text-stone-700 leading-relaxed">
        These rankings use the 2024 election and the final projection, published {easternDate(payload.meta.generated_at, 'long')}, not
        the 2026 results. They show the delegations furthest from the statewide vote in 2024, the largest projected gains
        for each party under proportional representation (PR), and the most one-sided delegations. Select a state to see
        its 2026 results.
      </p>
      <nav aria-label="Rankings sections" className="mt-5 flex flex-wrap gap-2 text-sm">
        {leaderboards.map((b) => (
          <a
            key={b.id}
            href={`#${b.id}`}
            className="px-3 py-1.5 rounded-full border border-stone-200 bg-white text-stone-700 hover:border-brand-navy/40 hover:text-brand-navy transition-colors"
          >
            {b.title}
          </a>
        ))}
        <a
          href="#all-states"
          className="px-3 py-1.5 rounded-full border border-stone-200 bg-white text-stone-700 hover:border-brand-navy/40 hover:text-brand-navy transition-colors"
        >
          All 50 delegations
        </a>
      </nav>

      {leaderboards.map((board) => (
        <section key={board.id} id={board.id} className="mt-10 scroll-mt-6">
          <Reveal>
            <h2 className="font-serif text-2xl text-brand-navy tracking-tight">{board.title}</h2>
            <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">{board.blurb}</p>
            {board.rows.length === 0 ? (
              <p className="mt-4 text-sm text-stone-500 italic">
                No states to show.
              </p>
            ) : (
              <ol className="mt-4 space-y-2 list-none p-0">
                {board.rows.map((row) => (
                  <li key={row.state.fips}>
                    <RankingRow
                      rank={row.rank}
                      state={row.state}
                      caption={row.caption}
                      silhouette={silhouettes?.get(row.state.fips)}
                    />
                  </li>
                ))}
              </ol>
            )}
          </Reveal>
        </section>
      ))}

      <section id="all-states" className="mt-12 scroll-mt-6">
        <Reveal>
          <h2 className="font-serif text-2xl text-brand-navy tracking-tight">All 50 delegations</h2>
          <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">
            Every state. Select a column heading to sort, or a state to see its 2026 results.
          </p>
          <div className="mt-4">
            <StateTable states={withHouseVote2024(payload).states} />
          </div>
        </Reveal>
      </section>

      <p className="mt-10 text-sm text-stone-500">
        See how seats are allocated on the{' '}
        <Link to="/methodology" className="underline hover:text-brand-navy">Methodology page</Link>.
      </p>

      {jsonLd?.map((schema, i) => (
        <script
          key={i}
          type="application/ld+json"
          // The schema object is JSON we built ourselves; safe to stringify and inject.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      ))}
    </article>
  );
}
