import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PARTY_D } from '../lib/parties';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { HistoryPoint } from '../lib/types';
import { fmtMargin } from '../lib/format';
import { METHOD_DESCRIPTIONS } from '../lib/methods';
import { SegmentedControl } from './SegmentedControl';

function fmtDate(iso: string): string {
  // iso is YYYY-MM-DD (UTC calendar date); format in UTC to avoid off-by-one.
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// X-axis ticks: month + year (the series spans multiple years, and "Feb 24"
// day-of-month ticks read ambiguously like a year).
function fmtAxis(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

const TOTAL_SEATS = 435;

// One charted series per allocation method. `id` matches the history.json
// `methods` keys (and 'PR' for the top-level Pure-PR line). Colors are chosen
// to stay distinguishable when overlaid in Compare mode.
const SERIES = [
  { id: 'PR', label: 'Pure PR', color: PARTY_D.color },
  { id: 'MMD-3', label: 'MMD-3', color: '#d97706' },
  { id: 'MMD-5', label: 'MMD-5', color: '#059669' },
  { id: 'MMP-50', label: 'MMP-50', color: '#7c3aed' },
] as const;

type MethodId = (typeof SERIES)[number]['id'];
type Selection = MethodId | 'compare';

// Per-option hover tooltips reuse METHOD_DESCRIPTIONS (same copy as the Sandbox
// + comparison table), so the one-liners never diverge.
const SELECT_OPTIONS: { value: Selection; label: string; title: string }[] = [
  ...SERIES.map((s) => ({ value: s.id as Selection, label: s.label, title: METHOD_DESCRIPTIONS[s.id] })),
  {
    value: 'compare' as Selection,
    label: 'Compare',
    title: 'Show all four methods together.',
  },
];

// Row carries each method's projected D-seat count (R is TOTAL_SEATS − D).
type Row = {
  date: string;
  margin: number;
  reconstructed: boolean;
  final: boolean;
} & Partial<Record<MethodId, number>>;

interface TooltipEntry {
  dataKey: MethodId;
  value: number;
  color: string;
  payload: Row;
}

function HistTooltip({
  active,
  payload,
  publishedOn,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  publishedOn?: string;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-white border border-stone-200 rounded-md px-2 py-1.5 text-xs shadow-sm">
      {/* The final point is filed under the UTC day after it was published. */}
      <div className="font-medium text-stone-900">
        {!row.final
          ? fmtDate(row.date)
          : `Final projection${publishedOn ? `, published ${publishedOn}` : ''}`}
      </div>
      <div className="mt-0.5 space-y-0.5">
        {payload.map((e) => {
          if (typeof e.value !== 'number') return null;
          const label = SERIES.find((s) => s.id === e.dataKey)?.label ?? e.dataKey;
          return (
            <div key={e.dataKey}>
              <span className="font-medium" style={{ color: e.color }}>{label}</span>{' '}
              <span className="text-dem">D {e.value}</span>
              <span className="text-stone-500"> / </span>
              <span className="text-rep">R {TOTAL_SEATS - e.value}</span>
            </div>
          );
        })}
      </div>
      <div className="text-stone-500 mt-0.5">Generic ballot: {fmtMargin(row.margin)}</div>
      {row.reconstructed && (
        <div className="mt-0.5 text-stone-500 italic">Reconstructed from the poll archive</div>
      )}
    </div>
  );
}

interface Props {
  points: HistoryPoint[];
  height?: number;
  /** Date the final projection was published, e.g. "Nov 2, 2026"; '' before that. */
  publishedOn?: string;
}

/** Gridline step that keeps the seat axis to a handful of round numbers. */
function seatStep(range: number): number {
  return range > 80 ? 20 : 10;
}

/**
 * Projected Democratic House seats over time — how the projection has moved as
 * polling updates. A method selector switches between Pure PR, MMD-3, MMD-5,
 * MMP-50, or a "Compare" overlay of all four; the alternative-method series are
 * precomputed by the pipeline (history.json `methods`). A dashed 218 line marks
 * the majority threshold. Lazy-loaded (recharts is its own chunk).
 */
const COMPARE_EXPLAINER =
  'MMD-3 and MMD-5 split each state into three- or five-seat districts, with PR inside each. MMP-50 fills half the seats from single-member districts and half from party lists. Pure PR allocates all of a state’s seats by its statewide vote.';

function explainerFor(sel: Selection): string {
  return sel === 'compare' ? COMPARE_EXPLAINER : METHOD_DESCRIPTIONS[sel];
}

export function ProjectionHistoryChart({ points, height = 260, publishedOn }: Props) {
  const [selection, setSelection] = useState<Selection>('PR');
  // Hovered/focused method (from the selector) — drives a live explainer that's
  // far more discoverable than the native `title` tooltip. Falls back to the
  // current selection when nothing is hovered.
  const [hovered, setHovered] = useState<Selection | null>(null);

  // Memoized on `points` alone. `hovered` changes on every mouseenter,
  // mouseleave, focus and blur across the five selector options, and it only
  // affects the one-line explainer below — but without this the whole ~550-row
  // dataset was rebuilt with a fresh identity on each of those events, forcing
  // recharts to re-layout the entire LineChart.
  const data: Row[] = useMemo(
    () =>
      points.map((p) => {
        const row: Row = {
          date: p.date,
          margin: p.generic_ballot_margin,
          reconstructed: p.reconstructed === true,
          final: p.final === true,
          PR: p.projected_d,
        };
        if (p.methods) {
          for (const s of SERIES) {
            if (s.id !== 'PR' && p.methods[s.id]) row[s.id] = p.methods[s.id].d;
          }
        }
        return row;
      }),
    [points],
  );

  // Which method lines to draw: Compare draws all four.
  // A single non-PR selection also draws Pure PR faint, as a reference line.
  const showPrReference = selection !== 'PR' && selection !== 'compare';
  const visibleIds: MethodId[] = useMemo(() => {
    const selectedIds: MethodId[] =
      selection === 'compare' ? SERIES.map((s) => s.id) : [selection];
    return selection !== 'PR' && selection !== 'compare'
      ? ['PR', ...selectedIds]
      : selectedIds;
  }, [selection]);

  // Auto-scale the y-domain over whatever's visible (MMD/MMP land well off the
  // Pure-PR ~218 band), but always keep the 218 majority line in frame.
  const { yMin, yMax, yTicks, low, high } = useMemo(() => {
    const vals: number[] = [];
    for (const row of data) {
      for (const id of visibleIds) {
        const v = row[id];
        if (typeof v === 'number') vals.push(v);
      }
    }
    const low = Math.min(...vals);
    const high = Math.max(...vals);
    const step = seatStep(Math.max(218, high) - Math.min(218, low));
    const yMin = Math.floor(Math.min(218, low) / step) * step;
    const yMax = Math.ceil(Math.max(218, high) / step) * step;
    const yTicks: number[] = [];
    for (let v = yMin; v <= yMax; v += step) yTicks.push(v);
    return { yMin, yMax, yTicks, low, high };
  }, [data, visibleIds]);

  // One label per month, at the month's first point (not the opening, partial
  // month); the axis then drops every nth to fit the width.
  const monthTicks = useMemo(
    () => data.filter((r, i) => i > 0 && r.date.slice(0, 7) !== data[i - 1].date.slice(0, 7)).map((r) => r.date),
    [data],
  );

  const showLegend = visibleIds.length > 1;
  // Once the projection is frozen for the election, the series ends on a
  // point flagged `final` — mark it so the end reads as deliberate.
  const finalDate = data.find((r) => r.final)?.date;

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <SegmentedControl<Selection>
          label="Method"
          value={selection}
          options={SELECT_OPTIONS}
          onChange={setSelection}
          onHover={setHovered}
        />
        {showLegend && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
            {visibleIds.map((id) => {
              const s = SERIES.find((x) => x.id === id)!;
              const faint = showPrReference && id === 'PR';
              return (
                <span key={id} className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block w-3 h-0.5 rounded"
                    style={{ backgroundColor: s.color, opacity: faint ? 0.4 : 1 }}
                  />
                  <span style={{ opacity: faint ? 0.6 : 1 }}>{s.label}{faint ? ' (reference)' : ''}</span>
                </span>
              );
            })}
          </div>
        )}
      </div>
      {data.length > 0 && (
        <p className="sr-only">
          Projected Democratic seats under{' '}
          {selection === 'compare' ? 'all four methods' : SERIES.find((x) => x.id === selection)?.label}
          , {fmtDate(data[0].date)} to{' '}
          {finalDate && publishedOn ? publishedOn : fmtDate(data[data.length - 1].date)}:{' '}
          {selection === 'compare'
            ? visibleIds
                .map((id) => `${SERIES.find((x) => x.id === id)?.label} ends at ${data[data.length - 1][id]}`)
                .join(', ')
            : `from ${data[0][selection]} to ${data[data.length - 1][selection]}`}
          . Lowest point shown {low}, highest {high}. A majority is 218.
        </p>
      )}
      <div aria-hidden="true">
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="#f0ede6" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={fmtAxis}
            tick={{ fontSize: 10, fill: '#57534e' }}
            stroke="#d6d3d1"
            tickLine={false}
            ticks={monthTicks}
            interval="equidistantPreserveStart"
            minTickGap={16}
          />
          <YAxis
            domain={[yMin, yMax]}
            ticks={yTicks}
            tick={{ fontSize: 10, fill: '#57534e' }}
            stroke="#d6d3d1"
            tickLine={false}
            width={36}
            allowDecimals={false}
          />
          <ReferenceLine
            y={218}
            stroke="#a8a29e"
            strokeDasharray="3 3"
            label={{ value: '218 = majority', position: 'insideTopRight', fontSize: 10, fill: '#57534e' }}
          />
          {finalDate && (
            <ReferenceLine
              x={finalDate}
              stroke="#57534e"
              strokeDasharray="2 2"
              label={{ value: 'Final', position: 'insideTopRight', fontSize: 10, fill: '#57534e' }}
            />
          )}
          {visibleIds.map((id) => {
            const s = SERIES.find((x) => x.id === id)!;
            const isReference = showPrReference && id === 'PR';
            return (
              <Line
                key={id}
                type="monotone"
                dataKey={id}
                name={s.label}
                stroke={s.color}
                strokeOpacity={isReference ? 0.35 : 1}
                strokeWidth={isReference ? 1.5 : 2}
                strokeDasharray={isReference ? '4 3' : undefined}
                dot={false}
                isAnimationActive={false}
              />
            );
          })}
          <Tooltip content={<HistTooltip publishedOn={publishedOn} />} cursor={{ stroke: '#d6d3d1', strokeDasharray: '3 3' }} />
        </LineChart>
      </ResponsiveContainer>
      </div>
      {/* Brief explainer — these acronyms first appear here, so name what they
        * mean and deep-link to the full Methodology section. Updates live as you
        * hover/focus a method in the selector (native `title` is too slow to
        * notice), falling back to the current selection. */}
      <p className="mt-2 text-xs text-stone-500">
        {explainerFor(hovered ?? selection)}{' '}
        <Link to="/methodology#methods" className="underline hover:text-brand-navy">
          What do MMD and MMP mean? →
        </Link>
      </p>
    </div>
  );
}

// Default export so React.lazy(() => import('./ProjectionHistoryChart')) works.
export default ProjectionHistoryChart;
