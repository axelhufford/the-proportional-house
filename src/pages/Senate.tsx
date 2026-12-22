import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { geoAlbersUsa, geoPath } from 'd3-geo';
import { feature, merge } from 'topojson-client';
import type { FeatureCollection, Geometry } from 'geojson';
import type { GeometryCollection, MultiPolygon, Polygon, Topology } from 'topojson-specification';
import { MAP_H, MAP_W, MapSpace, MapTooltip } from '../components/MapTooltip';
import { Reveal } from '../components/Reveal';
import { ScrollArea } from '../components/ScrollArea';
import { distortionColor } from '../lib/colors';
import { fetchJson } from '../lib/fetchJson';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { ROUTE_META, datasetSchema } from '../lib/routeMeta';
import { PageLoadError, PageLoading } from '../lib/pageStatus';
import type { SenatePayload, SenateState } from '../lib/types';

const OVER_COLOR = '#5e3c99'; // purple — overrepresented (small states)
const UNDER_COLOR = '#e66101'; // orange — underrepresented (big states)

const fmt = (n: number) => n.toLocaleString('en-US');
/** Always three decimals, so the table's figures line up: 9.02 → "9.020×". */
const fmtIndex = (n: number) => `${n.toFixed(3)}×`;

/** representation_index (~0.17–11.5) → a diverging signal in [-1, 1], log-scaled
 *  around the national average (1.0). index 8× → +1 (deep purple), 1/8× → −1 (deep orange). */
function repSignal(index: number): number {
  return Math.max(-1, Math.min(1, Math.log2(index) / 3));
}

