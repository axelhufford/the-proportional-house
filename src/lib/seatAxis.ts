export interface SeatAxis {
  min: number;
  max: number;
  ticks: number[];
}

const MAJORITY = 218;

/** Share of the plot kept clear above the highest value, for the line and its label. */
const HEADROOM = 0.12;

/**
 * Vertical axis for a chart of seats over time: round steps that always take in
 * the 218 majority line, with room above the highest value. Without that room a
 * high that falls on a round number runs along the top edge, through the
 * "Final" label.
 */
export function seatAxis(low: number, high: number): SeatAxis {
  const bottom = Math.min(MAJORITY, low);
  const top = Math.max(MAJORITY, high);
  const step = top - bottom > 80 ? 20 : 10;
  const min = Math.floor(bottom / step) * step;
  let max = Math.ceil(top / step) * step;
  while (max - top < HEADROOM * (max - min)) max += step;
  const ticks: number[] = [];
  for (let v = min; v <= max; v += step) ticks.push(v);
  return { min, max, ticks };
}
