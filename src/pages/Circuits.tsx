import { useEffect, useMemo, useState } from 'react';
import { geoAlbersUsa, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { FeatureCollection, Geometry } from 'geojson';
import type { Topology } from 'topojson-specification';
import { MAP_H, MAP_W, MapSpace, MapTooltip } from '../components/MapTooltip';
import { Reveal } from '../components/Reveal';
import { ScrollArea } from '../components/ScrollArea';
import { fetchJson } from '../lib/fetchJson';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { ROUTE_META, datasetSchema } from '../lib/routeMeta';
import { PageLoadError, PageLoading } from '../lib/pageStatus';
import type { CircuitsGroup, CircuitsPayload } from '../lib/types';

type CircuitView = 'current' | 'rebalanced';

// 13-color qualitative palette; circuits that touch need colors that differ clearly.
const PALETTE = [
  '#4e79a7', '#f28e2b', '#59a14f', '#e15759', '#76b7b2', '#edc948', '#b07aa1',
  '#ff9da7', '#9c755f', '#4b5563', '#d37295', '#a0cbe8', '#8cd17d',
];
const DC_COLOR = '#9aa0a6'; // neutral gray — the D.C. Circuit is the special case

const fmt = (n: number) => n.toLocaleString('en-US');
/** "2026-06-04" → "June 4, 2026" (a calendar date, so read and shown in UTC). */
const fmtDay = (day: string) =>
  new Date(day).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const fmtM = (n: number) => `${(n / 1e6).toFixed(1)} million`;

function ViewToggle({ value, onChange }: { value: CircuitView; onChange: (v: CircuitView) => void }) {
  return (
    <div className="inline-flex shrink-0 rounded-md border border-stone-200 overflow-hidden text-xs whitespace-nowrap" role="group" aria-label="Current or rebalanced circuits">
      {(['current', 'rebalanced'] as const).map((v) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={'px-3 py-1 transition-colors ' + (value === v ? 'bg-brand-navy text-white' : 'bg-white text-stone-600 hover:bg-stone-50')}
        >
          {v === 'current' ? 'Today' : 'Rebalanced'}
        </button>
      ))}
    </div>
  );
}

/** Map circuit id → color (DC always gray; others by their order in the group). */
function colorMap(group: CircuitsGroup): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  for (const c of group.circuits) {
    out[c.id] = c.id === 'DC' || c.id === 'dc' ? DC_COLOR : PALETTE[i++ % PALETTE.length];
  }
  return out;
}