export function Senate() {
  useDocumentTitle(
    ROUTE_META['/senate'].title,
    ROUTE_META['/senate'].description,
    ROUTE_META['/senate'].canonicalPath,
  );

  const [data, setData] = useState<SenatePayload | null>(null);
  const [topology, setTopology] = useState<Topology | null>(null);
  const [noMap, setNoMap] = useState(false);
  const [error, setError] = useState(false);
  const [n, setN] = useState<number | null>(null); // # of smallest states selected

  useEffect(() => {
    fetchJson<SenatePayload>('/data/senate.json')
      .then((d) => {
        setData(d);
        setN(d.majority.states_needed); // open at the majority threshold
      })
      .catch((e) => {
        console.error(e);
        setError(true);
      });
    fetchJson<Topology>('/data/states-10m.json').then(setTopology).catch(() => setNoMap(true));
  }, []);

  const sortedAsc = useMemo(
    () => (data ? [...data.states].sort((a, b) => a.population - b.population) : []),
    [data],
  );

  if (error) return <PageLoadError />;
  if (!data || n == null) return <PageLoading />;

  const selected = sortedAsc.slice(0, n);
  const selectedCodes = new Set(selected.map((s) => s.code));
  const cumSenators = selected.reduce((a, s) => a + s.senators, 0);
  const cumPop = selected.reduce((a, s) => a + s.population, 0);
  const cumShare = cumPop / data.meta.total_population;
  const isMajority = cumSenators >= 51;

  const stateName = (code: string) => data.states.find((s) => s.code === code)?.name ?? code;
  const perSenator = (code: string) => data.states.find((s) => s.code === code)?.people_per_senator ?? 0;
  const byRep = [...data.states].sort((a, b) => b.representation_index - a.representation_index);
  const over = byRep.slice(0, 6);
  const under = byRep.slice(-6).reverse();

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-10">
      <header className="max-w-3xl">
        <p className="text-xs uppercase tracking-wider text-stone-500 font-medium">An experiment</p>
        <h1 className="mt-1 font-serif text-3xl sm:text-4xl font-medium text-brand-navy tracking-tight">
          The Senate’s malapportionment
        </h1>
        <p className="mt-3 text-stone-600 leading-relaxed">
          Every state elects two senators, whatever its population. A resident of{' '}
          <strong>{stateName(data.meta.most_overrepresented)}</strong> has about{' '}
          <strong>{data.meta.ratio_extremes}×</strong> the Senate representation of a resident of{' '}
          {stateName(data.meta.most_underrepresented)}. The{' '}
          <strong>{data.majority.states_needed} smallest states</strong> have{' '}
          <strong>{(data.majority.population_share * 100).toFixed(0)}%</strong> of the population and elect{' '}
          {data.majority.senators} senators, a majority.
        </p>
      </header>

      {/* Build-a-majority interactive + representation map */}
      <Reveal className="relative z-10">
        <div className="mt-8 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
          <h2 className="font-serif text-xl text-brand-navy">Build a Senate majority from the smallest states</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Add states from least to most populous and see what share of the population elects 51 of 100 senators.
          </p>

          <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="flex-1">
              <input
                type="range"
                min={1}
                max={50}
                value={n}
                onChange={(e) => setN(Number(e.target.value))}
                className="w-full accent-brand-navy"
                aria-label="Number of smallest states included"
              />
              <div className="flex justify-between text-[11px] text-stone-500 mt-1">
                <span>1 state</span>
                <span>50 states</span>
              </div>
              <button
                onClick={() => setN(data.majority.states_needed)}
                className="mt-2 text-xs underline text-stone-500 hover:text-brand-navy"
              >
                Jump to a 51-seat majority
              </button>
            </div>
            <div className="sm:w-56 text-sm tabular-nums">
              <div>
                <span className="font-semibold">{n}</span> {n === 50 ? 'states' : n === 1 ? 'smallest state' : 'smallest states'}
              </div>
              <div className="mt-0.5">
                <span className={'font-semibold ' + (isMajority ? 'text-brand-navy' : 'text-stone-700')}>
                  {cumSenators}
                </span>{' '}
                of 100 senators
              </div>
              <div className="mt-0.5">
                <span className="font-semibold">{(cumShare * 100).toFixed(1)}%</span> of the U.S. population
              </div>
            </div>
          </div>

          <div
            className={
              'mt-4 rounded-lg px-4 py-3 text-sm ' +
              (isMajority ? 'bg-amber-50 border border-amber-200 text-amber-900' : 'bg-stone-50 border border-stone-200 text-stone-700')
            }
          >
            {n === 50 ? (
              <>All 50 states elect all 100 senators.</>
            ) : isMajority ? (
              <>
                The <strong>{n} smallest states</strong> elect {cumSenators} of 100 senators, a majority, with{' '}
                <strong>{(cumShare * 100).toFixed(1)}%</strong> of the population.
              </>
            ) : (
              <>
                {cumSenators} senators, {(cumShare * 100).toFixed(1)}% of the population. Add{' '}
                {Math.ceil((51 - cumSenators) / 2)} more {Math.ceil((51 - cumSenators) / 2) === 1 ? 'state' : 'states'} to
                reach a 51-seat majority.
              </>
            )}
          </div>

          <div className="print:break-inside-avoid print:max-w-[33rem]">
            {topology ? (
              <SenateMap topology={topology} states={data.states} highlight={selectedCodes} />
            ) : (
              !noMap && <MapSpace />
            )}

            {/* legend */}
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-stone-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: OVER_COLOR }} /> overrepresented (small states)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: UNDER_COLOR }} /> underrepresented (large states)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm border-2 border-brand-navy bg-white" /> in your selection
              </span>
            </div>
          </div>
        </div>
      </Reveal>

      {/* Rankings */}
      <Reveal>
        <div className="mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
          <h2 className="font-serif text-xl text-brand-navy">Most and least represented states</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Senate representation per person, relative to the national average (1 senator per{' '}
            {fmt(data.meta.national_people_per_senator)} people).
          </p>
          <div className="mt-4 grid sm:grid-cols-2 gap-x-8 gap-y-6">
            <RepTable title="Most overrepresented" states={over} color={OVER_COLOR} />
            <RepTable title="Most underrepresented" states={under} color={UNDER_COLOR} />
          </div>
        </div>
      </Reveal>

      {/* Plain-language explainer. People reach this page searching for what
        * malapportionment means, so answer that directly, using the page's own data. */}
      <Reveal>
        <section
          className="mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6"
          aria-labelledby="what-is-malapportionment"
        >
          <h2 id="what-is-malapportionment" className="font-serif text-xl text-brand-navy">
            What is malapportionment?
          </h2>
          <div className="mt-3 space-y-3 text-sm text-stone-700 leading-relaxed max-w-3xl">
            <p>
              <strong>Malapportionment</strong> is when electoral districts with very different populations
              elect the same number of representatives, so a vote in a less populous district carries more
              weight than a vote in a more populous one.
            </p>
            <h3 className="font-semibold text-stone-900 pt-1">Why is the Senate malapportioned?</h3>
            <p>
              The Constitution gives every state two senators, whatever its population, and Article V says no
              state can be deprived of its equal Senate representation without its consent. So{' '}
              {stateName(data.meta.most_overrepresented)}, with {fmt(perSenator(data.meta.most_overrepresented))}{' '}
              people per senator, and {stateName(data.meta.most_underrepresented)}, with{' '}
              {fmt(perSenator(data.meta.most_underrepresented))}, have the same two votes.
            </p>
            <h3 className="font-semibold text-stone-900 pt-1">How is it measured here?</h3>
            <p>
              Each state’s representation index is the national average of {fmt(data.meta.national_people_per_senator)}{' '}
              people per senator divided by the state’s own people per senator. An index of 1 is average
              representation; above 1 means each resident has more Senate representation than average, below 1
              means less.
            </p>
            <h3 className="font-semibold text-stone-900 pt-1">Is the House malapportioned too?</h3>
            <p>
              Much less. House seats are reapportioned among the states after every census, and since{' '}
              <em>Wesberry v. Sanders</em> (1964) districts within a state must have roughly equal populations.
              What remains comes from rounding to whole seats and the one-seat minimum for every state. The
              larger gap in the House, between votes and seats, comes from electing one member per district.
              That is what <Link to="/" className="underline">the rest of this site</Link> measures.
            </p>
          </div>
        </section>
      </Reveal>

      <footer className="mt-6 text-xs text-stone-500 leading-relaxed max-w-3xl">
        <p>
          Source: {data.meta.source}. Populations are the {data.meta.census_year} Census resident counts. The
          District of Columbia and Puerto Rico have no senators and are left out. This page measures equal state
          representation, which is separate from proportional representation. Changing it would require amending the
          Constitution.
        </p>
      </footer>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            datasetSchema({
              name: 'U.S. Senate malapportionment by state',
              description:
                'U.S. Senate representation per person by state: population, people per senator, and representation relative to the national average.',
              canonicalPath: '/senate',
              dataPath: '/data/senate.json',
            }),
          ),
        }}
      />
    </div>
  );
}

