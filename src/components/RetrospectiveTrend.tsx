import type { RetroSeriesPoint } from '../lib/types';
import { fmtSigned, seatCount } from '../lib/format';
import { PARTY_D, PARTY_R } from '../lib/parties';

const D_COLOR = PARTY_D.color;
const R_COLOR = PARTY_R.color;
const NEUTRAL = '#5C5C5A';

interface Props {
  series: RetroSeriesPoint[];
  selectedYear: number;
  onSelect: (year: number) => void;
}

/**
 * Cross-cycle trend: a small signed bar chart of PR seats − actual seats for
 * each retrospective cycle. Up/blue = PR would give Democrats more seats;
 * down/red = more to Republicans. Bars are clickable to select the
 * cycle; the selected one is emphasized. Hand-rolled SVG (no chart lib).
 */
export function RetrospectiveTrend({ series, selectedYear, onSelect }: Props) {
  if (series.length === 0) return null;

  const W = 560;
  const H = 224;
  const padX = 24;
  const zeroY = 104;
  const maxBar = 70;
  const maxAbs = Math.max(1, ...series.map((p) => Math.abs(p.d_gain)));
  const colW = (W - padX * 2) / series.length;
  const barW = Math.min(46, colW * 0.5);
  const h = (g: number) => (Math.abs(g) / maxAbs) * maxBar;

  return (
    // Nothing to show on the page without JavaScript, which keeps no drawings.
    <figure data-interactive-hint="" className="max-w-2xl">
      <figcaption className="text-xs text-stone-600 mb-1">
        Seats that would change under proportional representation, compared with the House elected
        that year. Up (blue) is toward Democrats, down (red) toward Republicans.{' '}
        <span data-interactive-hint="">Choose a year to see its map.</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="group"
        aria-label="Seat shift under proportional representation, by election year">
        {/* zero baseline */}
        <line x1={padX} y1={zeroY} x2={W - padX} y2={zeroY} stroke="#d6d3d1" strokeWidth={1} />
        {series.map((p, i) => {
          const cx = padX + colW * (i + 0.5);
          const up = p.d_gain > 0;
          const color = p.d_gain === 0 ? NEUTRAL : up ? D_COLOR : R_COLOR;
          const barH = p.d_gain === 0 ? 0 : Math.max(4, h(p.d_gain));
          const barY = up ? zeroY - barH : zeroY;
          const selected = p.year === selectedYear;
          const label = fmtSigned(p.d_gain);
          const labelY = up ? barY - 7 : zeroY + barH + 18;
          return (
            <g
              key={p.year}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              aria-label={`${p.year} ${label}: proportional representation ${
                p.d_gain === 0 ? 'matched the actual result' :
                `would have shifted ${seatCount(Math.abs(p.d_gain))} toward ${up ? 'Democrats' : 'Republicans'}`
              }`}
              onClick={() => onSelect(p.year)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(p.year); }
              }}
              // No focus:outline-none here — it used to beat the global
              // zero-specificity :where() focus ring, leaving these year bars
              // with no visible keyboard focus at all. index.css strokes the
              // first rect of a focused g[role="button"], so the hit target
              // below must stay the first child.
              className="cursor-pointer"
            >
              {/* full-column hit target */}
              <rect x={cx - colW / 2} y={8} width={colW} height={H - 10} fill="transparent" />
              {/* selected highlight */}
              {selected && (
                <rect x={cx - colW / 2 + 2} y={10} width={colW - 4} height={H - 34} rx={6}
                  fill="#1F2E4D" opacity={0.06} />
              )}
              <rect
                x={cx - barW / 2}
                y={barY}
                width={barW}
                height={barH}
                rx={2}
                fill={color}
                opacity={selected ? 1 : 0.8}
                stroke={selected ? '#1F2E4D' : 'none'}
                strokeWidth={selected ? 1.5 : 0}
              />
              {/* Year first, in the order the button's spoken name gives them. */}
              <text x={cx} y={H - 8} textAnchor="middle" fontSize={13}
                className="max-sm:text-[20px]"
                fontWeight={selected ? 700 : 400}
                fill={selected ? '#1F2E4D' : '#5C5C5A'}
                fontFamily="'Inter Variable', sans-serif">{p.year}</text>{' '}
              <text x={cx} y={labelY} textAnchor="middle" fontSize={14}
                className="max-sm:text-[20px]"
                fontWeight={selected ? 700 : 600} fill={color}
                fontFamily="'Inter Variable', sans-serif">{label}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
