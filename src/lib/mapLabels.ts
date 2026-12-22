/**
 * Wording for the map's states: the spoken label on each state and the
 * headings in the hover card. Kept out of Map.tsx so it can be tested, and so
 * both say the same thing about the method, the parties and the House size.
 */
import { isMinorParty } from './colors';
import { seatCount } from './format';
import type { SandboxPayload, SandboxStateProjection } from './sandboxTypes';
import type { ColorMode, StateProjection } from './types';

export interface MapContext {
  /** The Sandbox scenario on the map, if any. */
  sandboxPayload?: SandboxPayload | null;
  /** The past election on the map (Retrospective), if any. */
  retroYear?: number;
}

/** "Under PR (2016 vote)" / "Projected under MMD-4": what the seats shown are. */
export function seatsHeading(state: StateProjection, { sandboxPayload, retroYear }: MapContext): string {
  if (state.result) {
    return `Under PR (${state.result.status === 'certified' ? 'certified vote' : 'votes counted'})`;
  }
  if (retroYear) return `Under PR (${retroYear} vote)`;
  return `Projected under ${sandboxPayload?.method_label ?? 'PR'}`;
}

/** The `aria-label` of the whole map. */
export function mapLabel({ sandboxPayload }: MapContext): string {
  if (!sandboxPayload) {
    return 'U.S. map of each state’s House delegation under proportional representation';
  }
  const method =
    sandboxPayload.method_label === 'PR' ? 'proportional representation' : sandboxPayload.method_label;
  return `U.S. map of each state’s House delegation in your scenario, under ${method} with a ${sandboxPayload.house_size}-seat House`;
}

/** "17 Democratic, 19 Republican, 2 Progressive Left". */
function spokenSeats(d: number, r: number, sandboxState?: SandboxStateProjection): string {
  const extra = (sandboxState?.parties ?? [])
    .filter((p) => isMinorParty(p.party.id) && p.seats > 0)
    .map((p) => `, ${p.seats} ${p.party.label}`)
    .join('');
  return `${d} Democratic, ${r} Republican${extra}`;
}

/**
 * Screen-reader label for one state. It carries what the color shows: the seat
 * split and, in distortion mode, the shift from the delegation as elected.
 */
export function stateLabel(
  state: StateProjection,
  colorMode: ColorMode,
  context: MapContext = {},
  sandboxState?: SandboxStateProjection,
): string {
  const d = sandboxState ? sandboxState.parties[0]?.seats ?? 0 : state.projected.d_seats;
  const r = sandboxState ? sandboxState.parties[1]?.seats ?? 0 : state.projected.r_seats;
  const total = sandboxState?.total_seats ?? state.seats;
  const name = `${state.name}, ${seatCount(total)}`;
  const heading = seatsHeading(state, context);
  const method = context.sandboxPayload?.method_label ?? 'PR';
  const shiftText = (shift: number, basis = '') =>
    shift === 0
      ? ` No seat shift under ${method}${basis}.`
      : ` Shifts ${seatCount(Math.abs(shift))} toward ${shift > 0 ? 'Democrats' : 'Republicans'} under ${method}${basis}.`;

  const result = state.result;
  if (result) {
    // Election results: seats called so far (with the uncalled remainder) and
    // PR of the votes counted. No shift while races are uncalled: it would be
    // a gap between two partial numbers.
    if (result.status === 'pending') return `${name}: no votes reported yet.`;
    const el = result.as_elected;
    const called =
      `${el.uncalled_seats ? 'called so far' : 'as elected'} ${el.d_seats} Democratic, ${el.r_seats} Republican` +
      (el.other_seats ? `, ${el.other_seats} other` : '') +
      (el.uncalled_seats ? `, ${el.uncalled_seats} not yet called` : '');
    const text =
      `${name}: ${called}; under PR of the ${result.status === 'certified' ? 'certified vote' : 'votes counted'} ` +
      `${spokenSeats(d, r)}.`;
    return colorMode !== 'distortion' || el.uncalled_seats ? text : text + shiftText(d - el.d_seats);
  }

  // The as-elected delegation keeps its real size; when the Sandbox resizes the
  // House, say so, and compare with that delegation scaled to the new size.
  const resized = total !== state.seats;
  const base =
    `${name}: as elected in ${context.retroYear ?? 2024}${resized ? ` (${seatCount(state.seats)})` : ''} ` +
    `${state.actual.d_seats} Democratic, ${state.actual.r_seats} Republican; ` +
    `${heading.charAt(0).toLowerCase()}${heading.slice(1)} ${spokenSeats(d, r, sandboxState)}.`;
  // With extra parties the map colors by leading party, not by shift.
  if (colorMode !== 'distortion' || context.sandboxPayload?.minors.length) return base;
  const baselineD = sandboxState?.actual_scaled.d_seats ?? state.actual.d_seats;
  return base + shiftText(d - baselineD, resized ? `, compared with 2024 scaled to ${seatCount(total)}` : '');
}
