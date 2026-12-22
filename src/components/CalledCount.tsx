import type { ResultSeats } from '../lib/types';

/**
 * A seat split in party colors, "D 250 / R 185", with whatever else there is to
 * count after it: "D 231 / R 144 · 60 not yet called". Uncalled races are their
 * own count, never folded into either party.
 */
export function CalledCount({
  seats,
  uncalledLabel = 'not yet called',
  uncalledClassName = 'text-stone-500',
}: {
  seats: Pick<ResultSeats, 'd_seats' | 'r_seats'> & Partial<ResultSeats>;
  uncalledLabel?: string;
  /** e.g. a smaller size when the party counts are set large. */
  uncalledClassName?: string;
}) {
  const { d_seats, r_seats, other_seats = 0, uncalled_seats = 0 } = seats;
  const dot = <span className="text-stone-500"> · </span>;
  return (
    <span className="tabular-nums">
      <span className="whitespace-nowrap">
        <span className="text-dem">D {d_seats}</span>
        <span className="text-stone-500"> / </span>
        <span className="text-rep">R {r_seats}</span>
      </span>
      {other_seats > 0 && (
        <>
          {dot}
          <span className="text-stone-600 whitespace-nowrap">{other_seats} other</span>
        </>
      )}
      {uncalled_seats > 0 && (
        <>
          {dot}
          <span className={`whitespace-nowrap ${uncalledClassName}`}>
            {uncalled_seats} {uncalledLabel}
          </span>
        </>
      )}
    </span>
  );
}
