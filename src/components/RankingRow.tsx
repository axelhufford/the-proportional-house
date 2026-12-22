import { Link } from 'react-router-dom';
import { PARTY_D, PARTY_R } from '../lib/parties';
import { seatCount } from '../lib/format';
import { SeatStrip } from './SeatStrip';
import { StateSilhouette } from './StateSilhouette';
import type { StateSilhouette as StateSilhouetteData } from '../lib/stateSilhouettes';
import { RANKINGS_CYCLE, shiftUnderPr, type RankedState } from '../lib/rankings';

/**
 * A single row inside one of the /rankings leaderboards. Renders the state
 * name + code, the seat strip for the delegation elected, an arrow, the strip
 * for the same vote under PR, and a delta pill. Whole row is a Link to
 * /state/{code} so users (and Google) can drill into the per-state detail.
 *
 * On phones the strips stack, the state outline is hidden and the pill sits on
 * the name line, so the text keeps most of the width.
 */
interface Props {
  /** Tied states share a rank. */
  rank: number;
  state: RankedState;
  /**
   * Optional caption rendered below the row title. Says why the
   * state is on this board.
   */
  caption?: string;
  /**
   * Pre-computed geographic silhouette (path + viewBox) for this state, from
   * `buildStateSilhouettes`. Optional so the row still renders before the
   * topology loads; the shape simply fades in once it's available.
   */
  silhouette?: StateSilhouetteData;
}

export function RankingRow({ rank, state, caption, silhouette }: Props) {
  const dGain = shiftUnderPr(state);
  const pillLabel = dGain === 0
    ? 'no change'
    : dGain > 0
      ? `+${dGain} D`
      : `+${Math.abs(dGain)} R`;
  const pillClass = dGain === 0
    ? 'bg-stone-100 text-stone-600'
    : dGain > 0
      ? 'bg-blue-50 text-blue-800 border border-blue-200'
      : 'bg-red-50 text-red-800 border border-red-200';
  // Tint the silhouette by the PR shift, matching the pill: blue when the
  // state gains D under PR, red when it gains R, neutral gray for no change.
  const silhouetteFill = dGain === 0 ? '#a8a29e' : dGain > 0 ? PARTY_D.color : PARTY_R.color;

  const pill = (visibility: string) => (
    <span
      className={`${visibility} text-sm font-medium tabular-nums whitespace-nowrap px-2.5 py-1 rounded-full flex-shrink-0 ${pillClass}`}
    >
      {pillLabel}
    </span>
  );

  return (
    <Link
      to={`/state/${state.code.toLowerCase()}`}
      className="block rounded-lg border border-stone-200 bg-white px-4 py-3 hover:border-brand-navy/40 hover:shadow-md transition-[border,box-shadow]"
    >
      <div className="flex items-start sm:items-center gap-3 sm:gap-4">
        {/* Rank badge — top 3 filled navy to emphasize the leaders. */}
        <div
          className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
            rank <= 3 ? 'bg-brand-navy text-white' : 'bg-stone-100 text-stone-600'
          }`}
        >
          {rank}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="font-medium text-stone-900">{state.name}</span>
            <span className="text-xs text-stone-500 whitespace-nowrap">
              <span className="tracking-wider">{state.code}</span> · {seatCount(state.seats)}
            </span>
            {pill('sm:hidden ml-auto')}
          </div>
          {caption && <div className="text-xs text-stone-500 mt-0.5">{caption}</div>}
          {/* Mobile: strips stack vertically with a ↓ between them so the
           * row stays readable on 320–360 px screens. sm+: original
           * side-by-side comparison with an → between them. */}
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-3 max-w-md">
            <SeatStrip
              heading={`As elected, ${RANKINGS_CYCLE}`}
              size="compact"
              parties={[
                { id: 'D', label: 'D', color: PARTY_D.color, seats: state.elected.d_seats },
                { id: 'R', label: 'R', color: PARTY_R.color, seats: state.elected.r_seats },
              ]}
            />
            <span className="text-stone-300 text-lg justify-self-start sm:justify-self-center" aria-hidden="true">
              <span className="sm:hidden">↓</span>
              <span className="hidden sm:inline">→</span>
            </span>
            <SeatStrip
              heading={`Under PR, ${RANKINGS_CYCLE} vote`}
              size="compact"
              parties={[
                { id: 'D', label: 'D', color: PARTY_D.color, seats: state.underPr.d_seats },
                { id: 'R', label: 'R', color: PARTY_R.color, seats: state.underPr.r_seats },
              ]}
            />
          </div>
        </div>
        {/* State shape chip, tinted by the PR shift. Fixed-size box is always
         * reserved (even before the topology loads) so the row doesn't reflow
         * when the silhouette appears. */}
        <div className="hidden sm:flex h-10 w-12 flex-shrink-0 items-center justify-center" aria-hidden="true">
          {silhouette && <StateSilhouette silhouette={silhouette} fill={silhouetteFill} className="h-full w-full" />}
        </div>
        {pill('hidden sm:block')}
      </div>
    </Link>
  );
}

