import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { geoAlbersUsa, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { FeatureCollection, Geometry } from 'geojson';
import type { Topology } from 'topojson-specification';
import type { StateProjection, ColorMode } from '../lib/types';
import type { PartyShare, SandboxPayload } from '../lib/sandboxTypes';
import {
  balanceColor,
  distortionColor,
  balanceMargin,
  distortionMargin,
  pluralityColor,
  isMinorParty,
  readableTextColor,
} from '../lib/colors';
import { displayName, PARTY_D, PARTY_R } from '../lib/parties';
import { fmtSigned, formatSeatPct, seatCount } from '../lib/format';
import { mapLabel, seatsHeading, stateLabel } from '../lib/mapLabels';
import { CalledCount } from './CalledCount';
import { SeatBar } from './SeatBar';

/**
 * Sanitize a hex color (or any string) into something safe for use in an
 * SVG element id. Strips the leading `#` and any non-alphanumeric chars.
 */
function safeId(hex: string): string {
  return hex.replace(/[^A-Za-z0-9]/g, '');
}

interface MapProps {
  topology: Topology;
  states: StateProjection[];
  colorMode: ColorMode;
  selectedFips: string | null;
  /** Opens a state. Omitted (embeds), states only show their hover card. */
  onSelect?: (fips: string) => void;
  /**
   * The Sandbox scenario, whose seats replace the states' own. With extra
   * parties active every state is filled with its leading party's color and
   * `colorMode` is ignored; otherwise the usual scales apply.
   */
  sandboxPayload?: SandboxPayload | null;
  /** The past election shown (Retrospective), for the labels and hover card. */
  retroYear?: number;
  /**
   * Phones only: a row of buttons under the map for the Northeast states that
   * are too small to tap.
   */
  smallStateButtons?: boolean;
}

interface StateFeatureProps {
  name: string;
}

/** States with no data — and, on election results, states not yet reporting. */
const NO_DATA_FILL = '#e5e7eb';
/** Distortion-mode fill for a results state whose races aren't all called. */
const UNCALLED_FILL = '#d6d3d1';

/** Northeast states a few pixels wide on a phone, north to south. */
const SMALL_STATES = ['VT', 'NH', 'MA', 'RI', 'CT', 'NJ', 'DE', 'MD'];

const WIDTH = 975;
const HEIGHT = 610;

function USMapInner({
  topology,
  states,
  colorMode,
  selectedFips,
  onSelect,
  sandboxPayload,
  retroYear,
  smallStateButtons = false,
}: MapProps) {
  const [hoverFips, setHoverFips] = useState<string | null>(null);

  // The hover card follows the pointer instead of sitting in a fixed corner,
  // where it covered New England while you hovered it. Positioned by writing
  // the transform straight to the DOM, so a mouse move doesn't re-render the
  // map. It sits below-right of the pointer and flips left / up near an edge.
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const placeTip = useCallback(() => {
    const wrap = wrapRef.current;
    const tip = tipRef.current;
    const p = pointer.current;
    if (!wrap || !tip || !p) return;
    const GAP = 16;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const maxX = wrap.clientWidth;
    const maxY = wrap.clientHeight;
    let x = p.x + GAP;
    if (x + w > maxX) x = p.x - GAP - w;
    let y = p.y + GAP;
    if (y + h > maxY) y = p.y - GAP - h;
    x = Math.max(0, Math.min(x, maxX - w));
    y = Math.max(0, Math.min(y, maxY - h));
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    tip.style.visibility = 'visible';
  }, []);
  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const r = wrapRef.current?.getBoundingClientRect();
      if (!r) return;
      pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      placeTip();
    },
    [placeTip],
  );

  const projectionByFips = useMemo(() => {
    const map = new Map<string, StateProjection>();
    for (const s of states) map.set(s.fips, s);
    return map;
  }, [states]);

  // Fast fips → sandbox state lookup. Empty outside the Sandbox.
  const sandboxByFips = useMemo(() => {
    const m = new Map<string, NonNullable<SandboxPayload['states'][number]>>();
    if (sandboxPayload) {
      for (const s of sandboxPayload.states) m.set(s.fips, s);
    }
    return m;
  }, [sandboxPayload]);

  const geojson = useMemo(() => {
    return feature(topology, topology.objects.states) as unknown as FeatureCollection<
      Geometry,
      StateFeatureProps
    >;
  }, [topology]);

  const pathGen = useMemo(() => {
    const projection = geoAlbersUsa().fitSize([WIDTH, HEIGHT], geojson);
    return geoPath(projection);
  }, [geojson]);

  // Serialized path data, keyed by FIPS. The geometry never changes, so these
  // strings are computed once per topology — deliberately in their own memo
  // rather than folded into `visuals` below, which also depends on colorMode
  // and the sandbox payload.
  //
  // These used to be generated inline in the JSX, twice per state (visual layer
  // + hit layer). That re-serialized all 102 paths out of the 114 KB topology
  // on every render — including every mouse move across the map (setHoverFips)
  // and every tick of the sandbox ballot slider.
  const pathByFips = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of geojson.features) {
      m.set(String(f.id).padStart(2, '0'), pathGen(f) || '');
    }
    return m;
  }, [geojson.features, pathGen]);

  const hovered = hoverFips ? projectionByFips.get(hoverFips) : null;
  // Place the card as soon as it mounts or its contents (and size) change.
  useLayoutEffect(() => {
    if (hoverFips) placeTip();
  }, [hoverFips, placeTip]);

  // Compute per-state visuals up front: solid fill color and, with extra
  // parties active, a list of stripe colors for the diagonal overlay, one per
  // extra party that wins seats without leading the state.
  // Returning fillRef as a final string lets the JSX below stay simple.
  type StateVisual = {
    fips: string;
    feature: (typeof geojson.features)[number];
    state: StateProjection | null;
    fillRef: string;
    ariaLabel?: string;
  };
  type PatternKey = { bg: string; stripes: string[]; id: string };

  const { visuals, patterns } = useMemo(() => {
    const out: StateVisual[] = [];
    const seenPatterns = new Map<string, PatternKey>();
    const hasMinors = !!sandboxPayload && sandboxPayload.minors.length > 0;

    for (const f of geojson.features) {
      const fips = String(f.id).padStart(2, '0');
      const state = projectionByFips.get(fips);
      if (!state) {
        out.push({ fips, feature: f, state: null, fillRef: NO_DATA_FILL });
        continue;
      }

      const sandboxState = sandboxByFips.get(fips);
      let bgColor: string;
      let stripeColors: string[] = [];

      if (sandboxState && hasMinors) {
        // Extra parties active: every state takes its leading party's color,
        // gray on a tie, so the whole map follows the one key in MapLegend.
        bgColor = pluralityColor(
          sandboxState.parties.map((p) => ({ color: p.party.color, seats: p.seats })),
        );
        const leader = findPluralityParty(sandboxState.parties);
        stripeColors = sandboxState.parties
          .filter((p) => isMinorParty(p.party.id) && p.seats > 0 && p !== leader)
          .map((p) => p.party.color);
      } else if (sandboxState) {
        // Two parties: the usual scales, measured on the scenario's seats.
        const projectedD = sandboxState.parties[0]?.seats ?? 0; // D is canonical slot 0
        const projectedR = sandboxState.parties[1]?.seats ?? 0; // R is canonical slot 1
        const total = sandboxState.total_seats;
        // Shifts are measured from the 2024 delegation scaled to the chosen
        // House size, so growth isn't read as a partisan shift.
        const { d_seats: baselineD, r_seats: baselineR } = sandboxState.actual_scaled;
        bgColor =
          colorMode === 'balance'
            ? balanceColor(balanceMargin(projectedD, projectedR, total))
            : distortionColor(distortionMargin(projectedD, projectedR, baselineD, baselineR, total));
      } else if (state.result?.status === 'pending') {
        // Election results, nothing counted yet: no-data gray, whatever the
        // color mode (its `projected` is the frozen projection, not a result).
        bgColor = NO_DATA_FILL;
      } else if (colorMode === 'distortion' && (state.result?.as_elected.uncalled_seats ?? 0) > 0) {
        // Election results with races still uncalled: the as-elected side is
        // incomplete, so a distortion color would measure the gap between two
        // partial numbers. Neutral until every race in the state is called.
        bgColor = UNCALLED_FILL;
      } else {
        // Not in Sandbox view: original two-party rendering from
        // effectivePayload's projected counts.
        const margin =
          colorMode === 'balance'
            ? balanceMargin(state.projected.d_seats, state.projected.r_seats, state.seats)
            : distortionMargin(
                state.projected.d_seats,
                state.projected.r_seats,
                state.actual.d_seats,
                state.actual.r_seats,
                state.seats,
              );
        bgColor = colorMode === 'balance' ? balanceColor(margin) : distortionColor(margin);
      }

      let fillRef = bgColor;
      if (stripeColors.length > 0) {
        const id = `stripe-${safeId(bgColor)}-${stripeColors.map(safeId).join('-')}`;
        if (!seenPatterns.has(id)) {
          seenPatterns.set(id, { bg: bgColor, stripes: stripeColors, id });
        }
        fillRef = `url(#${id})`;
      }

      out.push({
        fips,
        feature: f,
        state,
        fillRef,
        ariaLabel: stateLabel(state, colorMode, { sandboxPayload, retroYear }, sandboxState),
      });
    }

    return { visuals: out, patterns: Array.from(seenPatterns.values()) };
  }, [geojson.features, projectionByFips, sandboxByFips, colorMode, sandboxPayload, retroYear]);

  return (
    <>
      <div ref={wrapRef} className="relative" onPointerMove={handlePointerMove}>
        {/* role="img" only when the states aren't buttons. ARIA prunes every
          * descendant of an img-role element from the accessibility tree, which
          * would silence the per-state buttons below (each carrying its own
          * aria-label) while leaving them keyboard-focusable. Home also renders
          * an sr-only table with the same numbers as a linear summary. */}
        <svg
          role={onSelect ? undefined : 'img'}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full h-auto"
          aria-label={mapLabel({ sandboxPayload, retroYear })}
        >
          {/* Pattern defs for diagonal stripes on states where an extra party
            * wins seats without leading. One <pattern> per unique (bg,
            * stripe-colors) combo. Stripes are 3 wide on a 9 period, so the
            * leading party's color stays dominant however many parties there
            * are; two extra parties alternate, three take turns. */}
          {patterns.length > 0 && (
            <defs>
              {patterns.map((p) => {
                const period = 9;
                const stripeWidth = 3;
                const width = period * p.stripes.length;
                return (
                  <pattern
                    key={p.id}
                    id={p.id}
                    patternUnits="userSpaceOnUse"
                    width={width}
                    height={period}
                    patternTransform="rotate(45)"
                  >
                    <rect width={width} height={period} fill={p.bg} />
                    {p.stripes.map((c, i) => (
                      <line
                        key={`stripe-${i}-${c}`}
                        x1={i * period + stripeWidth / 2}
                        y1={0}
                        x2={i * period + stripeWidth / 2}
                        y2={period}
                        stroke={c}
                        strokeWidth={stripeWidth}
                      />
                    ))}
                  </pattern>
                );
              })}
            </defs>
          )}
          {/* Visual layer: choropleth fill + selection/hover stroke. Tweens the
            * fill on view/slider/method changes. This layer is NON-interactive
            * ([pointer-events:none]); every click, hover, and focus is handled
            * by the transparent hit layer rendered on top (below).
            *
            * Why the split: the interactive element's fill used to swap between
            * a solid color and a url(#stripe-…) pattern (when a minor wins seats)
            * mid-transition. SVG hit-testing keys off the fill's paint state, and
            * Chromium can drop clicks on an element whose paint is changing —
            * even with pointer-events:all (the prior fix, which wasn't enough).
            * The hit layer's fill is always transparent and never transitions,
            * so it stays reliably clickable regardless of the visual fill. */}
          {visuals.map((v) => {
            if (!v.state) {
              return (
                <path
                  key={v.fips}
                  d={pathByFips.get(v.fips) ?? ''}
                  fill={v.fillRef}
                  stroke="#fff"
                  strokeWidth={0.75}
                />
              );
            }
            const isSelected = selectedFips === v.fips;
            const isHover = hoverFips === v.fips;
            return (
              <path
                key={v.fips}
                d={pathByFips.get(v.fips) ?? ''}
                fill={v.fillRef}
                stroke="#fff"
                strokeWidth={isHover && !isSelected ? 1.5 : 0.75}
                className="transition-[fill,stroke-width] duration-200 ease-out motion-reduce:transition-none [pointer-events:none]"
              />
            );
          })}
          {/* The selected state's outline, drawn after every state so its
            * neighbors' white borders can't cover part of it. */}
          {selectedFips && pathByFips.get(selectedFips) && (
            <path
              d={pathByFips.get(selectedFips)}
              fill="none"
              stroke="#1F2E4D"
              strokeWidth={2}
              strokeLinejoin="round"
              className="[pointer-events:none]"
            />
          )}
          {/* Hit layer: one transparent, never-transitioning path per state,
            * stacked on top of the visual layer. Owns the interaction handlers
            * and a11y. data-fips lives here (not on the visual paths) so the
            * focus-restore selector in Home (svg path[data-fips=…]) targets the
            * focusable element. */}
          {visuals.map((v) =>
            v.state ? (
              <path
                key={v.fips}
                d={pathByFips.get(v.fips) ?? ''}
                fill="transparent"
                className={`${onSelect ? 'cursor-pointer ' : ''}[pointer-events:all]`}
                data-fips={v.fips}
                onMouseEnter={() => setHoverFips(v.fips)}
                onMouseLeave={() => setHoverFips(null)}
                {...(onSelect && {
                  onClick: () => onSelect(v.fips),
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': v.ariaLabel,
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(v.fips);
                    }
                  },
                })}
              />
            ) : null,
          )}
        </svg>
        {hovered && (
          <div
            ref={tipRef}
            className="absolute top-0 left-0 z-10 pointer-events-none"
            style={{ visibility: 'hidden' }}
          >
            <Tooltip
              state={hovered}
              sandboxState={sandboxByFips.get(hovered.fips) ?? null}
              heading={seatsHeading(hovered, { sandboxPayload, retroYear })}
              electedYear={retroYear ?? 2024}
            />
          </div>
        )}
      </div>
      {smallStateButtons && onSelect && (
        <div
          role="group"
          aria-label="Small Northeast states"
          className="mt-2 grid grid-cols-4 min-[360px]:grid-cols-8 gap-1.5 sm:hidden"
        >
          {SMALL_STATES.map((code) => {
            const v = visuals.find((x) => x.state?.code === code);
            if (!v) return null;
            return (
              <button
                key={code}
                type="button"
                onClick={() => onSelect(v.fips)}
                aria-label={`${code}, ${v.ariaLabel}`}
                className={[
                  'h-8 rounded border text-xs font-medium',
                  selectedFips === v.fips
                    ? 'bg-brand-navy text-white border-brand-navy'
                    : 'border-stone-300 text-stone-700',
                ].join(' ')}
              >
                {code}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

/**
 * Local helper: return the party with the most seats, or null on a tie.
 * Distinct from `pluralityColor` (which returns a hex string) because the
 * stripe logic needs the party's id to decide if it's a major or minor.
 */
function findPluralityParty(parties: PartyShare[]): PartyShare | null {
  let winner: PartyShare | null = null;
  let tie = false;
  for (const p of parties) {
    if (winner === null || p.seats > winner.seats) {
      winner = p;
      tie = false;
    } else if (p.seats === winner.seats) {
      tie = true;
    }
  }
  return tie ? null : winner;
}

/**
 * The map re-renders on every parent state change — and Home re-renders on
 * every sandbox slider tick. Memoizing means a parent render that didn't
 * actually change the map's props (e.g. the ballot readout updating) skips the
 * 51-state diff entirely. All props are stable references from Home's memos,
 * so the default shallow comparison is enough.
 */
export const USMap = memo(USMapInner);

function Tooltip({
  state,
  sandboxState,
  heading,
  electedYear,
}: {
  state: StateProjection;
  sandboxState: SandboxPayload['states'][number] | null;
  /** What the seats are: "Under PR (2016 vote)", "Projected under MMD-4". */
  heading: string;
  /** The election behind the "As elected" line. */
  electedYear: number;
}) {
  // In the Sandbox the seats come from the scenario, so the method, extra
  // parties and House size are reflected.
  const shown = sandboxState
    ? sandboxState.parties
        .filter((p) => !isMinorParty(p.party.id) || p.seats > 0)
        .map((p) => ({ id: p.party.id, color: p.party.color, seats: p.seats, label: displayName(p.party) }))
    : [
        { id: 'D', color: PARTY_D.color, seats: state.projected.d_seats, label: 'D' },
        { id: 'R', color: PARTY_R.color, seats: state.projected.r_seats, label: 'R' },
      ];
  const hasMinorSeats = shown.length > 2;
  const projectedTotal = sandboxState ? sandboxState.total_seats : state.seats;
  const actualTotal = state.actual.d_seats + state.actual.r_seats;
  // Compare against the 2024 delegation scaled to the chosen House size, so a
  // bigger House isn't shown as a partisan gain.
  const baselineD = sandboxState ? sandboxState.actual_scaled.d_seats : state.actual.d_seats;
  const dGain = (shown[0]?.seats ?? 0) - baselineD;
  const uncalled = state.result?.as_elected.uncalled_seats ?? 0;
  if (state.result?.status === 'pending') {
    return (
      <div className="w-52 bg-white/95 backdrop-blur-sm border border-stone-200 rounded-xl px-3 py-2.5 shadow-lg text-sm pointer-events-none">
        <div className="font-semibold text-stone-900">{state.name}</div>
        <div className="text-stone-600 text-xs">{seatCount(state.seats)}</div>
        <div className="mt-1 text-stone-700">No votes reported yet</div>
        <div className="text-xs text-stone-500 mt-1">
          Final projection under PR:{' '}
          <span className="whitespace-nowrap">D {state.projected.d_seats} / R {state.projected.r_seats}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="w-52 bg-white/95 backdrop-blur-sm border border-stone-200 rounded-xl px-3 py-2.5 shadow-lg text-sm pointer-events-none">
      <div className="font-semibold text-stone-900">{state.name}</div>
      <div className="text-stone-600 text-xs">{seatCount(projectedTotal)}</div>
      <div className="mt-1.5 text-[10px] uppercase tracking-wider text-stone-500 font-medium">{heading}</div>
      {/* Two parties read "D 32 / R 20" on one line; three or more are a list. */}
      <div className={hasMinorSeats ? 'mt-0.5 flex items-baseline gap-x-2 flex-wrap' : 'mt-0.5 whitespace-nowrap'}>
        {shown.map((p, i) => (
          <span key={p.id}>
            <span
              className="font-medium [overflow-wrap:anywhere]"
              style={{ color: readableTextColor(p.color) }}
            >
              {p.label} {p.seats}
              <span className="ml-1 text-[11px] font-normal text-stone-500 tabular-nums">
                {formatSeatPct(p.seats, projectedTotal)}
              </span>
            </span>
            {i < shown.length - 1 && (
              <span className="text-stone-500">{hasMinorSeats ? ' ·' : ' / '}</span>
            )}
          </span>
        ))}
      </div>
      <SeatBar className="h-1.5 mt-1.5" parties={shown} />
      {state.result ? (
        // Election results: the seats called so far, with the uncalled
        // remainder as its own count.
        <div className="mt-2 pt-1.5 border-t border-stone-200">
          <div className="text-[10px] uppercase tracking-wider text-stone-500 font-medium">
            {uncalled > 0 ? 'Called so far' : 'As elected'}
          </div>
          <div className="text-sm font-medium">
            <CalledCount seats={state.result.as_elected} />
          </div>
        </div>
      ) : (
        <div className="text-xs text-stone-500 mt-1.5">
          As elected ({electedYear}):{' '}
          <span className="whitespace-nowrap tabular-nums">
            D {state.actual.d_seats} {formatSeatPct(state.actual.d_seats, actualTotal)}
            {' / '}R {state.actual.r_seats} {formatSeatPct(state.actual.r_seats, actualTotal)}
          </span>
          {/* No "(+X D)" with extra parties: it is a two-party measure and
            * misleads when votes are split more ways. */}
          {!hasMinorSeats && dGain !== 0 && (
            <span className={dGain > 0 ? 'text-dem' : 'text-rep'}>
              {' '}({fmtSigned(dGain)} D
              {projectedTotal !== state.seats && ` vs. 2024 scaled to ${seatCount(projectedTotal)}`})
            </span>
          )}
        </div>
      )}
    </div>
  );
}