// --- Map -------------------------------------------------------------------

function SenateMap({
  topology,
  states,
  highlight,
}: {
  topology: Topology;
  states: SenateState[];
  highlight: Set<string>;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const byName = useMemo(() => new Map(states.map((s) => [s.name, s])), [states]);
  const geojson = useMemo(
    () => feature(topology, topology.objects.states) as unknown as FeatureCollection<Geometry, { name: string }>,
    [topology],
  );
  const pathGen = useMemo(() => geoPath(geoAlbersUsa().fitSize([MAP_W, MAP_H], geojson)), [geojson]);
  const hovered = hover ? byName.get(hover) ?? null : null;
  // One outline around the whole selected majority, not one per state: where
  // two selected states meet, their border stays white like every other.
  const majorityOutline = useMemo(() => {
    const object = topology.objects.states as GeometryCollection<{ name: string }>;
    const picked = object.geometries.filter((g): g is Polygon<{ name: string }> | MultiPolygon<{ name: string }> => {
      if (g.type !== 'Polygon' && g.type !== 'MultiPolygon') return false;
      const st = g.properties ? byName.get(g.properties.name) : undefined;
      return st ? highlight.has(st.code) : false;
    });
    return picked.length ? pathGen(merge(topology, picked)) || '' : '';
  }, [topology, byName, highlight, pathGen]);
  const hoverFeature = hover ? geojson.features.find((f) => f.properties.name === hover) : undefined;

  return (
    <div className="relative mt-3">
      {/* role="img" omitted deliberately — it would prune the labeled,
        * focusable per-state paths inside from the accessibility tree while
        * leaving them in the tab order. See the note in src/components/Map.tsx.
        * The sr-only table below is the linear fallback. */}
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="w-full h-auto" aria-label="Map of U.S. Senate representation per person by state">
        {geojson.features.map((f, i) => {
          const st = byName.get(f.properties.name);
          const fill = st ? distortionColor(repSignal(st.representation_index)) : '#e5e7eb';
          return (
            <path
              key={i}
              d={pathGen(f) || ''}
              fill={fill}
              stroke="#fff"
              strokeWidth={0.75}
              onMouseEnter={() => setHover(f.properties.name)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(f.properties.name)}
              onBlur={() => setHover(null)}
              tabIndex={st ? 0 : -1}
              role={st ? 'img' : undefined}
              aria-label={
                st
                  ? `${st.name}: ${fmtIndex(st.representation_index)} the national-average Senate representation, ${fmt(st.people_per_senator)} people per senator`
                  : undefined
              }
            />
          );
        })}
        {/* Drawn last so neighbors' white borders can't cover them. */}
        {majorityOutline && (
          <path d={majorityOutline} fill="none" stroke="#1F2E4D" strokeWidth={1.25} strokeLinejoin="round" pointerEvents="none" />
        )}
        {hoverFeature && (
          <path d={pathGen(hoverFeature) || ''} fill="none" stroke="#1F2E4D" strokeWidth={1.5} strokeLinejoin="round" pointerEvents="none" />
        )}
      </svg>

      {/* Screen-reader-only tabular fallback for the map. */}
      <div className="sr-only">
        <table>
          <caption>
            U.S. Senate representation by state: population, people per senator, and representation
            relative to the national average.
          </caption>
          <thead>
            <tr>
              <th scope="col">State</th>
              <th scope="col">Population</th>
              <th scope="col">People per senator</th>
              <th scope="col">Representation vs. national average</th>
            </tr>
          </thead>
          <tbody>
            {[...states]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((s) => (
                <tr key={s.code}>
                  <th scope="row">{s.name}</th>
                  <td>{fmt(s.population)}</td>
                  <td>{fmt(s.people_per_senator)}</td>
                  <td>{fmtIndex(s.representation_index)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {hovered && hoverFeature && (
        <MapTooltip anchor={pathGen.centroid(hoverFeature)} onDismiss={() => setHover(null)}>
          <div className="font-semibold text-stone-900">{hovered.name}</div>
          <div className="text-xs text-stone-500">{fmt(hovered.population)} people</div>
          <div className="mt-1 text-stone-700">{fmt(hovered.people_per_senator)} per senator</div>
          <div className="text-stone-700">
            <span className="font-semibold">{fmtIndex(hovered.representation_index)}</span> the national average
          </div>
        </MapTooltip>
      )}
    </div>
  );
}

// --- Rankings table --------------------------------------------------------

function RepTable({ title, states, color }: { title: string; states: SenateState[]; color: string }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
        <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: color }} aria-hidden="true" />
        {title}
      </h3>
      <ScrollArea label={title} className="mt-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-stone-500 border-b border-stone-200">
              <th scope="col" className="py-1.5 pr-1 sm:pr-2 font-medium align-bottom">State</th>
              <th scope="col" className="py-1.5 px-1 sm:px-2 font-medium text-right align-bottom">Compared with average</th>
              <th scope="col" className="py-1.5 pl-1 sm:pl-2 font-medium text-right align-bottom">People per senator</th>
            </tr>
          </thead>
          <tbody>
            {states.map((s) => (
              <tr key={s.code} className="border-b border-stone-100">
                <th scope="row" className="py-1.5 pr-1 sm:pr-2 text-left font-normal text-stone-800">{s.name}</th>
                <td className="py-1.5 px-1 sm:px-2 text-right tabular-nums font-semibold text-stone-900">
                  {fmtIndex(s.representation_index)}
                </td>
                <td className="py-1.5 pl-1 sm:pl-2 text-right tabular-nums text-stone-500">
                  {fmt(s.people_per_senator)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </div>
  );
}

export default Senate;
