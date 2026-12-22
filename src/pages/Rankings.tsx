import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Topology } from 'topojson-specification';
import { RankingRow } from '../components/RankingRow';
import { Reveal } from '../components/Reveal';
import { StateTable } from '../components/StateTable';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { ROUTE_META } from '../lib/routeMeta';
import { buildStateSilhouettes } from '../lib/stateSilhouettes';
import { fetchJson } from '../lib/fetchJson';
import { seatCount } from '../lib/format';
import { PageLoadError, PageLoading } from '../lib/pageStatus';
import { mostDistorted, RANKINGS_CYCLE, rankedStates, rankGains, sweeps, type Ranked } from '../lib/rankings';
import type { ResultsPayload } from '../lib/types';

/**
 * /rankings: four boards and the full table, all comparing the House elected in
 * RANKINGS_CYCLE with proportional representation of the same vote:
 *   1. Most distorted delegations (votes-vs-seats gap)
 *   2. Most seats gained by Democrats under PR
 *   3. Most seats gained by Republicans under PR
 *   4. Delegations one party won outright
 *
 * All are derived client-side from /data/results_<cycle>.json (lib/rankings).
 * Each board emits a JSON-LD ItemList schema so Google can render the rankings
 * as rich SERP results.
 *
 * Routing rationale: this page is read-heavy and indexable, so the URL
 * design (/rankings, anchor IDs per board) supports deep linking from
 * tweets, articles, etc.
 */
interface Leaderboard {
  id: string;
  title: string;
  blurb: string;
  rows: (Ranked & { caption: string })[];
}

/** One decimal: several of the leaders are within a point of each other. */
const tenths = (share: number) => (share * 100).toFixed(1);
const names = new Intl.ListFormat('en-US');

export function Rankings() {
  useDocumentTitle(
    ROUTE_META['/rankings'].title,
    ROUTE_META['/rankings'].description,
    ROUTE_META['/rankings'].canonicalPath,
  );

  const [results, setResults] = useState<ResultsPayload | null>(null);
  const [topology, setTopology] = useState<Topology | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchJson<ResultsPayload>(`/data/results_${RANKINGS_CYCLE}.json`)
      .then(setResults)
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

  const states = useMemo(() => (results ? rankedStates(results) : null), [results]);
  const leaderboards = useMemo<Leaderboard[] | null>(() => {
    if (!states) return null;
    const year = RANKINGS_CYCLE;
    const gainRows = (party: 'D' | 'R') =>
      rankGains(states, party).map((r) => ({
        ...r,
        caption: `${party === 'D' ? 'Democrats' : 'Republicans'} would gain ${seatCount(r.gain)}`,
      }));

    return [
      {
        id: 'most-distorted-today',
        title: `Most distorted delegations elected in ${year}`,
        blurb: `States where a party’s share of the seats won in ${year} was furthest from its share of the statewide two-party House vote, ranked before rounding. States with a single seat are left out, because one seat can’t be split.`,
        rows: mostDistorted(states).map((r) => ({
          ...r,
          caption: `${tenths(Math.abs(r.gap))}-point gap between vote share and seat share, in favor of ${r.gap > 0 ? 'Democrats' : 'Republicans'}`,
        })),
      },
      {
        id: 'biggest-d-gains',
        title: 'Biggest Democratic gains under PR',
        blurb: `States where Democrats would hold the most additional seats if each delegation matched the ${year} vote. Tied states share a rank.`,
        rows: gainRows('D'),
      },
      {
        id: 'biggest-r-gains',
        title: 'Biggest Republican gains under PR',
        blurb: `States where Republicans would hold the most additional seats if each delegation matched the ${year} vote. Tied states share a rank.`,
        rows: gainRows('R'),
      },
      {
        id: 'most-one-sided',
        title: `Most one-sided delegations elected in ${year}`,
        blurb: `Every state with two or more seats where one party won them all in ${year}, starting with the largest vote share that won no seats, ranked before rounding.`,
        rows: sweeps(states).map((r) => ({
          ...r,
          caption: `All-${r.winner} delegation. ${r.winner === 'D' ? 'Republicans' : 'Democrats'} got ${tenths(r.losingShare)}% of the two-party vote and no seats`,
        })),
      },
    ];
  }, [states]);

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
  if (!states || !leaderboards) return <PageLoading />;
  const provisional = states.filter((s) => s.provisional).map((s) => s.name);

  return (
    <article className="max-w-3xl mx-auto px-6 py-8">
      <h1 className="font-serif text-3xl sm:text-4xl font-medium text-brand-navy tracking-tight">
        House rankings under proportional representation
      </h1>
      <p className="mt-3 text-stone-700 leading-relaxed">
        These rankings compare the U.S. House delegations voters elected in {RANKINGS_CYCLE} with the seats each party
        would hold under proportional representation (PR), where a state’s seats follow its statewide House vote. Select
        a state for its full results.
      </p>
      <p className="mt-3 text-sm text-stone-600 leading-relaxed">
        {provisional.length > 0 &&
          (provisional.length <= 5
            ? `The vote in ${names.format(provisional)} is provisional until ${provisional.length === 1 ? 'the state certifies' : 'those states certify'}, so some rankings can still change. `
            : `The vote in ${provisional.length} states is provisional until they certify, so some rankings can still change. `)}
        Vote shares count only votes for Democrats and Republicans, as cast. Where just one of those parties received
        votes, the race raises that party’s share; a race with no recorded vote adds nothing.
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
                      caption={row.state.provisional ? `${row.caption} (provisional)` : row.caption}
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
            Every state. Select a column heading to sort, or a state for its full results.
          </p>
          <div className="mt-4">
            <StateTable states={states} />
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
