import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchJson } from '../lib/fetchJson';
import { fmtMargin } from '../lib/format';
import { PARTY_D, PARTY_R } from '../lib/parties';

interface RawPoll {
  date: string;
  pollster: string;
  margin: number;
  sample_size: number | null; // some pollsters don't publish it
  population: string;
  url?: string;
}

interface TrendPayload {
  polls: RawPoll[];
}

interface ChartPoint {
  id: number;             // stable index, so the hovered dot can be identified
  ts: number;             // poll midpoint as ms epoch (Recharts numeric X)
  margin: number;         // raw or adjusted net (D - R) in points
  smoothed: number | null; // 30-day weighted average (14-day half-life) up to this point
  pollster: string;
  sample_size: number | null;
  population: string;
  date: string;           // ISO date for tooltip
}

const POPULATION_WEIGHTS: Record<string, number> = { LV: 1.0, RV: 0.85, A: 0.7 };
const HALF_LIFE_DAYS = 14;
const WINDOW_DAYS = 30;
const MS_PER_DAY = 86_400_000;

// Module-level cache so opening the panel for State A then State B doesn't refetch.
// On failure we clear the cache and rethrow, so the next mount tries again.
let cache: Promise<TrendPayload> | null = null;
function fetchTrend(): Promise<TrendPayload> {
  if (cache) return cache;
  cache = fetchJson<TrendPayload>('/data/polling_trend.json').catch((e) => {
    cache = null;
    throw e;
  });
  return cache;
}

/**
 * Compute the same weighted average the Python pipeline uses
 * (data-pipeline/fetch_polls.py weighted_average): recency exponential
 * decay with 14-day half-life × sqrt(sample_size) × population multiplier.
 * Applied as a trailing window so each point's "smoothed" value reflects
 * polls up to and including that date.
 */
function smoothTrend(polls: RawPoll[]): ChartPoint[] {
  const points = polls
    .map((p) => ({
      ts: Date.parse(p.date),
      margin: p.margin,
      pollster: p.pollster,
      sample_size: p.sample_size,
      population: p.population,
      date: p.date,
    }))
    .filter((p) => Number.isFinite(p.ts))
    .sort((a, b) => a.ts - b.ts);

  return points.map((p, i) => {
    const cutoff = p.ts - WINDOW_DAYS * MS_PER_DAY;
    let wSum = 0;
    let wxSum = 0;
    for (const q of points) {
      if (q.ts < cutoff || q.ts > p.ts) continue;
      const daysAgo = (p.ts - q.ts) / MS_PER_DAY;
      const recency = Math.exp((-Math.LN2 * daysAgo) / HALF_LIFE_DAYS);
      const size = Math.sqrt(Math.max(q.sample_size || 1000, 1));
      const pop = POPULATION_WEIGHTS[q.population?.toUpperCase()] ?? 0.7;
      const w = recency * size * pop;
      wSum += w;
      wxSum += w * q.margin;
    }
    const smoothed = wSum > 0 ? wxSum / wSum : null;
    return { ...p, smoothed, id: i };
  });
}


// Poll dates are ISO date-only strings, so Date.parse() anchors them to UTC
// midnight; the monthly ticks are likewise UTC first-of-month. Format both in
// UTC so labels land on the true 1st (not shifted a day/month by the local
// timezone — e.g. May 1 00:00 UTC would otherwise read "Apr 30" / "Apr").
function fmtDate(ts: number | string): string {
  const d = typeof ts === 'number' ? new Date(ts) : new Date(Date.parse(ts));
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function fmtMonth(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
}

/** Return ~5 evenly-spaced first-of-month timestamps spanning [xMin, xMax]. */
function monthlyTicks(xMin: number, xMax: number, count = 5): number[] {
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) return [];
  const start = new Date(xMin);
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const ticks: number[] = [];
  // Walk month by month, then thin to ~count if there are too many.
  for (let i = 0; i < 24; i++) {
    const t = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1)).getTime();
    if (t > xMax) break;
    if (t >= xMin) ticks.push(t);
  }
  if (ticks.length <= count) return ticks;
  const step = Math.ceil(ticks.length / count);
  return ticks.filter((_, i) => i % step === 0);
}

/** Visible dot radius — scales gently with sample size, clamped to 2–6 px. */
function visibleRadius(sampleSize: number | null): number {
  return Math.min(Math.max(Math.sqrt(sampleSize || 1000) / 14, 2), 6);
}

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: ChartPoint;
  activeId?: number | null;
  onHover?: (point: ChartPoint, cx: number, cy: number) => void;
  onLeave?: () => void;
}

