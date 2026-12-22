import { allocate } from './allocation';

/** Two equal quotients competing for the last seat, one of which must lose. */
export interface LastSeatTie {
  /** The shared quotient. */
  quotient: number;
  winner: 'D' | 'R';
  /** Divisor behind each party's side of the tie. */
  d_divisor: number;
  r_divisor: number;
}

/**
 * An exact tie for the last Sainte-Laguë seat of a two-party race, or null.
 *
 * The allocator still has to give that seat to someone (more votes first, then
 * D), so a page that shows its working should say the votes didn't decide it.
 */
export function lastSeatTie(seats: number, d: number, r: number): LastSeatTie | null {
  if (seats <= 0 || d + r <= 0) return null;
  const { d_seats, r_seats } = allocate({ seats, d_votes: d, r_votes: r }, 'sainte-lague');
  // The seat went to a party's last winning quotient; its rival is the other
  // party's first losing one. The divisor of a party's nth seat is 2n − 1.
  const check = (winner: 'D' | 'R'): LastSeatTie | null => {
    const d_divisor = 2 * d_seats + (winner === 'D' ? -1 : 1);
    const r_divisor = 2 * r_seats + (winner === 'R' ? -1 : 1);
    if (d_divisor < 1 || r_divisor < 1) return null;
    const quotient = d / d_divisor;
    return quotient > 0 && quotient === r / r_divisor
      ? { quotient, winner, d_divisor, r_divisor }
      : null;
  };
  return check('D') ?? check('R');
}
