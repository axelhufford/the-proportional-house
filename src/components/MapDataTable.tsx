import { seatCount } from '../lib/format';
import { seatsHeading, type MapContext } from '../lib/mapLabels';
import { isReporting } from '../lib/results';
import { DEFAULT_HOUSE_SIZE } from '../lib/sandboxSwing';
import type { ColorMode, ResultsPayload, StateProjection } from '../lib/types';

interface Props extends MapContext {
  states: StateProjection[];
  colorMode: ColorMode;
  /** Set when the map shows election results rather than a projection. */
  results?: ResultsPayload | null;
}

/** "Democratic 37, Republican 15, Progressive Left 5", leaving out extras with no seats. */
function spell(d: number, r: number, extras: [label: string, seats: number][] = []): string {
  // Each count stays with its party when a narrow column wraps (the page without JavaScript).
  return [`Democratic\u00a0${d}`, `Republican\u00a0${r}`]
    .concat(extras.filter(([, n]) => n > 0).map(([label, n]) => `${label}\u00a0${n}`))
    .join(', ');
}

function shift(dGain: number): string {
  if (dGain === 0) return 'None';
  return `${seatCount(Math.abs(dGain))} toward ${dGain > 0 ? 'Democrats' : 'Republicans'}`;
}

/**
 * The main map as a table, for screen readers: the same view, scenario and
 * numbers as the map above it, whichever of the four things it is showing.
 */
export function MapDataTable({ states, colorMode, results, sandboxPayload, retroYear }: Props) {
  const scenario = new Map(sandboxPayload?.states.map((s) => [s.fips, s]));
  const allCalled = results?.meta.all_called ?? true;
  const elected = results
    ? allCalled ? `As elected (${results.meta.cycle})` : 'Races called so far'
    : `As elected (${retroYear ?? 2024})`;
  const underPr = results
    ? `Under PR (${results.meta.all_certified ? 'certified vote' : 'votes counted'})`
    : seatsHeading(states[0], { sandboxPayload, retroYear });
  // With extra parties the map colors by leading party, not by shift.
  const showShift = colorMode === 'distortion' && !sandboxPayload?.minors.length;

  const houseSize = sandboxPayload?.house_size ?? DEFAULT_HOUSE_SIZE;
  const resizedTo = houseSize === DEFAULT_HOUSE_SIZE ? null : houseSize;

  const caption = results
    ? `${results.meta.cycle} House seats by state: ${allCalled ? 'as elected' : 'races called so far'} and under proportional representation.`
    : retroYear
      ? `${retroYear} House seats by state: as elected and under proportional representation.`
      : sandboxPayload
        ? `House seats by state in your scenario, under ${sandboxPayload.method_label} with a ${sandboxPayload.house_size}-seat House.`
        : 'Projected House seats by state under proportional representation.';

  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">State</th>
            <th scope="col">Seats</th>
            <th scope="col">{elected}</th>
            <th scope="col">{underPr}</th>
            {showShift && (
              <th scope="col">
                {resizedTo ? `Shift from the 2024 delegation scaled to ${resizedTo} seats` : 'Shift from the delegation elected'}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {states.slice().sort((a, b) => a.name.localeCompare(b.name)).map((s) => {
            const sb = scenario.get(s.fips);
            const el = s.result?.as_elected;
            const counted = !s.result || isReporting(s);
            const d = sb ? sb.parties[0]?.seats ?? 0 : s.projected.d_seats;
            const r = sb ? sb.parties[1]?.seats ?? 0 : s.projected.r_seats;
            return (
              <tr key={s.fips}>
                <th scope="row">{s.name}</th>
                <td>{sb?.total_seats ?? s.seats}</td>
                <td>
                  {spell(s.actual.d_seats, s.actual.r_seats, [
                    ['other', el?.other_seats ?? 0],
                    ['not yet called', el?.uncalled_seats ?? 0],
                  ])}
                </td>
                <td>
                  {counted
                    ? spell(d, r, sb?.parties.slice(2).map((p) => [p.party.label, p.seats]))
                    : 'No votes reported yet'}
                </td>
                {showShift && (
                  <td>
                    {!counted || el?.uncalled_seats
                      ? 'Not all races called'
                      : shift(d - (sb?.actual_scaled.d_seats ?? s.actual.d_seats))}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
