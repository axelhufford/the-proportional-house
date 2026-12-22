import { Link } from 'react-router-dom';
import type { BallotVariant, ProjectionPayload, ViewMode } from '../lib/types';
import type { SandboxPayload } from '../lib/sandboxTypes';
import { projectionCopy } from '../lib/election';
import { fmtMargin, fmtSigned, seatCount } from '../lib/format';
import { majorityTippingSentence } from '../lib/majorityTipping';
import { isMinorParty, readableTextColor } from '../lib/colors';
import { displayName, PARTY_D, PARTY_R } from '../lib/parties';
import { describeSeatShiftBand, seatShiftBand } from '../lib/uncertaintyBand';
import { useCountUp } from '../lib/useCountUp';
import type { WeeklyDelta } from '../lib/weeklyDelta';
import { BallotVariantToggle } from './BallotVariantToggle';
import { Hemicycle } from './Hemicycle';
import { Term } from './Term';

/**
 * Homepage hero. Owns the page's <h1> and surfaces the headline finding as a
 * short, plain-language lede a first-time visitor can grasp in seconds.
 *
 * The lede is computed from the live national totals so it stays accurate as
 * the user toggles view modes and drags the sandbox slider. The exact D/R
 * splits live in the NationalSummary cards just below, so the hook states the
 * magnitude + direction, or the new parties' seats when the Sandbox has any.
 */
interface Props {
  payload: ProjectionPayload;
  viewMode: ViewMode;
  /**
   * Structural component of the Current-view gap (D seats): PR of the *actual
   * 2024* vote minus today's 2024-elected House — the pure SMD-vs-PR
   * distortion. The Current gap = structural + swing-since-2024, so the caveat
   * can honestly say which piece dominates. Optional (absent until the payload
   * loads); without it the caveat is simply omitted.
   */
  structuralDGain?: number;
  /**
   * Switch the active view (e.g. from the "2024 Retrospective" link in the
   * caveat). Goes through the same state setter the mode toggle uses — a plain
   * `<Link>` to `?view=…` wouldn't work, since Home only reads `view` from the
   * URL on initial mount.
   */
  onSelectView?: (view: ViewMode) => void;
  /**
   * Sandbox N-party national totals. When in Sandbox, the hero must use these
   * (not the two-party `payload`) so its shift matches the selected method /
   * minors / House size shown in the cards below.
   */
  sandboxPayload?: SandboxPayload | null;
  /** Selected cycle for the Retrospective view (e.g. 2016…2024). */
  retroYear?: number;
  /**
   * "Since last week" movement of the Current projection; null/absent when
   * history is missing, too short, or has no forward baseline. Rendered as a
   * small chip under the headline, Current view only.
   */
  weeklyDelta?: WeeklyDelta | null;
  /**
   * Generic-ballot averages the reader can switch between, and the active one.
   * Current view only — the Retrospective has no polling input and the Sandbox
   * supersedes it with its own slider. Omitted (or a single variant) renders
   * no toggle, which is what a payload from before the toggle shipped does.
   */
  ballotVariants?: BallotVariant[];
  activeVariantId?: string;
  onVariantChange?: (id: string) => void;
}

