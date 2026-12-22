import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PARTY_D, PARTY_R } from '../lib/parties';
import { ScrollArea } from './ScrollArea';
import type { StateProjection } from '../lib/types';

/**
 * Sortable, filterable table of every state's delegation: the House elected in
 * 2024 against the final projection, the data behind the /rankings boards. Pure client-side: derives shift
 * and the vote-vs-seat distortion gap from projection.json fields, sorts on any
 * column, and filters by name/code. Each row links to the per-state page.
 */

type SortKey = 'name' | 'seats' | 'shift' | 'gap';
type SortDir = 'asc' | 'desc';

interface Row {
  s: StateProjection;
  shift: number; // projected D − actual D (signed; + = toward D)
  gap: number; // actual D seat-share − 2024 D vote-share (signed; + = seats favor D)
}

function shiftText(shift: number): { text: string; color: string } {
  if (shift === 0) return { text: '—', color: 'text-stone-500' };
  return shift > 0
    ? { text: `+${shift} D`, color: 'text-dem' }
    : { text: `+${Math.abs(shift)} R`, color: 'text-rep' };
}

export function StateTable({ states }: { states: StateProjection[] }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'name', dir: 'asc' });
  const [query, setQuery] = useState('');

  const rows = useMemo<Row[]>(
    () =>
      states.map((s) => ({
        s,
        shift: s.projected.d_seats - s.actual.d_seats,
        // Guard the division: a `seats: 0` state would make `gap` NaN, which
        // renders as "NaN pts" and, worse, makes the sort comparator
        // return NaN, leaving the whole 50-row table in an arbitrary order.
        gap: s.seats > 0 ? s.actual.d_seats / s.seats - s.baseline_2024.d_share : 0,
      })),
    [states],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? rows.filter((r) => r.s.name.toLowerCase().includes(q) || r.s.code.toLowerCase().includes(q))
      : rows;
    const sorted = [...base].sort((a, b) => {
      let cmp = 0; // ascending
      switch (sort.key) {
        case 'name':
          cmp = a.s.name.localeCompare(b.s.name);
          break;
        case 'seats':
          cmp = a.s.seats - b.s.seats;
          break;
        case 'shift':
          cmp = a.shift - b.shift;
          break;
        case 'gap':
          cmp = Math.abs(a.gap) - Math.abs(b.gap);
          break;
      }
      // Equal values stay in A-to-Z order in both directions.
      return (sort.dir === 'asc' ? cmp : -cmp) || a.s.name.localeCompare(b.s.name);
    });
    return sorted;
  }, [rows, query, sort]);

  const toggle = (key: SortKey) =>
    setSort((cur) =>
      cur.key === key
        ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' }
        : // Sensible default direction per column: text A→Z, numbers high→low.
          { key, dir: key === 'name' ? 'asc' : 'desc' },
    );

  const ariaSort = (key: SortKey): 'ascending' | 'descending' | 'none' =>
    sort.key !== key ? 'none' : sort.dir === 'asc' ? 'ascending' : 'descending';

  const SortHeader = ({
    label,
    col,
    className = '',
  }: {
    label: string;
    col: SortKey;
    className?: string;
  }) => (
    <th scope="col" aria-sort={ariaSort(col)} className={`px-3 py-2 align-bottom ${className}`}>
      <button
        type="button"
        onClick={() => toggle(col)}
        className="print:hidden inline-flex items-center gap-1 text-left uppercase tracking-wider font-medium text-stone-600 hover:text-brand-navy transition-colors"
      >
        {label}
        <span aria-hidden="true" className="text-stone-500 text-[10px]">
          {sort.key === col ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
      {/* On paper the header repeats on each page, and browsers leave buttons out of the repeats. */}
      <span className="hidden print:inline font-medium text-stone-600">{label}</span>
    </th>
  );

  return (
    <div>
      <label className="block">
        <span className="sr-only">Filter states by name</span>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter states…"
          className="w-full sm:w-64 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm placeholder:text-stone-500 focus:border-brand-navy focus:outline-none focus:ring-1 focus:ring-brand-navy"
        />
      </label>

      <p className="mt-2 text-xs text-stone-500 sm:hidden">Swipe the table sideways for more columns.</p>
      <ScrollArea label="Delegations by state" className="mt-3 rounded-xl border border-stone-200 bg-white shadow-sm">
        <table className="w-full min-w-[640px] text-sm tabular-nums">
          <thead className="text-left text-xs uppercase tracking-wider border-b border-stone-200">
            <tr>
              <SortHeader label="State" col="name" className="sticky left-0 z-10 bg-white print:static" />
              <SortHeader label="Seats" col="seats" className="text-right" />
              <th scope="col" className="px-3 py-2 align-bottom font-medium text-stone-600">As elected, 2024</th>
              <th scope="col" className="px-3 py-2 align-bottom font-medium text-stone-600">Under PR, final projection</th>
              <SortHeader label="Shift" col="shift" />
              <SortHeader label="Distortion gap" col="gap" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-stone-500 italic">
                  No states match “{query}”.
                </td>
              </tr>
            ) : (
              filtered.map(({ s, shift, gap }) => {
                const sh = shiftText(shift);
                const gapPts = Math.round(Math.abs(gap) * 100);
                const gapParty = gap > 0 ? 'D' : 'R'; // the party with more seats than votes
                return (
                  <tr key={s.fips} className="group border-b border-stone-100 last:border-0 hover:bg-stone-50">
                    <th scope="row" className="sticky left-0 z-10 bg-white print:static group-hover:bg-stone-50 px-3 py-2 text-left font-normal sm:whitespace-nowrap">
                      <Link
                        to={`/state/${s.code.toLowerCase()}`}
                        className="font-medium text-stone-900 hover:text-brand-navy hover:underline"
                      >
                        {s.name}
                      </Link>{' '}
                      <span className="text-xs uppercase tracking-wider text-stone-500">{s.code}</span>
                    </th>
                    <td className="px-3 py-2 text-right text-stone-700">{s.seats}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span style={{ color: PARTY_D.color }}>D {s.actual.d_seats}</span>
                      <span className="text-stone-500"> / </span>
                      <span style={{ color: PARTY_R.color }}>R {s.actual.r_seats}</span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span style={{ color: PARTY_D.color }}>D {s.projected.d_seats}</span>
                      <span className="text-stone-500"> / </span>
                      <span style={{ color: PARTY_R.color }}>R {s.projected.r_seats}</span>
                    </td>
                    <td className={`px-3 py-2 whitespace-nowrap font-medium ${sh.color}`}>{sh.text}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-stone-700">
                      {gapPts === 0 ? '—' : `${gapPts} ${gapPts === 1 ? 'pt' : 'pts'} toward ${gapParty}`}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </ScrollArea>
      <p className="mt-2 text-xs text-stone-500">
        Shift is the number of seats Democrats (+D) or Republicans (+R) gain in the final projection over the
        delegation elected in 2024. Distortion gap is the difference between a party’s share of the seats won in 2024
        and its share of the 2024 statewide vote; it points toward the party with the larger share of seats than of
        votes.
      </p>
    </div>
  );
}