// Each poll is its own dot with a generous transparent hit area, so any single
// poll can be hovered or tapped directly — even when several share a date and
// stack vertically (up to ~8 on busy weeks). Hover/tap drives the tooltip and
// highlight from THIS dot, rather than recharts' axis tooltip which can only
// surface one poll per date. The hovered dot gets a navy ring + full opacity.
function PollDot({ cx, cy, payload, activeId, onHover, onLeave }: DotProps) {
  if (cx == null || cy == null || !payload) return null;
  const r = visibleRadius(payload.sample_size);
  // Use the canonical party colors — these dots sit directly under the map
  // and seat bars, which use PARTY_D/PARTY_R. They previously used a
  // brighter, unrelated blue/red, so the same two parties rendered in two
  // different pairs of colors on one screen.
  const fill = payload.margin >= 0 ? PARTY_D.color : PARTY_R.color;
  const isActive = payload.id === activeId;
  // Comfortable target, but small enough that stacked neighbors stay reachable.
  const hitR = Math.max(r + 4, 7);
  return (
    <g>
      <circle
        cx={cx}
        cy={cy}
        r={hitR}
        fill="transparent"
        style={{ pointerEvents: 'all', cursor: 'pointer' }}
        onMouseEnter={() => onHover?.(payload, cx, cy)}
        onMouseMove={() => onHover?.(payload, cx, cy)}
        onMouseLeave={() => onLeave?.()}
        onClick={() => onHover?.(payload, cx, cy)}
      />
      <circle
        cx={cx}
        cy={cy}
        r={isActive ? r + 1.5 : r}
        fill={fill}
        fillOpacity={isActive ? 0.95 : 0.45}
        stroke={isActive ? '#1F2E4D' : 'none'}
        strokeWidth={isActive ? 1.5 : 0}
        style={{ pointerEvents: 'none' }}
      />
    </g>
  );
}

const POPULATION_LABELS: Record<string, string> = {
  LV: 'likely voters',
  RV: 'registered voters',
  A: 'adults',
};

export function PollTooltipCard({ point }: { point: ChartPoint }) {
  const who = POPULATION_LABELS[point.population?.toUpperCase()] ?? point.population;
  return (
    <div className="w-max max-w-[220px] bg-white border border-stone-200 rounded-md px-2 py-1.5 text-xs shadow-md">
      <div className="font-medium text-stone-900">{point.pollster}</div>
      <div className="text-stone-600">
        {fmtDate(point.ts)} ·{' '}
        {point.sample_size ? `${point.sample_size.toLocaleString()} ${who}` : `${who}, sample size not given`}
      </div>
      <div className={point.margin >= 0 ? 'text-dem font-medium' : 'text-rep font-medium'}>
        {fmtMargin(point.margin)}
      </div>
    </div>
  );
}

interface Props {
  currentAverageMargin: number;
  /** Chart height in px. Compact (160) in panels; taller on the homepage. */
  height?: number;
  /** True once the projection is frozen: the average is the final one, not today's. */
  frozen?: boolean;
}

/** Y-axis ticks on round 5-point steps inside [lo, hi], always including Even. */
function marginTicks(lo: number, hi: number): number[] {
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / 5) * 5; v <= hi; v += 5) ticks.push(v);
  return ticks;
}