export function Circuits() {
  useDocumentTitle(
    ROUTE_META['/circuits'].title,
    ROUTE_META['/circuits'].description,
    ROUTE_META['/circuits'].canonicalPath,
  );

  const [data, setData] = useState<CircuitsPayload | null>(null);
  const [topology, setTopology] = useState<Topology | null>(null);
  const [noMap, setNoMap] = useState(false);
  const [error, setError] = useState(false);
  const [view, setView] = useState<CircuitView>('current');
  const [showSeniors, setShowSeniors] = useState(false);

  useEffect(() => {
    fetchJson<CircuitsPayload>('/data/circuits.json')
      .then(setData)
      .catch((e) => {
        console.error(e);
        setError(true);
      });
    fetchJson<Topology>('/data/states-10m.json').then(setTopology).catch(() => setNoMap(true));
  }, []);

  const group = data ? data[view] : null;
  const colors = useMemo(() => (group ? colorMap(group) : {}), [group]);

  if (error) return <PageLoadError />;
  if (!data || !group) return <PageLoading />;

  const cur = data.current.disparity;
  const reb = data.rebalanced.disparity;
  const rows = [...group.circuits].sort((a, b) => b.population - a.population);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-10">
      <header className="max-w-3xl">
        <p className="text-xs uppercase tracking-wider text-stone-500 font-medium">An experiment</p>
        <h1 className="mt-1 font-serif text-3xl sm:text-4xl font-medium text-brand-navy tracking-tight">
          The federal circuit map
        </h1>
        <p className="mt-3 text-stone-600 leading-relaxed">
          The U.S. Courts of Appeals are divided into circuits of very different sizes. The{' '}
          <strong>{cur.max.label}</strong> covers <strong>{fmtM(cur.max.population)}</strong> people, about 1 in 5
          Americans. The <strong>{cur.min.label}</strong> covers {fmtM(cur.min.population)}, a{' '}
          <strong>{cur.ratio}×</strong> gap (leaving out the D.C. Circuit, which mostly hears federal-government
          cases). A <strong>rebalanced</strong> example cuts the gap to <strong>{reb.ratio}×</strong> and evens out the
          number of people per judge. A circuit’s workload depends on its cases, not its population, so this is an
          illustration, not a proposal.
        </p>
      </header>

      <Reveal className="relative z-10">
        <div className="mt-8 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
          <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl text-brand-navy">
                {view === 'current' ? 'Today’s circuits' : 'A rebalanced map'}
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                {view === 'current'
                  ? 'Each state is colored by its circuit. The 9th covers nine western states and has by far the most people.'
                  : 'One illustrative redraw into contiguous circuits with more equal populations. None has more people than California, which is its own circuit.'}
              </p>
            </div>
            <ViewToggle value={view} onChange={setView} />
          </div>

          {topology ? (
            <CircuitMap topology={topology} group={group} colors={colors} showSeniors={showSeniors} view={view} />
          ) : (
            !noMap && <MapSpace />
          )}
        </div>
      </Reveal>

      <Reveal>
        <div className="mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
          <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
            <h2 className="font-serif text-xl text-brand-navy">
              {view === 'current' ? 'Today’s circuits, by the numbers' : 'The rebalanced circuits'}
            </h2>
            <div className="inline-flex shrink-0 rounded-md border border-stone-200 overflow-hidden text-xs whitespace-nowrap" role="group" aria-label="Count active judges only, or include senior judges">
              {(['active', 'senior'] as const).map((v) => {
                const on = (v === 'senior') === showSeniors;
                return (
                  <button
                    key={v}
                    onClick={() => setShowSeniors(v === 'senior')}
                    aria-pressed={on}
                    className={'px-3 py-1 transition-colors ' + (on ? 'bg-brand-navy text-white' : 'bg-white text-stone-600 hover:bg-stone-50')}
                  >
                    {v === 'senior' ? '+ Senior' : 'Active'}
                  </button>
                );
              })}
            </div>
          </div>
          {showSeniors && (
            <p className="text-xs text-stone-500 mt-1">
              Includes the {data.meta.total_senior_judges} senior circuit judges (semi-retired, still hearing cases) as of{' '}
              {fmtDay(data.meta.senior_judges_as_of)}. They carry reduced caseloads, so these figures make each judge’s
              share look smaller than it is.
            </p>
          )}
          <ScrollArea label="Circuits by population and judges" className="mt-3">
            <table className="w-full text-[13px] max-[359px]:text-xs sm:text-sm">
              <thead className="text-xs max-[359px]:text-[11px] sm:text-sm">
                <tr className="text-left text-stone-500 border-b border-stone-200">
                  <th scope="col" className="py-1.5 pr-1 sm:pr-3 font-medium align-bottom">Circuit</th>
                  <th scope="col" className="py-1.5 px-1 sm:px-2 font-medium text-right align-bottom">Population</th>
                  <th scope="col" className="py-1.5 px-1 sm:px-2 font-medium text-right align-bottom">{showSeniors ? 'Judges (active + senior)' : 'Active judges'}</th>
                  <th scope="col" className="py-1.5 pl-2 max-[374px]:pl-1 font-medium text-right align-bottom">People per judge</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const isDC = c.id === 'DC' || c.id === 'dc';
                  const judges = c.active_judges + (showSeniors ? c.senior_judges : 0);
                  const ppj = judges > 0 ? Math.round(c.population / judges) : null;
                  return (
                    <tr key={c.id} className="border-b border-stone-100">
                      <th scope="row" className="py-1.5 pr-1 sm:pr-3 text-left font-normal">
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: colors[c.id] }} />
                          <span className="text-stone-800">{c.label}</span>
                        </span>
                        <span className="block text-[11px] text-stone-500 ml-[18px]">{c.states.join('\u00a0· ')}</span>
                      </th>
                      <td className="py-1.5 px-1 sm:px-2 text-right tabular-nums text-stone-700">{fmt(c.population)}</td>
                      <td className="py-1.5 px-1 sm:px-2 text-right tabular-nums text-stone-700">
                        {judges}
                        {showSeniors && <span className="block text-[11px] text-stone-500">{c.active_judges} + {c.senior_judges}</span>}
                      </td>
                      <td className="py-1.5 pl-2 max-[374px]:pl-1 text-right tabular-nums text-stone-700">
                        {ppj ? fmt(ppj) : '—'}
                        {isDC && <span className="block text-[11px] text-stone-500">federal cases</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollArea>
        </div>
      </Reveal>

      <footer className="mt-6 text-xs text-stone-500 leading-relaxed max-w-3xl">
        <p>
          Circuit composition: {data.meta.composition_source}. Authorized active judgeships: {data.meta.judgeships_source}.
          Senior judges: {data.meta.senior_judges_source} (as of {fmtDay(data.meta.senior_judges_as_of)}).
          Populations: {data.meta.population_source}. The Federal Circuit, which is not geographic, is left out. The
          D.C. Circuit mostly hears cases involving the federal government, so its people per judge can’t be compared
          with the others. Puerto Rico (1st Circuit) is included; Guam, the Northern Mariana Islands and the U.S.
          Virgin Islands are not.
        </p>
      </footer>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            datasetSchema({
              name: 'U.S. Courts of Appeals circuits by population and judges',
              description:
                'Each U.S. federal judicial circuit by population and authorized judgeships, with people-per-judge ratios, plus an illustrative redraw into circuits with more equal populations.',
              canonicalPath: '/circuits',
              dataPath: '/data/circuits.json',
            }),
          ),
        }}
      />
    </div>
  );
}