export function HomeHero({
  payload,
  viewMode,
  structuralDGain,
  onSelectView,
  sandboxPayload,
  retroYear = 2024,
  weeklyDelta,
  ballotVariants,
  activeVariantId,
  onVariantChange,
}: Props) {
  const { national, meta } = payload;
  const copy = projectionCopy(meta);
  // The headline shift = projected D minus the baseline D. In Sandbox we read
  // the N-party sandbox totals (the selected method/minors/House, scaled
  // baseline) so the hero matches the "Difference under …" card exactly;
  // otherwise the two-party `payload` (today's House) is the baseline.
  const sandboxNational = viewMode === 'sandbox' ? sandboxPayload?.national ?? null : null;
  const dGain = sandboxNational
    ? (sandboxNational.parties[0]?.seats ?? 0) - sandboxNational.actual_scaled.d_seats
    : national.projected.d_seats - national.actual.d_seats;
  const absGain = Math.abs(dGain);
  // Extra parties take seats from both majors, so "N seats toward X" would be
  // false: the headline counts the seats the new parties win instead.
  const minorsActive = !!sandboxNational && (sandboxPayload?.minors.length ?? 0) > 0;
  const minorParties = minorsActive
    ? sandboxNational.parties.filter((p) => isMinorParty(p.party.id))
    : [];
  const minorWinners = minorParties.filter((p) => p.seats > 0).sort((a, b) => b.seats - a.seats);
  const minorSeats = minorWinners.reduce((n, p) => n + p.seats, 0);
  /** "PR", "MMD-4", "MMP-30": the method behind the numbers shown. */
  const reform = sandboxPayload && viewMode === 'sandbox' ? sandboxPayload.method_label : 'PR';

  // The highlighted phrase is colored by the party PR's shift favors: blue when
  // it helps Democrats (dGain > 0), red when it helps Republicans (dGain < 0).
  const partyColor = (v: number) =>
    v > 0 ? 'text-dem' : v < 0 ? 'text-rep' : 'text-stone-700';
  const towardColor = partyColor(dGain);
  const towardParty = dGain > 0 ? 'Democrats' : 'Republicans';
  const animatedGain = useCountUp(minorsActive ? minorSeats : absGain);
  const shiftPhrase = (
    <strong className={towardColor}>
      {seatCount(absGain)} toward {towardParty}
    </strong>
  );

  // Hemicycle composition for the active view: Sandbox uses the N-party totals;
  // otherwise the two-party projected-under-PR split. Drives the hero diagram.
  const hemiParties = sandboxNational
    ? sandboxNational.parties
        .filter((p) => p.seats > 0)
        .map((p) => ({
          id: p.party.id,
          label: displayName(p.party),
          color: p.party.color,
          seats: p.seats,
        }))
    : [
        { id: 'D', label: 'D', color: PARTY_D.color, seats: national.projected.d_seats },
        { id: 'R', label: 'R', color: PARTY_R.color, seats: national.projected.r_seats },
      ];
  const hemiCaption =
    viewMode === 'retrospective'
      ? `${retroYear} House under PR`
      : viewMode === 'sandbox'
        ? 'The House in your scenario'
        : 'Projected U.S. House under PR';
  const hemiAria = `${hemiCaption}: ${hemiParties.map((p) => `${p.label} ${p.seats}`).join(', ')}.`;
  const subLabel =
    viewMode === 'retrospective'
      ? `${retroYear} election, under PR`
      : viewMode === 'sandbox'
        ? `In your scenario, under ${reform}`
        : 'Under proportional representation';

  let lede: React.ReactNode;
  let caveat: React.ReactNode = null;

  if (viewMode === 'retrospective') {
    // The clean comparison: PR of the *actual* vote vs. the House it elected.
    lede = (
      <>
        {dGain === 0 ? (
          <>
            In the {retroYear} election, the House voters elected had the same party split that
            proportional representation would have produced. Individual states still differ; see the
            map.
          </>
        ) : (
          <>
            In the {retroYear} election, proportional representation would have shifted the House{' '}
            {shiftPhrase}.
          </>
        )}{' '}
        This uses votes, not polls.
      </>
    );
  } else if (viewMode === 'sandbox') {
    const margin = fmtMargin(meta.generic_ballot_margin);
    const ifVote = (
      <>
        If the national vote were <strong>{margin === 'Tie' ? 'tied' : margin}</strong>
      </>
    );
    const method = reform === 'PR' ? 'proportional representation' : reform;
    const resized = national.seats !== sandboxNational?.total_seats;
    const baseline = resized
      ? `the 2024 result scaled to ${sandboxNational?.total_seats} seats`
      : 'the 2024 result';
    if (minorsActive) {
      const threshold = sandboxPayload!.threshold;
      const partiesWithSeats = sandboxNational.parties.filter((p) => p.seats > 0).length;
      lede = (
        <>
          {minorWinners.length > 0 ? (
            <>
              {ifVote}, {method} would divide the House among {partiesWithSeats} parties:{' '}
              {minorWinners.map((p, i) => (
                <span key={p.party.id}>
                  {i > 0 && (i === minorWinners.length - 1 ? ' and ' : ', ')}
                  <strong
                    className="[overflow-wrap:anywhere]"
                    style={{ color: readableTextColor(p.party.color) }}
                  >
                    {p.party.label}
                  </strong>{' '}
                  would win {seatCount(p.seats)}
                </span>
              ))}
              .
            </>
          ) : (
            <>
              {ifVote}, {minorParties.length === 1 ? 'the new party' : 'the new parties'} (
              <span className="[overflow-wrap:anywhere]">
                {minorParties.map((p) => p.party.label).join(', ')}
              </span>
              ) would win no seats under {method}.
            </>
          )}{' '}
          {threshold > 0
            ? `A party needs at least ${Number((threshold * 100).toFixed(1))}% of a state’s vote to win seats there.`
            : 'No minimum vote share is set.'}
        </>
      );
    } else {
      lede =
        dGain === 0 ? (
          <>
            {ifVote}, {method} would give the same party split as {baseline}.
          </>
        ) : (
          <>
            {ifVote}, {method} would shift the House {shiftPhrase}, compared with {baseline}.
          </>
        );
    }
  } else {
    // Current: today's House vs. PR of the projected statewide vote. Lead with
    // the plain finding — under current polling, how many more seats PR would
    // hand the favored party vs. what they won in 2024 — then (honestly) note how
    // much of that gap is the post-2024 polling swing vs. the district map. The
    // precise structural/swing split is in the "Difference under PR" card below
    // and on the Methodology page.
    const generic = meta.generic_ballot_margin;
    const genericLabel = fmtMargin(generic);
    // After the election freeze this is the final pre-election projection,
    // republished unchanged: say so, and say when.
    const under = copy.frozen ? 'Under the final pre-election polling' : 'Under today’s polling';
    const frozenNote = copy.frozen ? (
      <>
        {' '}This is the final projection
        {copy.frozenOnLong && `, published ${copy.frozenOnLong}`}, before any votes were counted.
      </>
    ) : null;
    if (dGain === 0) {
      lede = (
        <>
          {under} (<strong>{genericLabel}</strong>), a proportional U.S. House would
          give both parties the same number of seats they won in 2024.
          {frozenNote}
        </>
      );
    } else {
      lede = (
        <>
          {under} (<strong>{genericLabel}</strong>), a proportional U.S. House would
          give{' '}
          <strong className={towardColor}>
            {towardParty} {absGain} more {absGain === 1 ? 'seat' : 'seats'}
          </strong>{' '}
          than they won in 2024.
          {frozenNote}
        </>
      );
      if (structuralDGain != null) {
        const swing = dGain - structuralDGain;
        // Signed in the same D-positive convention as the "Difference under PR"
        // card (+ toward Democrats, − toward Republicans). Splitting the gap
        // shows how much is the post-2024 polling swing and how much is PR
        // applied to the 2024 vote itself.
        const part = (v: number) => (
          <strong className={partyColor(v)}>
            {v === 0
              ? 'no seats'
              : `${seatCount(Math.abs(v))} toward ${v > 0 ? 'Democrats' : 'Republicans'}`}
          </strong>
        );
        caveat = (
          <>
            That combines {part(swing)} from the polling swing since 2024 and{' '}
            {part(structuralDGain)} from{' '}
            {/* One piece, or a narrow line leaves the period on its own. */}
            <span className="whitespace-nowrap">
              <button
                type="button"
                onClick={() => onSelectView?.('retrospective')}
                className="underline underline-offset-2 hover:text-brand-navy"
              >
                proportional representation itself
              </button>
              .
            </span>
          </>
        );
      }
    }
  }

  return (
    <section className="max-w-6xl mx-auto w-full px-6 pt-4 sm:pt-6">
      <h1 className="font-serif text-4xl sm:text-6xl font-medium text-brand-navy tracking-tight leading-[1.03]">
        The U.S. House under proportional representation
      </h1>

      {/* Two columns on lg+: the finding + CTAs (left), the hemicycle (right).
        * Stacks on small screens (number → diagram → lede → CTAs). */}
      <div className="mt-4 sm:mt-6 lg:grid lg:grid-cols-2 lg:gap-10 lg:items-center">
        <div>
          {/* Headline shift as a big display number, colored by the party PR favors. */}
          <div className="flex items-end gap-3">
            <span
              className={`font-serif font-semibold tabular-nums leading-[0.85] text-6xl sm:text-7xl ${
                minorsActive ? 'text-stone-700' : dGain === 0 ? 'text-stone-500' : towardColor
              }`}
            >
              {animatedGain}
            </span>
            <span className="pb-1.5 text-sm sm:text-base font-medium leading-snug">
              {minorsActive ? (
                <span className="text-stone-700">
                  {minorSeats === 1 ? 'seat' : 'seats'} won by{' '}
                  {minorParties.length === 1 ? 'the new party' : 'new parties'}
                </span>
              ) : dGain === 0 ? (
                <span className="text-stone-600">seats: no net shift under {reform}</span>
              ) : (
                <>
                  <span className="text-stone-700">{absGain === 1 ? 'seat' : 'seats'}</span>{' '}
                  <span className={towardColor}>toward {towardParty}</span>
                </>
              )}
            </span>
          </div>
          <p className="mt-2 text-[11px] uppercase tracking-wider text-stone-500">{subLabel}</p>

          {/* No week-over-week movement once the projection is frozen. */}
          {viewMode === 'current' && weeklyDelta && !copy.frozen && <WeeklyDeltaChip delta={weeklyDelta} />}

          <p className="mt-4 text-base sm:text-lg text-stone-800 leading-relaxed">{lede}</p>
          {caveat && (
            <p className="mt-3 text-sm sm:text-base text-stone-600 leading-relaxed">{caveat}</p>
          )}
          {/* Polling-error sensitivity band + majority stakes — Current view
            * only: both are the pipeline's projection at ITS swing, so they
            * are meaningless against a sandbox slider or a past cycle (and
            * recomputeWithSwing strips them from those payloads anyway). */}
          {viewMode === 'current' && (meta.uncertainty || meta.majority) && (
            <p className="mt-3 text-sm text-stone-600 leading-relaxed">
              {meta.uncertainty && (
                <>
                  If the polls {copy.frozen ? 'missed' : 'miss'} by the{' '}
                  <Term id="polling-error">
                    historical ±{meta.uncertainty.epsilon_points.toFixed(1)} points
                  </Term>
                  , {describeSeatShiftBand(seatShiftBand(meta.uncertainty, national.actual.d_seats))}.
                </>
              )}
              {meta.majority && (
                <>
                  {meta.uncertainty ? ' ' : ''}
                  {majorityTippingSentence(meta.majority.tipping_margin)}
                </>
              )}
            </p>
          )}

          {/* Which polling average feeds the projection above. Sits right under
            * the uncertainty sentence, where the reader has just been told how
            * much the ballot number matters. */}
          {viewMode === 'current' && ballotVariants && ballotVariants.length > 1 && onVariantChange && (
            <div className="mt-5">
              <BallotVariantToggle
                variants={ballotVariants}
                value={activeVariantId ?? ballotVariants[0].id}
                onChange={onVariantChange}
              />
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
            <Link
              to="/rankings"
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-navy text-white px-4 py-2 hover:bg-brand-navy-mid transition-colors"
            >
              {/* Shorter label on mobile so the button doesn't overflow on
               * iPhone-SE-class widths; full descriptive label on sm+. */}
              <span className="sm:hidden">See state rankings</span>
              <span className="hidden sm:inline">See the most distorted state delegations</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              to="/methodology"
              className="text-stone-600 hover:text-brand-navy underline underline-offset-2"
            >
              How this is calculated
            </Link>
          </div>
        </div>

        {/* Signature visual: the projected chamber rendered as its 435 seats. */}
        <figure className="mt-8 lg:mt-0">
          <Hemicycle parties={hemiParties} ariaLabel={hemiAria} className="w-full max-w-md mx-auto" />
          <figcaption className="mt-2 flex items-center justify-center gap-x-3 gap-y-1 flex-wrap text-xs text-stone-500">
            <span>{hemiCaption}</span>
            <span aria-hidden="true" className={`text-stone-300 ${hemiParties.length > 2 ? 'max-sm:hidden' : ''}`}>·</span>
            <span className={`inline-flex flex-wrap items-baseline ${hemiParties.length === 2 ? 'gap-x-1' : 'gap-x-2'}`}>
              {hemiParties.map((p, i) => (
                <span key={p.id} className={`inline-flex items-baseline ${hemiParties.length === 2 ? 'gap-x-1' : 'gap-x-2'}`}>
                  <span
                    className="font-semibold tabular-nums [overflow-wrap:anywhere]"
                    style={{ color: readableTextColor(p.color) }}
                  >
                    {p.label} {p.seats}
                  </span>
                  {i < hemiParties.length - 1 && (
                    <span className="text-stone-500">{hemiParties.length === 2 ? '/' : '·'}</span>
                  )}
                </span>
              ))}
            </span>
          </figcaption>
        </figure>
      </div>

      {/* Newcomer hook, kept but compact, spanning under the hero. */}
      <aside className="mt-5 rounded-xl border border-stone-200 bg-white/70 px-4 py-3 text-sm text-stone-600 leading-relaxed">
        <span className="font-semibold text-stone-900">What is proportional representation?</span>{' '}
        It gives each party a share of a state’s House seats that roughly matches its share of the
        statewide vote. Today each district elects one member, usually the candidate with the most votes.
      </aside>
    </section>
  );
}

/** Chip date: "Jun 12" / with year on the endpoint ("Jun 19, 2026"). */
function fmtChipDate(iso: string, withYear = false): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  });
}

