import { readableTextColor } from '../lib/colors';
import { formatSeatPct } from '../lib/format';

/**
 * Generic N-party seat strip.
 *
 * Renders:
 *   - Optional small heading line (e.g. "Today", "Projected under PR").
 *   - Numbers row, colored by party (e.g. "D 32 (60%) / R 21 (40%)" or
 *     "D 28 (53%) · R 19 (36%) · PROG 3 (6%) · AF 2 (4%)" in extended sandbox).
 *     The parenthetical share is contextual to the strip's total (sum of all
 *     parties shown here — i.e., the state's delegation size or the national
 *     House size, depending on the caller).
 *   - A horizontal bar with one colored segment per party, width
 *     proportional to that party's seat count.
 *
 * Used by:
 *   - `StateDetailContent` (default size)
 *   - `RankingRow` (compact size)
 *   - Sandbox-extended renderings (any size, with 3 or 4 parties)
 *
 * The width transition is the same one the rest of the sprint uses for
 * mode-switch / sandbox-slider animation; `motion-reduce:` collapses it
 * when the user has reduced-motion preferences set.
 */
export interface SeatStripParty {
  /** Stable identifier for React keys and aria labels. */
  id: string;
  /** Hex color for the bar segment and the numeric label. */
  color: string;
  /** Number of seats this party holds. */
  seats: number;
  /** Short label rendered alongside the number ("D 32"). If omitted, the id is used. */
  label?: string;
}

interface Props {
  heading?: string;
  parties: SeatStripParty[];
  size?: 'default' | 'compact';
}

export function SeatStrip({ heading, parties, size = 'default' }: Props) {
  const total = parties.reduce((s, p) => s + p.seats, 0);
  const numberClass =
    size === 'compact'
      ? 'font-semibold text-sm tabular-nums'
      : 'font-semibold text-base sm:text-lg tabular-nums';
  const barClass =
    size === 'compact'
      ? 'mt-1 h-1.5 rounded-full bg-stone-100 overflow-hidden flex'
      : 'mt-1 h-2 rounded-full bg-stone-100 overflow-hidden flex';
  const headingClass =
    size === 'compact'
      ? 'text-[10px] uppercase tracking-wider text-stone-500'
      : 'text-xs text-stone-500';
  const dotClass = size === 'compact' ? 'text-stone-500 text-xs' : 'text-stone-500 text-sm';
  const gap = size === 'compact' ? 'gap-1.5' : 'gap-x-1 sm:gap-x-2';
  // Muted parenthetical % alongside the seat integer. Small + lower-contrast
  // so the integer still reads as the headline number; the share is a
  // secondary cue you can glance at without doing the division in your head.
  // Two strips share a phone's width, so the default size shrinks there, and
  // below 375px drops the shares, to keep "D 36 / R 16" on one line.
  const pctClass =
    size === 'compact'
      ? 'ml-1 text-[10px] font-normal text-stone-500 tabular-nums'
      : 'ml-1 text-[11px] sm:text-xs font-normal text-stone-500 tabular-nums max-[374px]:hidden';

  // Numbers row: skip parties with 0 seats so the line doesn't get noisy
  // when a threshold zeroes a minor (sandbox extended).
  const visibleNumbers = parties.filter((p) => p.seats > 0);

  return (
    <div>
      {heading && <div className={headingClass}>{heading}</div>}
      <div className={`mt-1 flex items-baseline ${gap} flex-wrap`}>
        {visibleNumbers.length === 0 ? (
          <span className="text-stone-500 text-sm">—</span>
        ) : (
          visibleNumbers.map((p, i) => {
            const pct = formatSeatPct(p.seats, total);
            return (
              <span key={p.id} className={`inline-flex items-baseline ${size === 'compact' ? 'gap-1.5' : 'gap-1 sm:gap-1.5'}`}>
                {/* One line, unless the Sandbox has a party with a long name. */}
                <span
                  className={`${numberClass} ${(p.label ?? p.id).length > 10 ? '[overflow-wrap:anywhere]' : 'whitespace-nowrap'}`}
                  style={{ color: readableTextColor(p.color) }}
                >
                  {(p.label ?? p.id)} {p.seats}
                  {pct && <span className={pctClass}>{pct}</span>}
                </span>
                {/* After the number, so a wrapped line never starts with it. */}
                {i < visibleNumbers.length - 1 && (
                  <span className={dotClass}>{visibleNumbers.length === 2 ? '/' : '·'}</span>
                )}
              </span>
            );
          })
        )}
      </div>
      <div className={barClass}>
        {parties.map((p) => {
          const pct = total > 0 ? (p.seats / total) * 100 : 0;
          return (
            <div
              key={p.id}
              className="transition-[width] duration-[250ms] ease-out motion-reduce:transition-none"
              style={{ width: `${pct}%`, backgroundColor: p.color }}
              aria-hidden
              title={`${p.label ?? p.id}: ${p.seats} of ${total} ${total === 1 ? 'seat' : 'seats'}${total > 0 ? ` ${formatSeatPct(p.seats, total)}` : ''}`}
            />
          );
        })}
      </div>
    </div>
  );
}