export function PollingTrendChart({ currentAverageMargin, height = 160, frozen = false }: Props) {
  const [raw, setRaw] = useState<RawPoll[] | null>(null);
  const [failed, setFailed] = useState(false);
  // The hovered/tapped poll drives the tooltip + highlight. cx/cy are SVG
  // pixel coords (the surface fills the wrapper at 0,0), so they double as the
  // tooltip's position inside the relative wrapper.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<{ point: ChartPoint; cx: number; cy: number } | null>(null);
  const handleHover = useCallback(
    (point: ChartPoint, cx: number, cy: number) => setActive({ point, cx, cy }),
    [],
  );
  const handleLeave = useCallback(() => setActive(null), []);

  useEffect(() => {
    let alive = true;
    fetchTrend()
      .then((d) => {
        if (alive) setRaw(d.polls);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const points = useMemo(() => (raw ? smoothTrend(raw) : null), [raw]);

  if (!points || points.length === 0) {
    return (
      <div className="text-xs text-stone-500">
        {failed || points ? 'The polling chart didn’t load.' : 'Loading the polling chart…'}
      </div>
    );
  }

  const xMin = points[0].ts;
  const xMax = points[points.length - 1].ts;
  const margins = points.map((p) => p.margin);
  const lo = Math.min(...margins);
  const hi = Math.max(...margins);
  const yMin = Math.min(-2, Math.floor(lo - 1));
  const yMax = Math.max(10, Math.ceil(hi + 1));

  // Screen-reader equivalent of the scatter (which is otherwise opaque to AT).
  // Mirrors the sr-only table fallback the map uses.
  const srSummary =
    `Generic-ballot polling over ${frozen ? 'the final' : 'the last'} 180 days, ${fmtDate(xMin)} to ${fmtDate(xMax)}: ` +
    `${points.length} polls. ${frozen ? 'Final' : 'Current'} 30-day weighted average ${fmtMargin(currentAverageMargin)}. ` +
    `Individual polls range from ${fmtMargin(lo)} to ${fmtMargin(hi)}. ` +
    `D+ means Democrats lead; R+ means Republicans lead.`;

  // Tooltip placement: centered above the dot, clamped to the wrapper width so
  // it can't run off the edges; flips below when the dot is near the top.
  let tip: { left: number; top: number; below: boolean } | null = null;
  if (active) {
    const w = wrapRef.current?.clientWidth ?? 0;
    const half = 110; // half the card’s widest
    const left = w ? Math.min(Math.max(active.cx, half), w - half) : active.cx;
    const below = active.cy < 64;
    tip = { left, top: below ? active.cy + 14 : active.cy - 10, below };
  }

  return (
    <div ref={wrapRef} className="w-full relative">
      <p className="sr-only">{srSummary}</p>
      {/* The SVG scatter is conveyed to assistive tech by the sr-only summary
          above; hide the visual chart from AT to avoid a flood of unlabeled nodes. */}
      <div aria-hidden="true">
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart
          data={points}
          margin={{ top: 8, right: 44, bottom: 4, left: 0 }}
          onMouseLeave={handleLeave}
        >
          <XAxis
            dataKey="ts"
            type="number"
            domain={[xMin, xMax]}
            scale="time"
            ticks={monthlyTicks(xMin, xMax, 5)}
            tickFormatter={fmtMonth}
            tick={{ fontSize: 10, fill: '#57534e' }}
            stroke="#d6d3d1"
            tickLine={false}
            minTickGap={8}
          />
          <YAxis
            type="number"
            domain={[yMin, yMax]}
            ticks={marginTicks(yMin, yMax)}
            tickFormatter={(v: number) => (v === 0 ? 'Even' : fmtMargin(v, 0))}
            tick={{ fontSize: 10, fill: '#57534e' }}
            stroke="#d6d3d1"
            tickLine={false}
            width={48}
          />
          <ReferenceLine y={0} stroke="#a8a29e" strokeDasharray="3 3" />
          <ReferenceLine
            y={currentAverageMargin}
            stroke="#1F2E4D"
            strokeWidth={1}
            label={({ viewBox }: { viewBox?: { x?: number; y?: number; width?: number } }) => (
              // In the right margin, clear of the poll dots.
              <text
                x={(viewBox?.x ?? 0) + (viewBox?.width ?? 0) + 6}
                y={viewBox?.y ?? 0}
                fontSize={11}
                fontWeight={600}
                fill="#1F2E4D"
              >
                <tspan x={(viewBox?.x ?? 0) + (viewBox?.width ?? 0) + 6} dy={-2}>
                  {frozen ? 'Final' : 'Now'}
                </tspan>
                <tspan x={(viewBox?.x ?? 0) + (viewBox?.width ?? 0) + 6} dy={12}>
                  {fmtMargin(currentAverageMargin)}
                </tspan>
              </text>
            )}
          />
          <Line
            type="monotone"
            dataKey="smoothed"
            stroke="#1F2E4D"
            strokeWidth={2}
            dot={false}
            activeDot={false}
            isAnimationActive={false}
            connectNulls
          />
          <Scatter
            dataKey="margin"
            shape={
              <PollDot activeId={active?.point.id ?? null} onHover={handleHover} onLeave={handleLeave} />
            }
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
      </div>
      {active && tip && (
        <div
          className="pointer-events-none absolute z-10"
          style={{
            left: tip.left,
            top: tip.top,
            transform: tip.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          }}
        >
          <PollTooltipCard point={active.point} />
        </div>
      )}
    </div>
  );
}

// Default export so React.lazy(() => import('./PollingTrendChart')) works.
// The named export is preserved for any callers that import it directly.
export default PollingTrendChart;