/**
 * Small pill under the headline: how the Current projection moved over the
 * past week. The ▲ always means "gained seats" — it points up for whichever
 * party benefited; the party is conveyed by the D/R label and the text
 * color (blue vs red), not by the arrow direction. The window can
 * legitimately be 5–10 days when a nightly run was skipped, so the title
 * tooltip carries the exact from → to dates backing the "week" claim.
 */
function WeeklyDeltaChip({ delta }: { delta: WeeklyDelta }) {
  const n = Math.abs(delta.seatDelta);
  const fromLabel = fmtMargin(delta.marginFrom);
  const toLabel = fmtMargin(delta.marginTo);
  // Collapse "(D+6.9 → D+6.9)" noise when both ends format identically.
  const marginPart = fromLabel === toLabel ? `(${toLabel})` : `(${fromLabel} → ${toLabel})`;
  const seats = `seat${n === 1 ? '' : 's'}`;

  let visible: string;
  let srText: string;
  let color: string;
  if (delta.seatDelta > 0) {
    visible = `▲ ${fmtSigned(n)} D ${seats} since last week ${marginPart}`;
    srText = `Democrats gained ${n} ${seats} in the proportional projection since last week; the generic-ballot margin moved from ${fromLabel} to ${toLabel}.`;
    color = 'text-dem';
  } else if (delta.seatDelta < 0) {
    visible = `▲ ${fmtSigned(n)} R ${seats} since last week ${marginPart}`;
    srText = `Republicans gained ${n} ${seats} in the proportional projection since last week; the generic-ballot margin moved from ${fromLabel} to ${toLabel}.`;
    color = 'text-rep';
  } else {
    visible = `No seat change since last week ${marginPart}`;
    srText = `No change in projected seats since last week; the generic-ballot margin is ${toLabel}.`;
    color = 'text-stone-600';
  }

  return (
    <p
      className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium tabular-nums"
      title={`${fmtChipDate(delta.fromDate)} → ${fmtChipDate(delta.toDate, true)}`}
    >
      <span aria-hidden="true" className={color}>{visible}</span>
      <span className="sr-only">{srText}</span>
    </p>
  );
}