// --- Map -------------------------------------------------------------------

function CircuitMap({
  topology,
  group,
  colors,
  showSeniors,
  view,
}: {
  topology: Topology;
  group: CircuitsGroup;
  colors: Record<string, string>;
  showSeniors: boolean;
  view: CircuitView;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const labelByState = useMemo(() => {
    const m = new Map<string, { circuit: string; population: number; active: number; senior: number }>();
    for (const c of group.circuits) {
      for (const code of c.states) {
        m.set(code, { circuit: c.label, population: c.population, active: c.active_judges, senior: c.senior_judges });
      }
    }
    return m;
  }, [group]);

  // states-10m features carry a 2-digit FIPS id and a name; we color by postal
  // code, so map name → postal via the by_state keys is indirect. Use FIPS→code.
  const geojson = useMemo(
    () => feature(topology, topology.objects.states) as unknown as FeatureCollection<Geometry, { name: string }>,
    [topology],
  );
  const pathGen = useMemo(() => geoPath(geoAlbersUsa().fitSize([MAP_W, MAP_H], geojson)), [geojson]);

  const codeForName = (name: string) => NAME_TO_CODE[name];
  const hovered = hover ? labelByState.get(codeForName(hover) ?? '') ?? null : null;
  const hoverFeature = hover ? geojson.features.find((f) => f.properties.name === hover) : undefined;

  // Screen-reader / keyboard tabular fallback: every mapped state with its
  // circuit, circuit population, and people per judge (respecting the seniors
  // toggle). Mirrors what a sighted user reads by hovering each state.
  const srRows = geojson.features
    .map((f) => {
      const info = labelByState.get(codeForName(f.properties.name) ?? '');
      return info ? { name: f.properties.name, ...info } : null;
    })
    .filter(
      (r): r is { name: string; circuit: string; population: number; active: number; senior: number } =>
        r !== null,
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const peoplePerJudge = (population: number, active: number, senior: number) => {
    const judges = active + (showSeniors ? senior : 0);
    return judges > 0 ? Math.round(population / judges) : null;
  };

  return (
    <div className="relative mt-3">
      {/* role="img" omitted deliberately — it would prune the labeled,
        * focusable per-state paths from the accessibility tree while leaving
        * them in the tab order. See the note in src/components/Map.tsx. */}
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="w-full h-auto" aria-label="Map of the U.S. courts of appeals circuits by state">
        {geojson.features.map((f, i) => {
          const code = codeForName(f.properties.name);
          const cid = code ? group.by_state[code] : undefined;
          const info = code ? labelByState.get(code) : undefined;
          const fill = cid ? colors[cid] : '#e5e7eb';
          const ppj = info ? peoplePerJudge(info.population, info.active, info.senior) : null;
          const aria = info
            ? `${f.properties.name}: ${info.circuit}, ${fmt(info.population)} people${
                ppj ? `, ${fmt(ppj)} per judge` : ''
              }`
            : undefined;
          return (
            <path
              key={i}
              d={pathGen(f) || ''}
              fill={fill}
              stroke="#fff"
              strokeWidth={0.75}
              className="transition-[fill] duration-150"
              onMouseEnter={() => setHover(f.properties.name)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(f.properties.name)}
              onBlur={() => setHover(null)}
              tabIndex={info ? 0 : -1}
              role={info ? 'img' : undefined}
              aria-label={aria}
            />
          );
        })}
        {/* Hover outline last, so neighbors' white borders can't cover it. */}
        {hoverFeature && (
          <path
            d={pathGen(hoverFeature) || ''}
            fill="none"
            stroke="#1F2E4D"
            strokeWidth={1.5}
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}
      </svg>

      {/* Screen-reader-only tabular fallback for the map. */}
      <div className="sr-only">
        <table>
          <caption>
            {view === 'current' ? 'Today’s' : 'Rebalanced'} U.S. courts of appeals circuits: the circuit,
            total circuit population, and people per {showSeniors ? 'active or senior ' : ''}judge for each state.
          </caption>
          <thead>
            <tr>
              <th scope="col">State</th>
              <th scope="col">Circuit</th>
              <th scope="col">Circuit population</th>
              <th scope="col">People per judge</th>
            </tr>
          </thead>
          <tbody>
            {srRows.map((r) => {
              const ppj = peoplePerJudge(r.population, r.active, r.senior);
              return (
                <tr key={r.name}>
                  <th scope="row">{r.name}</th>
                  <td>{r.circuit}</td>
                  <td>{fmt(r.population)}</td>
                  <td>{ppj ? fmt(ppj) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {hovered && hoverFeature && (
        <MapTooltip anchor={pathGen.centroid(hoverFeature)} onDismiss={() => setHover(null)}>
          <div className="font-semibold text-stone-900">{hover}</div>
          <div className="text-stone-700 mt-0.5">{hovered.circuit}</div>
          {(() => {
            const judges = hovered.active + (showSeniors ? hovered.senior : 0);
            return (
              <div className="text-xs text-stone-500 mt-1">
                {fmt(hovered.population)} people{judges ? ` · ${fmt(Math.round(hovered.population / judges))} per judge` : ''}
              </div>
            );
          })()}
        </MapTooltip>
      )}
    </div>
  );
}

// states-10m features use full state names; we key data by postal code.
const NAME_TO_CODE: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO',
  Connecticut: 'CT', Delaware: 'DE', 'District of Columbia': 'DC', Florida: 'FL', Georgia: 'GA',
  Hawaii: 'HI', Idaho: 'ID',
  Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA',
  Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN',
  Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV',
  'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY',
  'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR',
  Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD',
  Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Vermont: 'VT', Virginia: 'VA', Washington: 'WA',
  'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
};

export default Circuits;
