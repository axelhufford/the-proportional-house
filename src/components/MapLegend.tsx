import { balanceColor, distortionColor } from '../lib/colors';
import type { ColorMode } from '../lib/types';
import type { SandboxPayload } from '../lib/sandboxTypes';
import { formatSeatPct, seatCount } from '../lib/format';
import { displayName } from '../lib/parties';

interface Props {
  mode: ColorMode;
  /**
   * The Sandbox scenario, if any. With extra parties active the map is filled
   * by leading party, so the legend shows party swatches whatever the `mode`;
   * otherwise it names the scenario's method.
   */
  sandboxPayload?: SandboxPayload | null;
  /**
   * Election results only: one line on what gray means (states with no votes
   * counted, or — in distortion mode — with races still uncalled).
   */
  resultsNote?: string;
  /** Replaces the mode's default caption (e.g. results rather than a projection). */
  caption?: string;
}

// Sample the same diverging color function the map uses, at evenly-spaced
// points across [-1, 1]. Guarantees the legend matches what the map renders.
const STOPS = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1];

interface Labels {
  left: string;
  center: string;
  right: string;
  aria: string;
  caption: string;
}

function scaleLabels(mode: ColorMode, sandboxPayload?: SandboxPayload | null): Labels {
  const method = sandboxPayload?.method_label ?? 'PR';
  if (mode === 'balance') {
    return {
      left: 'Strong R delegation',
      center: 'Even',
      right: 'Strong D delegation',
      aria: `Color scale: red for states where Republicans hold more seats under ${method}, blue where Democrats do, gray for an even split.`,
      caption: `Each state’s color shows which party holds more of its seats under ${method}.`,
    };
  }
  // The Sandbox always compares with 2024; say so, since the home page's
  // "as elected" is the latest election.
  const elected = sandboxPayload ? 'the delegation elected in 2024' : 'the delegation voters elected';
  return {
    left: `${method} shifts toward\u00a0R`,
    center: 'Same as elected',
    right: `${method} shifts toward\u00a0D`,
    aria: `Color scale: orange for states where ${method} would shift seats toward Republicans compared with ${elected}, purple for shifts toward Democrats, gray for no change.`,
    caption: `Each state’s color shows which way its seats would move ${sandboxPayload ? 'in your scenario' : `under ${method}`}, compared with ${elected}.`,
  };
}

export function MapLegend({ mode, sandboxPayload, resultsNote, caption }: Props) {
  // Swap to party swatches only when extra parties are active; otherwise the
  // map keeps painting balance/distortion and the scale stays right.
  if (sandboxPayload && sandboxPayload.minors.length > 0) {
    const activeParties = sandboxPayload.national.parties.filter((p) => p.seats > 0);
    const totalSeats = activeParties.reduce((s, p) => s + p.seats, 0);
    return (
      <div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-stone-600">
          <span className="text-stone-500 uppercase tracking-wider">Leading party:</span>
          {activeParties.map((p) => {
            const short = displayName(p.party);
            return (
              <span key={p.party.id} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-3 w-3 shrink-0 rounded-full border border-stone-300/60"
                  style={{ backgroundColor: p.party.color }}
                  aria-hidden
                />
                <span className="text-stone-700 [overflow-wrap:anywhere]">
                  {/* The hover card uses the short name, so pair the two here. */}
                  {p.party.label}
                  {short !== p.party.label && ` (${short})`}
                </span>
                <span className="text-stone-500 tabular-nums whitespace-nowrap">
                  {seatCount(p.seats)} {formatSeatPct(p.seats, totalSeats)}
                </span>
              </span>
            );
          })}
        </div>
        <p className="mt-1.5 text-xs text-stone-500">
          Solid color: the party with the most seats. Stripes: an added party that also wins seats
          there. Gray: a tie for the most seats.
        </p>
      </div>
    );
  }

  const colorFn = mode === 'balance' ? balanceColor : distortionColor;
  const stops = STOPS.map((v) => colorFn(v));
  const gradient = `linear-gradient(to right, ${stops.join(', ')})`;
  const labels = scaleLabels(mode, sandboxPayload);

  return (
    // A color key means nothing on the page without JavaScript, which has no map.
    <div data-interactive-hint="">
      <div
        className="h-4 w-full rounded-full"
        style={{ background: gradient }}
        role="img"
        aria-label={labels.aria}
      />
      <div className="mt-1.5 flex justify-between gap-2 text-xs text-stone-600">
        <span>{labels.left}</span>
        <span className="text-center text-stone-500">{labels.center}</span>
        <span className="text-right">{labels.right}</span>
      </div>
      <p className="mt-1.5 text-xs text-stone-500">{caption ?? labels.caption}</p>
      {resultsNote && <p className="mt-0.5 text-xs text-stone-500">{resultsNote}</p>}
    </div>
  );
}
