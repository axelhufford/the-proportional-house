import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { geoAlbersUsa, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { FeatureCollection, Geometry } from 'geojson';
import type { Topology } from 'topojson-specification';
import { Hemicycle, type HemicycleParty } from '../components/Hemicycle';
import { MAP_H, MAP_W, MapSpace, MapTooltip } from '../components/MapTooltip';
import { Reveal } from '../components/Reveal';
import { ScrollArea } from '../components/ScrollArea';
import { allocateN, type AllocationMethod } from '../lib/allocation';
import { balanceColor } from '../lib/colors';
import { fetchJson } from '../lib/fetchJson';
import { PARTY_D, PARTY_R } from '../lib/parties';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { ROUTE_META, datasetSchema } from '../lib/routeMeta';
import { PageLoadError, PageLoading } from '../lib/pageStatus';
import type { ECCandidate, ECCycle, ECStateResult, ElectoralCollegePayload } from '../lib/types';

const D_COLOR = PARTY_D.color;
const R_COLOR = PARTY_R.color;
// Distinct, color-blind-friendly hues for third parties, assigned in order of
// electors won (so the most consequential third party is most distinct).
const OTHER_PALETTE = ['#059669', '#CA8A04', '#7c3aed', '#0891b2', '#db2777', '#65a30d'];

const METHODS: { id: AllocationMethod; label: string }[] = [
  { id: 'sainte-lague', label: 'Sainte-Laguë' },
  { id: 'dhondt', label: 'D’Hondt' },
  { id: 'hamilton', label: 'Hamilton' },
];

/** Fuller names than the source file records. */
const DISPLAY_NAMES: Record<string, string> = { 'Robert F. Kennedy': 'Robert F. Kennedy Jr.' };

/** "Al Gore" → "Gore", "Robert F. Kennedy Jr." → "Kennedy". */
function lastName(name: string): string {
  return name.replace(/ (Jr\.|Sr\.|II|III)$/, '').split(' ').slice(-1)[0];
}

/** "D 3 / R 1"; null when one party took every electoral vote. */
export function splitLabel(split: ECStateResult['actual_split']): string | null {
  if (!split) return null;
  const parts = (['D', 'R', 'O'] as const).filter((party) => split[party] > 0);
  if (parts.length < 2) return null;
  return parts.map((party) => `${party}\u00a0${split[party]}`).join('\u00a0/\u00a0');
}

interface ComputedCandidate {
  name: string;
  party: 'D' | 'R' | 'O';
  electors: number;
  color: string;
}

interface ComputedState {
  code: string;
  name: string;
  ev: number;
  actual_winner_party: 'D' | 'R' | 'O';
  /** Maine and Nebraska in years they split by district; otherwise null. */
  actual_split: ECStateResult['actual_split'];
  candidates: (ECCandidate & { electors: number })[];
  dEl: number;
  rEl: number;
}

interface Computed {
  states: ComputedState[];
  candidates: ComputedCandidate[]; // national, electors > 0, sorted desc
  byParty: Record<'D' | 'R' | 'O', number>;
  leader: ComputedCandidate;
  noMajority: boolean;
  majorityGap: number;
}

/** Re-allocate a whole cycle client-side for the chosen method (the data ships
 *  per-state candidate votes precisely so this toggle is faithful). */
export function computeCycle(cycle: ECCycle, method: AllocationMethod): Computed {
  const states: ComputedState[] = cycle.states.map((s) => {
    const electors = allocateN({ seats: s.ev, votes: s.candidates.map((c) => c.votes) }, method);
    const cands = s.candidates.map((c, i) => ({ ...c, name: DISPLAY_NAMES[c.name] ?? c.name, electors: electors[i] }));
    let dEl = 0;
    let rEl = 0;
    for (const c of cands) {
      if (c.party === 'D') dEl += c.electors;
      else if (c.party === 'R') rEl += c.electors;
    }
    return { code: s.code, name: s.name, ev: s.ev, actual_winner_party: s.actual_winner_party, actual_split: s.actual_split, candidates: cands, dEl, rEl };
  });

  const byParty: Record<'D' | 'R' | 'O', number> = { D: 0, R: 0, O: 0 };
  const byName = new Map<string, { name: string; party: 'D' | 'R' | 'O'; electors: number }>();
  for (const s of states) {
    for (const c of s.candidates) {
      byParty[c.party] += c.electors;
      if (c.electors > 0) {
        const rec = byName.get(c.name) ?? { name: c.name, party: c.party, electors: 0 };
        rec.electors += c.electors;
        byName.set(c.name, rec);
      }
    }
  }

  const sorted = [...byName.values()].sort((a, b) => b.electors - a.electors);
  let otherIdx = 0;
  const candidates: ComputedCandidate[] = sorted.map((c) => ({
    ...c,
    color: c.party === 'D' ? D_COLOR : c.party === 'R' ? R_COLOR : OTHER_PALETTE[otherIdx++ % OTHER_PALETTE.length],
  }));
  // `byName` only collects candidates with electors > 0, so a cycle whose
  // states all allocate zero (or a malformed `states` array) leaves this empty.
  // Reading candidates[0].electors then threw and replaced the whole page with
  // the generic error screen.
  const leader = candidates[0] ?? { name: '—', party: 'O' as const, electors: 0, color: OTHER_PALETTE[0] };
  const noMajority = leader.electors < cycle.majority;
  return { states, candidates, byParty, leader, noMajority, majorityGap: cycle.majority - leader.electors };
}

/** Hemicycle order: Democrats on the left, third parties in the middle (by
 *  size), Republicans on the right — so the 538-dot arc reads left-to-right. */
function hemicycleParties(c: Computed): HemicycleParty[] {
  const d = c.candidates.filter((x) => x.party === 'D');
  const r = c.candidates.filter((x) => x.party === 'R');
  const o = c.candidates.filter((x) => x.party === 'O');
  return [...d, ...o, ...r].map((x) => ({ id: x.name, color: x.color, seats: x.electors, label: x.name }));
}

type ECView = 'proportional' | 'actual';

/** Segmented Proportional⇄Actual switch (used independently by the hemicycle and the map). */
function ViewToggle({ value, onChange, label }: { value: ECView; onChange: (v: ECView) => void; label: string }) {
  return (
    <div className="inline-flex shrink-0 rounded-md border border-stone-200 overflow-hidden text-xs whitespace-nowrap" role="group" aria-label={label}>
      {(['proportional', 'actual'] as const).map((v) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={'px-3 py-1 transition-colors ' + (value === v ? 'bg-brand-navy text-white' : 'bg-white text-stone-600 hover:bg-stone-50')}
        >
          {v === 'proportional' ? 'Proportional' : 'Actual'}
        </button>
      ))}
    </div>
  );
}

export function ElectoralCollege() {
  useDocumentTitle(
    ROUTE_META['/electoral-college'].title,
    ROUTE_META['/electoral-college'].description,
    ROUTE_META['/electoral-college'].canonicalPath,
  );

  const [payload, setPayload] = useState<ElectoralCollegePayload | null>(null);
  const [topology, setTopology] = useState<Topology | null>(null);
  const [noMap, setNoMap] = useState(false);
  const [error, setError] = useState(false);
  const [year, setYear] = useState<number | null>(null);
  const [method, setMethod] = useState<AllocationMethod>('sainte-lague');
  // Independent Proportional⇄Actual toggles for the hemicycle and the map.
  const [hemiView, setHemiView] = useState<'proportional' | 'actual'>('proportional');
  const [mapView, setMapView] = useState<'proportional' | 'actual'>('proportional');

  useEffect(() => {
    fetchJson<ElectoralCollegePayload>('/data/electoral_college.json')
      .then((p) => {
        setPayload(p);
        // Default to the most recent cycle that actually has data. Taking the
        // last entry of meta.cycles blindly meant a year listed in meta but
        // missing from p.cycles left the page stuck on "Loading…" forever,
        // with no error path.
        const usable = [...p.meta.cycles].reverse().find((y) => p.cycles[String(y)]);
        if (usable == null) {
          throw new Error('electoral_college.json lists no cycle with data.');
        }
        setYear(usable);
      })
      .catch((e) => {
        console.error(e);
        setError(true);
      });
    fetchJson<Topology>('/data/states-10m.json')
      .then(setTopology)
      .catch(() => setNoMap(true)); // map is best-effort; table still works
  }, []);

  const cycle = payload && year != null ? payload.cycles[String(year)] : null;
  const computed = useMemo(() => (cycle ? computeCycle(cycle, method) : null), [cycle, method]);

  // Which years have no majority depends on the method, so the year markers
  // follow the method buttons. The introduction names Sainte-Laguë.
  const noMajorityYears = useMemo(
    () =>
      new Set(
        payload?.meta.cycles.filter((y) => {
          const c = payload.cycles[String(y)];
          return c && computeCycle(c, method).noMajority;
        }),
      ),
    [payload, method],
  );

  if (error) return <PageLoadError />;
  if (!payload || !cycle || !computed || year == null) return <PageLoading />;

  const sainteLagueCount = payload.series.filter((s) => s.no_majority).length;
  const methodLabel = METHODS.find((m) => m.id === method)!.label;
  const leadTie =
    computed.candidates.length >= 2 && computed.candidates[0].electors === computed.candidates[1].electors;

  // Actual (winner-take-all) view: only D and R ever won electoral votes 1976-2024.
  const dCand = computed.candidates.find((c) => c.party === 'D');
  const rCand = computed.candidates.find((c) => c.party === 'R');
  const dName = dCand?.name ?? 'Democrat';
  const rName = rCand?.name ?? 'Republican';
  const aD = cycle.actual.by_party.D;
  const aR = cycle.actual.by_party.R;
  const actualWinnerD = cycle.actual.winner_party === 'D';
  const splitStates = computed.states.filter((s) => splitLabel(s.actual_split));
  const actualParties: HemicycleParty[] = [
    { id: 'D', color: D_COLOR, seats: aD, label: dName },
    { id: 'R', color: R_COLOR, seats: aR, label: rName },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-10">
      <header className="max-w-3xl">
        <p className="text-xs uppercase tracking-wider text-stone-500 font-medium">An experiment</p>
        <h1 className="mt-1 font-serif text-3xl sm:text-4xl font-medium text-brand-navy tracking-tight">
          The Proportional Electoral College
        </h1>
        <p className="mt-3 text-stone-600 leading-relaxed">
          What if every state split its electoral votes in proportion to its popular vote instead of giving
          them all to the winner? In <strong>{sainteLagueCount} of the {payload.series.length}</strong> presidential
          elections since {payload.series[0].year}, no candidate would have reached 270, and the House would have chosen
          the president. That count uses the Sainte-Laguë method, which rounds each state’s vote shares to whole
          electoral votes (<Link className="underline hover:text-brand-navy" to="/methodology#sainte-lague">how it
          works</Link>). The figures use official state results.
        </p>
      </header>

      {/* Cycle selector */}
      <div className="mt-8">
        <div className="text-xs uppercase tracking-wider text-stone-500 font-medium mb-2">Election</div>
        <div className="flex flex-wrap gap-1.5">
          {payload.meta.cycles.map((y) => {
            const nm = noMajorityYears.has(y);
            const active = y === year;
            return (
              <button
                key={y}
                onClick={() => setYear(y)}
                className={
                  'relative px-2.5 py-1.5 rounded-md text-sm tabular-nums transition-colors ' +
                  (active
                    ? 'bg-brand-navy text-white'
                    : 'bg-white text-stone-700 border border-stone-200 hover:border-brand-navy')
                }
                aria-pressed={active}
                title={nm ? `${y}: no candidate reaches 270 (${methodLabel})` : String(y)}
              >
                {y}
                {nm && (
                  <span
                    className={'absolute -top-1 -right-1 w-2 h-2 rounded-full ' + (active ? 'bg-amber-300' : 'bg-amber-500')}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-xs text-stone-500">
          <span className="inline-block w-2 h-2 rounded-full bg-amber-500 align-middle" aria-hidden="true" /> marks the
          {' '}{noMajorityYears.size} elections in which no candidate reaches 270 under {methodLabel}.
        </p>
      </div>

      {/* Result summary + hemicycle */}
      <Reveal>
        <div className="mt-6 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl text-brand-navy">{year}</h2>
              <p className="text-sm text-stone-500 mt-0.5">
                Actual result:{' '}
                <span className={actualWinnerD ? 'text-dem' : 'text-rep'}>
                  {actualWinnerD ? dName : rName}
                </span>{' '}
                won, <span className="whitespace-nowrap">D {aD} / R {aR}</span>
              </p>
            </div>
            <div className="flex flex-col items-start sm:items-end gap-2">
              <ViewToggle value={hemiView} onChange={setHemiView} label="Hemicycle: proportional or actual" />
              {/* Shown in both views: the map and table below use the method too. */}
              <div className="flex flex-wrap items-center gap-1 text-xs" role="group" aria-label="Allocation method">
                <span className="text-stone-500 mr-0.5">Method</span>
                {METHODS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMethod(m.id)}
                    className={
                      'px-2 py-1 rounded-md border transition-colors ' +
                      (method === m.id
                        ? 'bg-brand-navy text-white border-brand-navy'
                        : 'bg-white text-stone-600 border-stone-200 hover:border-brand-navy')
                    }
                    aria-pressed={method === m.id}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {hemiView === 'actual' ? (
            <div className="mt-4 rounded-lg bg-stone-50 border border-stone-200 px-4 py-3">
              <p className="text-stone-800">
                <span className={(actualWinnerD ? 'text-dem' : 'text-rep') + ' font-semibold'}>
                  {actualWinnerD ? dName : rName}
                </span>{' '}
                won the Electoral College with {actualWinnerD ? aD : aR} electoral votes ({actualWinnerD ? rName : dName}{' '}
                {actualWinnerD ? aR : aD}).
              </p>
            </div>
          ) : computed.noMajority ? (
            <div className="mt-4 rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
              <p className="text-amber-900 font-medium">
                No candidate reaches 270. The election would go to the U.S. House.
              </p>
              <p className="text-amber-800 text-sm mt-0.5">
                {leadTie ? (
                  <>
                    {computed.candidates[0].name} and {computed.candidates[1].name} tie at{' '}
                    {computed.leader.electors} electoral votes, {computed.majorityGap} short of 270.
                  </>
                ) : (
                  <>
                    {computed.leader.name} leads with {computed.leader.electors} electoral votes,{' '}
                    {computed.majorityGap} short of 270.
                  </>
                )}{' '}
                Under the 12th Amendment, the House would choose the president (one vote per state
                delegation).
              </p>
            </div>
          ) : (
            <div className="mt-4 rounded-lg bg-stone-50 border border-stone-200 px-4 py-3">
              <p className="text-stone-800">
                <span style={{ color: computed.leader.color }} className="font-semibold">
                  {computed.leader.name}
                </span>{' '}
                wins with {computed.leader.electors} electoral votes.
              </p>
            </div>
          )}

          <div className="mt-4">
            <Hemicycle
              parties={hemiView === 'proportional' ? hemicycleParties(computed) : actualParties}
              ariaLabel={
                hemiView === 'proportional'
                  ? `Proportional Electoral College, ${year}: ${computed.candidates
                      .map((c) => `${c.name} ${c.electors}`)
                      .join(', ')}. 270 needed for a majority.`
                  : `Actual Electoral College, ${year}: ${dName} ${aD}, ${rName} ${aR}.`
              }
            />
          </div>

          {/* National per-candidate breakdown */}
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
            {(hemiView === 'proportional'
              ? computed.candidates
              : [
                  { name: dName, color: D_COLOR, electors: aD, party: 'D' as const },
                  { name: rName, color: R_COLOR, electors: aR, party: 'R' as const },
                ].sort((a, b) => b.electors - a.electors)
            ).map((c) => (
              <span key={c.name} className="inline-flex flex-wrap items-center gap-x-1.5">
                <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: c.color }} aria-hidden="true" />
                <span className="text-stone-700">{c.name}</span>
                <span className="font-semibold tabular-nums text-stone-900">{c.electors}</span>
                {c.party === 'O' && <span className="text-xs text-stone-500">(third-party)</span>}
              </span>
            ))}
          </div>
        </div>
      </Reveal>

      {/* Map + table */}
      <Reveal className="relative z-10">
        <div className="mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="font-serif text-xl text-brand-navy">State by state</h2>
            <ViewToggle value={mapView} onChange={setMapView} label="Map: proportional or actual" />
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            {mapView === 'proportional' ? (
              <>
                Shaded by the difference between Democratic and Republican electoral votes. Hover over or tap a
                state for its split. Maine and Nebraska are divided by their statewide vote here, like every
                other state.
              </>
            ) : (
              <>
                The statewide winner in each state.
                {splitStates.length > 0 &&
                  ` ${splitStates.map((s) => s.name).join(' and ')} split ${
                    splitStates.length > 1 ? 'their' : 'its'
                  } electoral votes by congressional district in ${year}.`}
              </>
            )}
          </p>
          {topology ? (
            <ECMap topology={topology} states={computed.states} view={mapView} />
          ) : (
            !noMap && <MapSpace />
          )}
          <ECMapKey view={mapView} />
          <ECTable states={computed.states} />
        </div>
      </Reveal>

      <footer className="mt-6 text-xs text-stone-500 leading-relaxed max-w-3xl">
        <p>
          Sources: {payload.meta.sources['1976-1996']}; {payload.meta.sources['2000-2024']}; electoral
          votes from the {payload.meta.sources['electoral_votes']}. The actual totals include the
          district votes in Maine and Nebraska, and count every elector for the candidate they were pledged
          to. Ballots recorded as blank, scattered or unattributed are left out. Candidates who win no
          electoral votes are not listed.
        </p>
      </footer>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            datasetSchema({
              name: 'The Proportional Electoral College, 1976–2024',
              description:
                'Every U.S. presidential election since 1976 recomputed as if each state allocated its electoral votes in proportion to its popular vote instead of winner-take-all, with each state’s split and how often no candidate reaches 270.',
              canonicalPath: '/electoral-college',
              dataPath: '/data/electoral_college.json',
            }),
          ),
        }}
      />
    </div>
  );
}

// --- Map -------------------------------------------------------------------

function ECMap({ topology, states, view }: { topology: Topology; states: ComputedState[]; view: ECView }) {
  const [hover, setHover] = useState<string | null>(null);
  const byName = useMemo(() => new Map(states.map((s) => [s.name, s])), [states]);

  const geojson = useMemo(
    () => feature(topology, topology.objects.states) as unknown as FeatureCollection<Geometry, { name: string }>,
    [topology],
  );
  const pathGen = useMemo(() => geoPath(geoAlbersUsa().fitSize([MAP_W, MAP_H], geojson)), [geojson]);

  const hovered = hover ? byName.get(hover) ?? null : null;
  const hoverFeature = hover ? geojson.features.find((f) => f.properties.name === hover) : undefined;
  const actualFill = (p: 'D' | 'R' | 'O') => (p === 'D' ? D_COLOR : p === 'R' ? R_COLOR : '#d6d3d1');

  return (
    <div className="relative mt-3">
      {/* role="img" omitted deliberately — see the note in src/components/Map.tsx. */}
      <svg
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        className="w-full h-auto"
        aria-label={
          view === 'proportional'
            ? 'Map of the Proportional Electoral College result by state'
            : 'Map of the actual Electoral College result by state'
        }
      >
        {geojson.features.map((f, i) => {
          const st = byName.get(f.properties.name);
          let fill = '#e5e7eb';
          if (st) {
            fill =
              view === 'actual'
                ? actualFill(st.actual_winner_party)
                : balanceColor(st.ev > 0 ? (st.dEl - st.rEl) / st.ev : 0);
          }
          const aria = !st
            ? undefined
            : view === 'actual'
              ? `${st.name}: ${
                  splitLabel(st.actual_split) ??
                  (st.actual_winner_party === 'D' ? 'Democrat' : st.actual_winner_party === 'R' ? 'Republican' : 'third party') + ' won'
                } (${st.ev} electoral votes)`
              : `${st.name}: ${st.candidates
                  .filter((c) => c.electors > 0)
                  .map((c) => `${c.name} ${c.electors}`)
                  .join(', ')} (${st.ev} electoral votes)`;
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
              tabIndex={st ? 0 : -1}
              role={st ? 'img' : undefined}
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
      {hovered && hoverFeature && (
        <MapTooltip anchor={pathGen.centroid(hoverFeature)} onDismiss={() => setHover(null)}>
          <div className="font-semibold text-stone-900">{hovered.name}</div>
          <div className="text-xs text-stone-500">{hovered.ev} electoral votes</div>
          {view === 'actual' ? (
            <div className="mt-1 text-stone-700">
              {splitLabel(hovered.actual_split) ? 'Statewide winner:' : 'Winner:'}{' '}
              <span className={hovered.actual_winner_party === 'D' ? 'text-dem font-medium' : 'text-rep font-medium'}>
                {hovered.actual_winner_party === 'D' ? 'Democrat' : hovered.actual_winner_party === 'R' ? 'Republican' : '—'}
              </span>
              {splitLabel(hovered.actual_split) && (
                <div className="text-xs">Split by district: {splitLabel(hovered.actual_split)}</div>
              )}
            </div>
          ) : (
            <div className="mt-1 space-y-0.5">
              {hovered.candidates.filter((c) => c.electors > 0).map((c) => (
                <div key={c.name} className="flex justify-between gap-3">
                  <span className="text-stone-700">{c.name}</span>
                  <span className="font-semibold tabular-nums">{c.electors}</span>
                </div>
              ))}
            </div>
          )}
        </MapTooltip>
      )}
    </div>
  );
}

/** What the map colors mean; the scale samples the map's own color function. */
function ECMapKey({ view }: { view: ECView }) {
  if (view === 'actual') {
    return (
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-stone-600">
        {[
          { label: 'Democrat won', color: D_COLOR },
          { label: 'Republican won', color: R_COLOR },
        ].map((k) => (
          <span key={k.label} className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: k.color }} aria-hidden="true" />
            {k.label}
          </span>
        ))}
      </div>
    );
  }
  const stops = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map(balanceColor);
  return (
    <div className="mt-2 max-w-md break-inside-avoid">
      <div className="h-3 rounded-full" style={{ background: `linear-gradient(to right, ${stops.join(', ')})` }} aria-hidden="true" />
      <div className="mt-1 flex justify-between gap-2 text-xs text-stone-600">
        <span>More R electoral votes</span>
        <span>Even</span>
        <span className="text-right">More D electoral votes</span>
      </div>
    </div>
  );
}

// --- Table -----------------------------------------------------------------

/** "Harris 10 / Trump 9", or "Clinton 24 · Dole 18 · Perot 4" with three or more. */
function proportionalSplit(s: ComputedState): string {
  const parts = s.candidates.filter((c) => c.electors > 0).map((c) => `${lastName(c.name)}\u00a0${c.electors}`);
  return parts.join(parts.length > 2 ? ' · ' : ' / ');
}

/** "D", or "D 1 / R 4" where the state split its votes by district. */
function ActualVotes({ state }: { state: ComputedState }) {
  const colors = { D: 'text-dem', R: 'text-rep', O: 'text-stone-600' };
  const split = splitLabel(state.actual_split);
  if (!split) {
    const winner = state.actual_winner_party;
    return <span className={colors[winner]}>{winner === 'O' ? '—' : winner}</span>;
  }
  return split.split('\u00a0/\u00a0').map((part, i) => (
    <Fragment key={part}>
      {i > 0 && <span className="text-stone-500">{'\u00a0/ '}</span>}
      <span className={colors[part[0] as 'D' | 'R' | 'O']}>{part}</span>
    </Fragment>
  ));
}

function ECTable({ states }: { states: ComputedState[] }) {
  const rows = useMemo(() => [...states].sort((a, b) => b.ev - a.ev), [states]);
  return (
    <ScrollArea label="Electoral votes by state" className="mt-4">
      {/* Tighter on phones, so that all four columns fit without scrolling. */}
      <table className="w-full text-[13px] max-[359px]:text-xs sm:text-sm">
        <thead className="text-xs max-[359px]:text-[11px] sm:text-sm">
          <tr className="text-left text-stone-500 border-b border-stone-200">
            <th scope="col" className="py-1.5 pr-1 sm:pr-3 font-medium align-bottom">State</th>
            <th scope="col" className="py-1.5 px-1 sm:px-2 font-medium text-right align-bottom">Electoral votes</th>
            <th scope="col" className="py-1.5 pl-2 max-[374px]:pl-1 pr-1 sm:pr-2 font-medium align-bottom">Proportional split</th>
            <th scope="col" className="py-1.5 pl-1 sm:pl-2 font-medium align-bottom">Actual</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.code} className="border-b border-stone-100">
              <th scope="row" className="py-1.5 pr-1 sm:pr-3 text-left font-normal text-stone-800">{s.name}</th>
              <td className="py-1.5 px-1 sm:px-2 text-right tabular-nums text-stone-600">{s.ev}</td>
              <td className="py-1.5 pl-2 max-[374px]:pl-1 pr-1 sm:pr-2 text-stone-700">
                {proportionalSplit(s)}
              </td>
              <td className="py-1.5 pl-1 sm:pl-2 whitespace-nowrap max-[359px]:whitespace-normal">
                <ActualVotes state={s} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollArea>
  );
}

export default ElectoralCollege;
