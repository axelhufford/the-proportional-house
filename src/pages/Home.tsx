import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import type { Topology } from 'topojson-specification';
import { ChartSkeleton } from '../components/ChartSkeleton';
import { ClosestSeats } from '../components/ClosestSeats';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { DelegationDotMap, type DelegationSet } from '../components/DelegationDotMap';
import { FeaturedScenarios } from '../components/FeaturedScenarios';
import { HomeSkeleton } from '../components/HomeSkeleton';
import { LoadWhenNear } from '../components/LoadWhenNear';
import { Reveal } from '../components/Reveal';
import { HomeHero } from '../components/HomeHero';
import { ProjectionScorecard } from '../components/ProjectionScorecard';
import { CalledCount } from '../components/CalledCount';
import { PENDING_COLOR, ResultsHero } from '../components/ResultsHero';
import { SeatBar } from '../components/SeatBar';
import { ResultsSummary } from '../components/ResultsSummary';
import { USMap } from '../components/Map';
import { MapDataTable } from '../components/MapDataTable';
import { MapLegend } from '../components/MapLegend';
import { MethodComparisonTable } from '../components/MethodComparisonTable';
import {
  defaultMinorState,
  type MinorState,
  type MinorPresetSelector,
} from '../components/MinorPartyControls';
import { NationalSummary } from '../components/NationalSummary';
import { ModeToggle } from '../components/ModeToggle';
import { SegmentedControl } from '../components/SegmentedControl';
import { RetrospectiveTrend } from '../components/RetrospectiveTrend';
import { Sandbox } from '../components/Sandbox';
import { StateDetail } from '../components/StateDetail';
import {
  buildCustomParty,
  CUSTOM_DEFAULT_COLOR,
  type MinorSlot,
  PARTY_D,
  PARTY_R,
  PRESET_MINORS,
} from '../lib/parties';
import {
  CUBE_ROOT_HOUSE_SIZE,
  WYOMING_RULE_HOUSE_SIZE,
} from '../lib/apportionment';
import { ALL_METHODS, resolveEffectiveMethod, type AllocationMethodKind } from '../lib/methods';
import { fetchJson } from '../lib/fetchJson';
import { ELECTION_CYCLE, isFrozen, projectionCopy } from '../lib/election';
import {
  calledDelegation,
  hasResults,
  prDelegation,
  resultsStatusLabel,
  resultsToProjectionPayload,
} from '../lib/results';
import { fmtMargin, seatCount } from '../lib/format';
import { UrlWriter } from '../lib/urlWriter';
import {
  buildSandboxPayload,
  DEFAULT_HOUSE_SIZE,
  SANDBOX_BOUNDS,
  type MinorPartySpec,
} from '../lib/sandboxSwing';
import { scenarioHouseSize, type Scenario } from '../lib/scenarios';
import { computeWeeklyDelta } from '../lib/weeklyDelta';
import type { StateDelegation } from '../lib/seatDots';
import type { SandboxPayload } from '../lib/sandboxTypes';
import { recomputeWithSwing } from '../lib/swing';
import {
  applyVariant,
  ballotVariants,
  DEFAULT_VARIANT_ID,
  resolveVariant,
} from '../lib/ballotVariant';
import { cycleToProjectionPayload } from '../lib/retrospective';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { datasetSchema, ROUTE_META } from '../lib/routeMeta';
import type { ProjectionPayload, ViewMode, ColorMode, RetrospectivesPayload, StateRetroPoint, HistoryPayload, HouseCompositionPayload, ResultsPayload } from '../lib/types';

// recharts is ~110 KB gzipped. Lazy-load the polling chart so it lands in its
// own chunk after first paint — keeps it out of the initial bundle and off the
// homepage LCP path. The chunk fetches as soon as the Current view renders.
const PollingTrendChart = lazy(() => import('../components/PollingTrendChart'));
// The projection-over-time chart is also recharts — its own lazy chunk.
const ProjectionHistoryChart = lazy(() => import('../components/ProjectionHistoryChart'));

/** In place of a chart whose script didn't arrive, or that failed to draw. */
const CHART_FAILED = (
  <p role="status" className="text-sm text-stone-600">
    The chart didn’t load. Try refreshing.
  </p>
);

/** How long the home page waits for the results file before showing something else. */
const RESULTS_WAIT_MS = 10_000;

interface HomeProps {
  onMetaChange?: (payload: ProjectionPayload) => void;
}

const VIEW_MODES: ViewMode[] = ['current', 'retrospective', 'sandbox'];
const COLOR_MODES: ColorMode[] = ['balance', 'distortion'];

// Retrospective cycles — pre-data fallback only. The selector and validation
// are data-driven off retrospectives.json (a rolling window of the most recent
// cycles), so a new cycle landing in the data doesn't require touching this.
const RETRO_YEARS = [2016, 2018, 2020, 2022, 2024];
const RETRO_DEFAULT_YEAR = RETRO_YEARS[RETRO_YEARS.length - 1];

// Accept any plausible cycle year; the fetch handler snaps it to the cycles
// retrospectives.json actually carries once that loads. Hardcoding the list
// here would permanently reject deep links to cycles added after this build.
function parseRetroYear(raw: string | null): number {
  const n = raw ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : RETRO_DEFAULT_YEAR;
}

function parseViewMode(raw: string | null): ViewMode {
  return raw && (VIEW_MODES as string[]).includes(raw) ? (raw as ViewMode) : 'current';
}

// The view is a real, shareable route path; scenario controls stay query params.
const VIEW_PATH: Record<ViewMode, string> = {
  current: '/',
  retrospective: '/retrospective',
  sandbox: '/sandbox',
};
function pathToView(pathname: string): ViewMode | null {
  if (pathname === '/retrospective') return 'retrospective';
  if (pathname === '/sandbox') return 'sandbox';
  if (pathname === '/') return 'current';
  return null;
}
function parseColorMode(raw: string | null): ColorMode {
  return raw && (COLOR_MODES as string[]).includes(raw) ? (raw as ColorMode) : 'balance';
}
// Which generic-ballot average drives the projection. Validated against the
// payload (not a fixed list) in `resolveVariant`, so a ?avg= naming a variant
// the pipeline has stopped publishing falls back to the default instead of
// rendering nothing.
function parseVariantId(raw: string | null): string {
  return raw && /^[a-z0-9_-]{1,24}$/.test(raw) ? raw : DEFAULT_VARIANT_ID;
}
function parseBallot(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < -15 || n > 15) return null;
  // Snap to 0.1 to match the slider step.
  return Math.round(n * 10) / 10;
}

/** Hex color regex without the `#` — exactly 6 hex chars. */
const HEX_RE = /^[0-9A-Fa-f]{6}$/;

/**
 * URL serialization for sandbox minor parties.
 *
 *   ?minor1=prog:6.0:85:15     → Progressive Left at 6%, 85/15 draw (canonical)
 *   ?minor1=prog:6.0           → legacy shorthand, falls back to canonical 85/15 draw
 *   ?minor1=af:8.0:60:40       → America First at 8% with a customized draw
 *   ?minor1=custom:8.0:50:50:6E6E6E:Forward+Party
 *                              → Custom party, 8% share, 50/50 draw, gray color, label
 *   ?minor1=custom:8.0:50:50:Forward+Party
 *                              → legacy Custom (no color), defaults to gray
 *
 * Draw fields are optional for the preset forms so old bookmarks keep
 * working; serialization always emits them so the URL round-trips even
 * when the user has tweaked a preset's draw ratio.
 *
 * For Custom the color field sits between draw and label. Parser tries
 * to interpret field 4 as a 6-char hex; if it doesn't match, treats it
 * as the label (legacy path) and defaults the color to gray.
 */
/** Stable per-session id for a restored minor's React key (not serialized). */
function newMinorId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `minor-${Math.random().toString(36).slice(2)}`;
}

/** A hand-written link can hold a bare "%" ("50% off"), which isn't valid encoding. */
function decodeLabel(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function parseMinors(params: URLSearchParams): MinorState[] {
  return ['minor1', 'minor2', 'minor3']
    .map((key) => parseMinor(params.get(key)))
    .filter((m): m is MinorState => m !== null);
}

function parseMinor(raw: string | null): MinorState | null {
  if (!raw) return null;
  const parts = raw.split(':');
  const presetRaw = parts[0]?.toUpperCase();
  const sharePct = Number(parts[1]);
  if (!Number.isFinite(sharePct) || sharePct < 0 || sharePct > 25) return null;
  // Snap to the precision the link is written back with (0.1%, whole-percent
  // draws), so a hand-written 5.25 shows the same House here and when shared on.
  const share = Math.round(sharePct * 10) / 1000;

  // Optional explicit draw — accepted for any preset, required for Custom.
  // For PROG / AF, omitting means "use the preset's canonical ratio."
  const drawDPct = parts.length > 2 ? Number(parts[2]) : NaN;
  const explicitDrawD =
    Number.isFinite(drawDPct) && drawDPct >= 0 && drawDPct <= 100 ? Math.round(drawDPct) / 100 : undefined;

  if (presetRaw === 'PROG' || presetRaw === 'AF') {
    return {
      id: newMinorId(),
      presetId: presetRaw as MinorPresetSelector,
      share,
      drawD: explicitDrawD ?? PRESET_MINORS[presetRaw].draw_from.D,
    };
  }
  if (presetRaw === 'CUSTOM') {
    if (explicitDrawD === undefined) return null; // Custom must specify draw
    // Field 4 might be a hex color (new format) or the label (legacy).
    const rawField4 = parts[4];
    let color: string | undefined;
    let labelField: string | undefined;
    if (rawField4 && HEX_RE.test(rawField4)) {
      color = `#${rawField4.toUpperCase()}`;
      labelField = parts[5];
    } else {
      color = undefined; // defaults to CUSTOM_DEFAULT_COLOR
      labelField = rawField4;
    }
    const label = labelField ? decodeLabel(labelField) : undefined;
    return {
      id: newMinorId(),
      presetId: 'CUSTOM',
      share,
      drawD: explicitDrawD,
      color: color || CUSTOM_DEFAULT_COLOR,
      label,
    };
  }
  return null;
}

function serializeMinor(m: MinorState): string {
  const sharePct = (m.share * 100).toFixed(1);
  const drawDPct = Math.round((m.drawD ?? 0.5) * 100);
  const drawRPct = 100 - drawDPct;
  if (m.presetId === 'CUSTOM') {
    // Color hex stripped of the leading `#` so it doesn't need URL escaping.
    const colorHex = (m.color || CUSTOM_DEFAULT_COLOR).replace(/^#/, '').toUpperCase();
    const labelPart = m.label && m.label.trim() ? `:${encodeURIComponent(m.label.trim())}` : '';
    return `custom:${sharePct}:${drawDPct}:${drawRPct}:${colorHex}${labelPart}`;
  }
  // Always include draw for presets too — round-trips a customized
  // Progressive Left at 60/40 without losing the user's tweak.
  return `${m.presetId.toLowerCase()}:${sharePct}:${drawDPct}:${drawRPct}`;
}

/**
 * Parse the ?method= URL param. Accepts case-insensitive forms like
 * "pr" / "PR" / "mmd-3" / "MMP-50". Returns null for unknown values so
 * Home can fall back to the default (PR).
 */
/** Sandbox slider bounds — shared with Sandbox.tsx so the parsers below always
  * accept exactly what the sliders can emit. See SANDBOX_BOUNDS. */
const { mmdMin: MMD_MIN, mmdMax: MMD_MAX, mmpPctMin: MMP_PCT_MIN, mmpPctMax: MMP_PCT_MAX } =
  SANDBOX_BOUNDS;

interface ParsedMethod {
  method: AllocationMethodKind;
  /** Off-grid MMD magnitude override (null when canonical 3/5). */
  mmdMagnitude: number | null;
  /** Off-grid MMP single-member fraction override (null when canonical 0.5). */
  mmpSmdShare: number | null;
}

/**
 * Parse the ?method= param into a method + optional slider overrides.
 * Accepts the canonical presets ("pr" / "mmd-3" / "mmp-50" …) plus
 * off-grid forms "mmd-N" (N = magnitude) and "mmp-N" (N = SMD percent).
 * Returns null for unknown values so Home falls back to PR.
 */
function parseMethod(raw: string | null): ParsedMethod | null {
  if (!raw) return null;
  const s = raw.toLowerCase().trim();
  const upper = s.toUpperCase();
  if ((ALL_METHODS as string[]).includes(upper)) {
    return { method: upper as AllocationMethodKind, mmdMagnitude: null, mmpSmdShare: null };
  }
  const mmd = s.match(/^mmd-(\d+)$/);
  if (mmd) {
    const n = Number(mmd[1]);
    if (n >= MMD_MIN && n <= MMD_MAX) {
      return {
        method: n === 5 ? 'MMD-5' : 'MMD-3',
        mmdMagnitude: n === 3 || n === 5 ? null : n,
        mmpSmdShare: null,
      };
    }
  }
  const mmp = s.match(/^mmp-(\d+)$/);
  if (mmp) {
    const pct = Number(mmp[1]);
    if (pct >= MMP_PCT_MIN && pct <= MMP_PCT_MAX) {
      return { method: 'MMP-50', mmdMagnitude: null, mmpSmdShare: pct === 50 ? null : pct / 100 };
    }
  }
  return null;
}

function parseThreshold(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 10) return null;
  // Snap to 0.1%, as the link is written back.
  return Math.round(n * 10) / 1000;
}

const DEFAULT_THRESHOLD = SANDBOX_BOUNDS.defaultThreshold;

/** Acceptable House size range — 435 today; reform proposals go up. */
const MIN_HOUSE_SIZE = SANDBOX_BOUNDS.houseSizeMin;
const MAX_HOUSE_SIZE = SANDBOX_BOUNDS.houseSizeMax;

/**
 * Parse the ?house= URL param. Accepts numeric values (435–800) and
 * semantic shortcuts:
 *   wyoming → Wyoming Rule (~573)
 *   cube    → cube root rule (~692)
 * Returns null on invalid input so Home can fall back to the default 435.
 */
function parseHouseSize(raw: string | null): number | null {
  if (!raw) return null;
  const lower = raw.toLowerCase().trim();
  if (lower === 'wyoming') return WYOMING_RULE_HOUSE_SIZE;
  if (lower === 'cube' || lower === 'cuberoot' || lower === 'cube-root') return CUBE_ROOT_HOUSE_SIZE;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < MIN_HOUSE_SIZE || n > MAX_HOUSE_SIZE) return null;
  return n;
}

/** Convert a UI MinorState into the swing-math MinorPartySpec. */
function buildSpec(m: MinorState, slot: MinorSlot): MinorPartySpec {
  if (m.presetId === 'CUSTOM') {
    const drawD = m.drawD ?? 0.5;
    return {
      party: buildCustomParty({
        label: m.label,
        draw_from: { D: drawD, R: 1 - drawD },
        slot,
        color: m.color,
      }),
      national_share: m.share,
    };
  }
  // Preset minors: keep the preset's label/color/id but honor any
  // user-customized draw ratio. When `m.drawD` matches the preset's
  // canonical value, this is a no-op; when the user has tweaked the
  // slider, the spec carries the new ratio through to the swing math.
  const preset = PRESET_MINORS[m.presetId];
  const drawD = m.drawD ?? preset.draw_from.D;
  return {
    party: {
      ...preset,
      draw_from: { D: drawD, R: 1 - drawD },
    },
    national_share: m.share,
  };
}

/**
 * HomeView reads its scenario (view, sandbox parties, method, House size, …)
 * from the URL when it mounts; after that the state drives the URL, not the
 * reverse. The three view paths share one mounted HomeView (Layout gives them
 * one error-boundary key), so switching views in-page keeps the loaded data and
 * every control's state.
 *
 * Back/Forward is different: it can land on a URL whose scenario differs from
 * the current state. A history move to another path remounts the view to re-read
 * the URL, exactly like a fresh visit. A move within one path (closing a state
 * panel, undoing a color change) re-reads the URL in place; see "URL → app
 * state" in HomeView.
 */
export function Home(props: HomeProps) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const [seen, setSeen] = useState({ pathname: location.pathname, generation: 0 });
  if (location.pathname !== seen.pathname) {
    setSeen({
      pathname: location.pathname,
      generation: navigationType === 'POP' ? seen.generation + 1 : seen.generation,
    });
  }
  return <HomeView key={seen.generation} {...props} />;
}

function HomeView({ onMetaChange }: HomeProps) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();

  const [payload, setPayload] = useState<ProjectionPayload | null>(null);
  const [topology, setTopology] = useState<Topology | null>(null);
  const [error, setError] = useState(false);
  const [selectedFips, setSelectedFips] = useState<string | null>(null);
  // Initialize view + color from URL on first render so deep links land in
  // the right mode without an intermediate flash. View comes from the path
  // (/retrospective, /sandbox); legacy `?view=` links are honored as a fallback.
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    // Path is canonical (/retrospective, /sandbox). On the bare home path,
    // honor a legacy ?view= deep link (the sync effect auto-upgrades it to the
    // clean path); otherwise default to Current.
    if (location.pathname === '/retrospective') return 'retrospective';
    if (location.pathname === '/sandbox') return 'sandbox';
    return parseViewMode(searchParams.get('view'));
  });
  const [colorMode, setColorMode] = useState<ColorMode>(() => parseColorMode(searchParams.get('color')));
  // Which published generic-ballot average drives the Current view.
  const [variantId, setVariantId] = useState<string>(() => parseVariantId(searchParams.get('avg')));

  // The averages on offer and the one selected. Resolved against the payload so
  // a ?avg= naming a variant the pipeline has stopped publishing (e.g. the LV
  // average dropping below its poll floor) degrades to the standard average
  // rather than to a blank page. Declared here, above the effects and memos
  // that read `liveBallot`, so those can list it as a dependency.
  const variants = useMemo(() => (payload ? ballotVariants(payload) : []), [payload]);
  const activeVariant = useMemo(
    () => (payload ? resolveVariant(payload, variantId) : null),
    [payload, variantId],
  );
  // Today's polling margin under the selected average. Everything that means
  // "the live number" — the Sandbox slider's anchor and its Reset target, the
  // ?ballot= omission test — reads this rather than meta.generic_ballot_margin,
  // so Reset snaps to the number the user is actually looking at.
  const liveBallot = activeVariant?.margin ?? payload?.meta.generic_ballot_margin ?? 0;

  // Per-view document title/description/canonical (each view path has its own).
  const routeMeta = ROUTE_META[VIEW_PATH[viewMode]] ?? ROUTE_META['/'];
  useDocumentTitle(routeMeta.title, routeMeta.description, routeMeta.canonicalPath);

  // Multi-cycle retrospectives + the selected cycle (Retrospective view only).
  const [retros, setRetros] = useState<RetrospectivesPayload | null>(null);
  // True once retrospectives.json has loaded or failed. Until then the
  // Retrospective view can't tell a past cycle from its 2024 fallback.
  const [retrosSettled, setRetrosSettled] = useState(false);
  // Today's chamber from the Clerk. Display-only — never feeds the projection.
  const [composition, setComposition] = useState<HouseCompositionPayload | null>(null);
  // Projection-over-time series (accumulates daily). Non-fatal if absent.
  const [history, setHistory] = useState<HistoryPayload | null>(null);
  // Election results (public/data/results_<cycle>.json). See the effect below.
  const [resultsFile, setResultsFile] = useState<ResultsPayload | null>(null);
  const [resultsLoad, setResultsLoad] = useState<'loading' | 'slow' | 'done' | 'failed'>('loading');
  const [resultsAttempt, setResultsAttempt] = useState(0);
  const [retroYear, setRetroYear] = useState<number>(() => parseRetroYear(searchParams.get('year')));
  // Sandbox slider state: hypothetical generic-ballot margin in points.
  // null means "wherever the live average is"; the ?ballot= param overrides it.
  const [sandboxBallot, setSandboxBallot] = useState<number | null>(() => parseBallot(searchParams.get('ballot')));
  // The margin the Sandbox shows. The slider moves in tenths, so it can't land on
  // an average of 8.933; a value that prints the same label ("D+8.9") is taken
  // as the average itself, so one label never stands for two different Houses.
  const ballot =
    sandboxBallot === null || fmtMargin(sandboxBallot) === fmtMargin(liveBallot)
      ? liveBallot
      : sandboxBallot;
  // Sandbox extended mode: up to three minor parties + a per-state threshold.
  // Initialized from URL params (?minor1…3, ?threshold). Empty array means
  // extended mode is off and rendering stays two-party.
  const [minors, setMinors] = useState<MinorState[]>(() => parseMinors(searchParams));
  const [threshold, setThreshold] = useState<number>(
    () => parseThreshold(searchParams.get('threshold')) ?? DEFAULT_THRESHOLD,
  );
  // Allocation method (PR | MMD-3 | MMD-5 | MMP-50). Defaults to PR so
  // existing URLs without ?method= behave identically to before. The two
  // override states let an MMD/MMP method be dialed off its preset value
  // (e.g. MMD-4, MMP-30); null means "use the preset's canonical value".
  const initialMethod = parseMethod(searchParams.get('method'));
  const [method, setMethod] = useState<AllocationMethodKind>(() => initialMethod?.method ?? 'PR');
  const [mmdMagnitude, setMmdMagnitude] = useState<number | null>(
    () => initialMethod?.mmdMagnitude ?? null,
  );
  const [mmpSmdShare, setMmpSmdShare] = useState<number | null>(
    () => initialMethod?.mmpSmdShare ?? null,
  );

  // Picking a preset method button clears any slider override so the slider
  // snaps to that preset's canonical magnitude/share.
  const handleMethodChange = useCallback((m: AllocationMethodKind) => {
    setMethod(m);
    setMmdMagnitude(null);
    setMmpSmdShare(null);
  }, []);

  // A featured-scenario chip on the Current view: jump into the sandbox with
  // the scenario pre-applied. Must go through the setters (not a navigate to
  // /sandbox?…) — URL params only initialize state on mount, and the URL-sync
  // effect below then emits the canonical shareable URL for us. The ballot is
  // left at whatever the live polling (or the user) set, matching the
  // in-sandbox scenario strip.
  const handleApplyScenario = useCallback(
    (s: Scenario) => {
      setViewMode('sandbox');
      setMinors(s.config.minors.map((id) => defaultMinorState(id)));
      if (s.config.minors.length > 0) setThreshold(DEFAULT_THRESHOLD);
      handleMethodChange(s.config.method);
      setHouseSize(scenarioHouseSize(s.config));
    },
    [handleMethodChange],
  );
  // Total House size — 435 by default. Wyoming Rule ≈ 573, cube root ≈ 692.
  // Only meaningful in Sandbox; ignored in Current / Retrospective.
  const [houseSize, setHouseSize] = useState<number>(
    () => parseHouseSize(searchParams.get('house')) ?? DEFAULT_HOUSE_SIZE,
  );
  // The URL has a `state=XX` (state code) param that resolves to a FIPS once
  // the payload loads. Stash it pending payload-load.
  const pendingStateCodeRef = useRef<string | null>(searchParams.get('state'));
  // Track the FIPS of the last-clicked state so we can return keyboard focus
  // to it when the state-detail dialog closes.
  const lastSelectedFipsRef = useRef<string | null>(null);

  const handleSelect = useCallback((fips: string) => {
    lastSelectedFipsRef.current = fips;
    setSelectedFips(fips);
  }, []);

  const handleDeselect = useCallback(() => {
    const fips = lastSelectedFipsRef.current;
    setSelectedFips(null);
    // Defer the focus restore so React unmounts the dialog first.
    if (fips) {
      requestAnimationFrame(() => {
        const path = document.querySelector<SVGPathElement>(`svg path[data-fips="${fips}"]`);
        // The panel may have been opened from the dot map or a link, far from
        // the main map; don't scroll the reader there.
        path?.focus({ preventScroll: true });
      });
    }
  }, []);

  useEffect(() => {
    let alive = true;
    // Essential: the page can't render without these two.
    Promise.all([
      fetchJson<ProjectionPayload>('/data/projection.json'),
      fetchJson<Topology>('/data/states-10m.json'),
    ])
      .then(([proj, topo]) => {
        if (!alive) return;
        setPayload(proj);
        setTopology(topo);
        // Resolve any ?state=XX URL param to its FIPS now that the payload
        // is loaded. Invalid codes are silently ignored.
        const pending = pendingStateCodeRef.current;
        if (pending) {
          pendingStateCodeRef.current = null;
          const match = proj.states.find((s) => s.code === pending.toUpperCase());
          if (match) {
            lastSelectedFipsRef.current = match.fips;
            setSelectedFips(match.fips);
          }
        }
        onMetaChange?.(proj);
      })
      .catch((e) => {
        if (!alive) return;
        console.error(e);
        setError(true);
      });

    // Optional: each fills in when it arrives, so one stalled file can't hold
    // the whole page on the skeleton.
    //
    // Multi-cycle retrospectives. Only the Retrospective view waits for this
    // (see `retrosSettled`); if it fails, that view offers 2024 alone.
    fetchJson<RetrospectivesPayload>('/data/retrospectives.json')
      .then((retro) => {
        if (!alive) return;
        setRetros(retro);
        // Snap a ?year= deep link to a cycle the data actually carries —
        // e.g. a stale link to a cycle that rolled out of the window, or a
        // typo year that parsed as plausible.
        setRetroYear((cur) =>
          retro.meta.cycles.includes(cur)
            ? cur
            : retro.meta.cycles[retro.meta.cycles.length - 1] ?? RETRO_DEFAULT_YEAR,
        );
      })
      .catch(() => {
        // The fallback computation is 2024's, so never label it another year.
        if (alive) setRetroYear(RETRO_DEFAULT_YEAR);
      })
      .finally(() => {
        if (alive) setRetrosSettled(true);
      });
    return () => {
      alive = false;
    };
  }, [onMetaChange]);

  // Two files only the Current view shows.
  const isCurrentView = viewMode === 'current';
  useEffect(() => {
    if (!isCurrentView) return;
    let alive = true;
    // Projection-over-time series. Non-fatal if it 404s (pre-launch / older deploy).
    fetchJson<HistoryPayload>('/data/history.json')
      .then((hist) => {
        if (alive) setHistory(hist);
      })
      .catch(() => {});
    // Today's chamber incl. vacancies. Non-fatal if it 404s (older deploy) or
    // if the Clerk feed was down — the UI just omits the live figure and
    // shows only the 2024 election result.
    fetchJson<HouseCompositionPayload>('/data/house_composition.json')
      .then((comp) => {
        if (alive) setComposition(comp);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isCurrentView]);

  // URL ↔ app state. The state drives the URL (next effect) except when
  // something else changes the address, and then the page reads it (this one).
  //
  // Past bugs this has to keep fixed:
  // - The writer knows which addresses it wrote itself. Reading one of those
  //   back would undo a control the user has changed since, or, right after a
  //   panel closes, reopen it from a stale ?state=.
  // - `navigate` is reached through a ref, never listed as a dep: React Router
  //   hands out a new one whenever the pathname changes, so as a dep it re-ran
  //   the state → URL effect on every path change, with state that hadn't caught
  //   up yet, and the two effects flipped the path back and forth forever.
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const [urlWriter] = useState(
    () =>
      new UrlWriter(location.pathname + location.search, (url, opts) =>
        navigateRef.current(url, opts),
      ),
  );
  // The view and open panel the current history entry stands for.
  const lastNavKeyRef = useRef<string | null>(null);
  const seenLocationRef = useRef(location);

  useEffect(() => {
    if (location === seenLocationRef.current) return;
    const prev = seenLocationRef.current;
    seenLocationRef.current = location;
    const url = location.pathname + location.search;
    const isHistoryMove = navigationType === 'POP';
    if (urlWriter.observe(url, isHistoryMove)) return;

    const params = new URLSearchParams(location.search);
    const view = pathToView(location.pathname) ?? viewMode;
    setViewMode(view);

    if (isHistoryMove) {
      // Back/Forward: take on everything this address says. Only the settings
      // this view writes to its address, though: the Sandbox scenario kept in
      // memory must survive closing a panel on the home page.
      setColorMode(parseColorMode(params.get('color')));
      setVariantId(parseVariantId(params.get('avg')));
      if (view === 'retrospective') {
        const year = parseRetroYear(params.get('year'));
        setRetroYear(!retros || retros.meta.cycles.includes(year) ? year : RETRO_DEFAULT_YEAR);
      }
      if (view === 'sandbox') {
        const next = parseMinors(params);
        // Same parties: keep the array, whose ids are the controls' React keys.
        setMinors((cur) =>
          cur.map(serializeMinor).join() === next.map(serializeMinor).join() ? cur : next,
        );
        setSandboxBallot(parseBallot(params.get('ballot')));
        setThreshold(parseThreshold(params.get('threshold')) ?? DEFAULT_THRESHOLD);
        const m = parseMethod(params.get('method'));
        setMethod(m?.method ?? 'PR');
        setMmdMagnitude(m?.mmdMagnitude ?? null);
        setMmpSmdShare(m?.mmpSmdShare ?? null);
        setHouseSize(parseHouseSize(params.get('house')) ?? DEFAULT_HOUSE_SIZE);
      }
    } else if (url === '/' && prev.pathname + prev.search !== '/') {
      // The masthead's logo or "Map" link: start over. The link clears the
      // address but not the state, which would leave the reader in the Sandbox.
      setColorMode('balance');
      setVariantId(DEFAULT_VARIANT_ID);
      setMinors([]);
      setSandboxBallot(null);
      setThreshold(DEFAULT_THRESHOLD);
      setMethod('PR');
      setMmdMagnitude(null);
      setMmpSmdShare(null);
      setHouseSize(DEFAULT_HOUSE_SIZE);
      setRetroYear(RETRO_DEFAULT_YEAR);
    }

    // The open panel follows the address whoever changed it: a link, the search
    // box, Back.
    const code = params.get('state');
    if (!payload) pendingStateCodeRef.current = code;
    const fips = payload?.states.find((s) => s.code === code?.toUpperCase())?.fips ?? null;
    if (fips) handleSelect(fips);
    else if (selectedFips) handleDeselect();

    // This entry already exists: whatever the state → URL effect tidies up in
    // its address must not add another.
    lastNavKeyRef.current = `${view}|${fips ?? ''}`;
  }, [location, navigationType]); // eslint-disable-line react-hooks/exhaustive-deps

  // Write a waiting address before any click is handled (Copy link and Embed read
  // it; a link would leave it behind), and drop it once Back/Forward has moved on.
  useEffect(() => {
    const flush = () => urlWriter.flush();
    const cancel = () => urlWriter.cancel();
    document.addEventListener('click', flush, true);
    window.addEventListener('popstate', cancel);
    return () => {
      document.removeEventListener('click', flush, true);
      window.removeEventListener('popstate', cancel);
      urlWriter.cancel();
    };
  }, [urlWriter]);

  // App state → URL: keep the URL in sync with the current view so links are
  // shareable.
  //
  // Push vs replace matters for the Back button. Control churn (dragging the
  // ballot slider, nudging a threshold) uses `replace` so one drag doesn't
  // stack dozens of history entries. But switching view or opening a state
  // panel is a real navigation and gets pushed: previously *everything* was
  // replaced, so landing on / and clicking "Sandbox" overwrote the entry and
  // Back left the site entirely — and on mobile the Back gesture, the natural
  // way to dismiss the state sheet, exited instead of closing it.
  useEffect(() => {
    if (!payload) return;
    const next = new URLSearchParams();
    // The view is carried by the path (VIEW_PATH), not a query param.
    if (colorMode !== 'balance') next.set('color', colorMode);
    // Emit ?avg= for any non-default polling average, so a link carries which
    // one the reader was looking at. Emitted in every view: the Sandbox and
    // Retrospective don't render the toggle, but the choice must survive a
    // round trip through them back to Current.
    if (activeVariant && activeVariant.id !== DEFAULT_VARIANT_ID) {
      next.set('avg', activeVariant.id);
    }
    // Emit ?year= in retrospective mode for any non-default cycle so a specific
    // retrospective is shareable (the latest cycle stays a clean URL).
    if (viewMode === 'retrospective' && retroYear !== RETRO_DEFAULT_YEAR) {
      next.set('year', String(retroYear));
    }
    if (viewMode === 'sandbox' && ballot !== liveBallot) {
      next.set('ballot', ballot.toFixed(1));
    }
    // Sandbox extended params — only emit them in sandbox mode so they
    // don't clutter URLs for users on Current / Retrospective.
    if (viewMode === 'sandbox') {
      if (minors[0]) next.set('minor1', serializeMinor(minors[0]));
      if (minors[1]) next.set('minor2', serializeMinor(minors[1]));
      if (minors[2]) next.set('minor3', serializeMinor(minors[2]));
      if (minors.length > 0 && Math.abs(threshold - DEFAULT_THRESHOLD) > 0.0005) {
        next.set('threshold', (threshold * 100).toFixed(1));
      }
      // Emit ?method= as the *effective* method (including any slider
      // override, e.g. "mmd-4" / "mmp-30") so dialed scenarios are
      // shareable. Omitted for the default (Pure PR) to keep URLs short.
      const eff = resolveEffectiveMethod(method, mmdMagnitude, mmpSmdShare);
      const methodParam =
        eff.family === 'MMD'
          ? `mmd-${eff.size}`
          : eff.family === 'MMP'
            ? `mmp-${Math.round((eff.smdShare ?? 0.5) * 100)}`
            : method !== 'PR'
              ? method.toLowerCase()
              : null;
      if (methodParam) next.set('method', methodParam);
      // Emit ?house= when expanded. Use semantic shortcuts when the
      // size matches a recognized preset, otherwise the numeric value.
      if (houseSize !== DEFAULT_HOUSE_SIZE) {
        if (houseSize === WYOMING_RULE_HOUSE_SIZE) next.set('house', 'wyoming');
        else if (houseSize === CUBE_ROOT_HOUSE_SIZE) next.set('house', 'cube');
        else next.set('house', String(houseSize));
      }
    }
    if (selectedFips) {
      const state = payload.states.find((s) => s.fips === selectedFips);
      if (state) next.set('state', state.code);
    }
    const search = next.toString();
    // Only the view and the open state panel are "navigation-worthy"; every
    // other control is churn.
    const navKey = `${viewMode}|${selectedFips ?? ''}`;
    const push = lastNavKeyRef.current !== null && navKey !== lastNavKeyRef.current;
    lastNavKeyRef.current = navKey;
    urlWriter.write(VIEW_PATH[viewMode] + (search ? `?${search}` : ''), push);
  }, [urlWriter, payload, viewMode, colorMode, retroYear, ballot, minors, threshold, method, mmdMagnitude, mmpSmdShare, houseSize, selectedFips, activeVariant, liveBallot]);

  // Election results. Requested alongside the projection, not after it: once the
  // projection is frozen the home page is about the results, and it stays on the
  // skeleton until they arrive so the old projection is never shown as if it
  // were current. If they fail, or take longer than RESULTS_WAIT_MS, the page
  // shows the final projection under a notice that says so.
  const resultsCycle = payload?.meta.election?.cycle ?? ELECTION_CYCLE;
  useEffect(() => {
    let alive = true;
    // A retry keeps the page up; only the first request may hold the skeleton.
    setResultsLoad(resultsAttempt === 0 ? 'loading' : 'slow');
    const timer = setTimeout(
      () => setResultsLoad((cur) => (cur === 'loading' ? 'slow' : cur)),
      RESULTS_WAIT_MS,
    );
    fetchJson<ResultsPayload>(`/data/results_${resultsCycle}.json`)
      .then((r) => {
        if (!r?.meta || !r.national || !Array.isArray(r.states)) throw new Error('Not a results file');
        if (!alive) return;
        setResultsFile(r);
        setResultsLoad('done');
      })
      .catch(() => {
        if (alive) setResultsLoad('failed');
      });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [resultsCycle, resultsAttempt]);
  // Until the projection is frozen the file is all-pending, or a rehearsal.
  const frozen = payload ? isFrozen(payload.meta) : false;
  const results = frozen && resultsFile?.meta.cycle === resultsCycle ? resultsFile : null;
  // The Current view becomes the results view once any votes are counted.
  const resultsMode = viewMode === 'current' && hasResults(results);
  const resultsMissing = frozen && (resultsLoad === 'slow' || resultsLoad === 'failed');
  const allCertified = results?.meta.all_certified ?? false;
  // The vote the results view allocates, named for how final it is.
  const resultsVote = allCertified
    ? 'certified two-party vote'
    : results?.meta.all_called
      ? 'two-party vote (provisional until certified)'
      : 'two-party vote counted so far';
  // Any state still without votes — only then does the map need a "gray" note.
  const statesPending = (results?.meta.status_counts.pending ?? 0) > 0;

  // Derive what the user actually sees based on the active view mode.
  // - current: election results once votes are counted; before that the
  //   pipeline-computed projection at the selected ballot average
  //   (the default variant returns the shipped payload untouched).
  // - retrospective: 2024 PR under swing=0.
  // - sandbox: PR under user-controlled hypothetical generic-ballot.
  const effectivePayload = useMemo<ProjectionPayload | null>(() => {
    if (!payload) return null;
    if (viewMode === 'current') {
      if (hasResults(results)) return resultsToProjectionPayload(results, payload);
      return activeVariant ? applyVariant(payload, activeVariant) : payload;
    }
    if (viewMode === 'retrospective') {
      // Adapt the selected cycle from retrospectives.json. Falls back to the
      // 2024-from-projection computation if the data hasn't loaded (or 404s on
      // an older deploy) — that path equals retrospectives.json's 2024 cycle.
      const cycle = retros?.cycles[String(retroYear)];
      if (!cycle) return recomputeWithSwing(payload, 0);
      const past = cycleToProjectionPayload(cycle, retroYear);
      if (retroYear !== 2024) return past;
      // The 2024 shares are the projection's baseline, so they carry its adjusted
      // districts too: pass the marker along and the state panel says so.
      const base = new Map(payload.states.map((s) => [s.code, s]));
      return {
        ...past,
        states: past.states.map((s) => ({
          ...s,
          imputed_district_count: base.get(s.code)?.imputed_district_count,
          imputed_district_ids: base.get(s.code)?.imputed_district_ids,
        })),
      };
    }
    // sandbox
    const swing = ballot - payload.meta.baseline_2024_margin;
    return recomputeWithSwing(payload, swing);
  }, [payload, viewMode, ballot, retros, retroYear, activeVariant, results]);

  // Structural-distortion baseline for the Current-view headline decomposition.
  // PR of the *actual 2024* vote (swing = 0) minus today's 2024-elected House —
  // i.e. the pure SMD-vs-PR distortion. The Current gap then decomposes exactly
  // as structural + swing-since-2024, so the headline can attribute each
  // honestly.
  //
  // This is recomputed here from projection.json's published shares rather than
  // read from retrospectives.json, which the pipeline builds at full precision.
  // The two agree because projection.json publishes 6-decimal shares (see
  // SHARE_PRECISION in data-pipeline/update.py) — enough that re-allocating
  // from the rounded value reproduces the pipeline's seat counts exactly. At
  // the previous 4 decimals they could differ by a seat.
  const structuralDGain = useMemo<number | null>(() => {
    if (!payload) return null;
    const retro = recomputeWithSwing(payload, 0).national;
    return retro.projected.d_seats - payload.national.actual.d_seats;
  }, [payload]);

  // Sandbox payload: built whenever the user is in Sandbox view, so that
  // method + house-size + minors + threshold + ballot ALL drive the map,
  // tooltip, national totals, and state detail. When minors.length === 0
  // and method === 'PR' and houseSize === 435 the seat counts here equal
  // the two-party `effectivePayload` counts (the no-regression case).
  //
  // The threshold filter inside sandboxSwing zeroes any party below the
  // cutoff. The threshold slider UI is hidden when no minors are active,
  // so a stale 5% default could otherwise silently bite a major in an
  // extreme state — pass threshold=0 when no minors are active to avoid.
  // The active allocation, resolving the picked preset + any slider override
  // into a single descriptor (family, magnitude/share, label, canonical key).
  const effective = resolveEffectiveMethod(method, mmdMagnitude, mmpSmdShare);

  const sandboxPayload = useMemo<SandboxPayload | null>(() => {
    if (!effectivePayload || viewMode !== 'sandbox') return null;
    const specs = minors.map((m, i) => buildSpec(m, (i + 1) as MinorSlot));
    const effectiveThreshold = minors.length > 0 ? threshold : 0;
    return buildSandboxPayload(effectivePayload, specs, effectiveThreshold, method, houseSize, {
      mmdMagnitude: effective.size,
      mmpSmdShare: effective.smdShare,
    });
  }, [effectivePayload, viewMode, minors, threshold, method, mmdMagnitude, mmpSmdShare, houseSize]);

  // Per-cycle PR-vs-actual history for the selected state, from the loaded
  // retrospectives — shown in the state panel (Current/Retrospective views),
  // omitted in Sandbox. Declared here (before the loading early-return) so the
  // hook order stays stable; derives the state code from selectedFips.
  const selectedRetroHistory = useMemo<StateRetroPoint[] | undefined>(() => {
    if (!retros || !selectedFips || viewMode === 'sandbox') return undefined;
    const code = payload?.states.find((s) => s.fips === selectedFips)?.code;
    if (!code) return undefined;
    const out: StateRetroPoint[] = [];
    for (const year of retros.meta.cycles) {
      const st = retros.cycles[String(year)]?.states.find((s) => s.code === code);
      if (!st) continue;
      out.push({
        year,
        actual_d: st.actual.d_seats,
        actual_r: st.actual.r_seats,
        pr_d: st.projected_pr.d_seats,
        pr_r: st.projected_pr.r_seats,
        d_gain: st.projected_pr.d_seats - st.actual.d_seats,
      });
    }
    return out.length ? out : undefined;
  }, [retros, selectedFips, viewMode, payload]);

  // When the live setting is dialed off a canonical preset (e.g. MMD-4),
  // the comparison table gets one extra highlighted "current" row. Its
  // payload is exactly the live sandboxPayload (already built with the
  // override), so we reuse it rather than recompute.
  const currentComparisonRow =
    effective.canonicalKey === null && sandboxPayload
      ? { label: effective.label, payload: sandboxPayload }
      : null;

  // Precompute every method's national totals for the comparison table.
  // Only built in sandbox view. Same threshold-safety guard as above.
  const methodComparison = useMemo(() => {
    if (!effectivePayload || viewMode !== 'sandbox') return null;
    const specs = minors.map((m, i) => buildSpec(m, (i + 1) as MinorSlot));
    const effectiveThreshold = minors.length > 0 ? threshold : 0;
    return ALL_METHODS.map((m) => ({
      method: m,
      payload: buildSandboxPayload(effectivePayload, specs, effectiveThreshold, m, houseSize),
    }));
  }, [effectivePayload, viewMode, minors, threshold, houseSize]);

  // Current-view method comparison: canonical inputs (no minors, threshold 0,
  // 435 seats, no param overrides). The 'PR' row must equal
  // payload.national.projected — both are Sainte-Laguë over the same shares.
  const currentMethodComparison = useMemo(() => {
    if (!effectivePayload || viewMode !== 'current') return null;
    return ALL_METHODS.map((m) => ({
      method: m,
      payload: buildSandboxPayload(effectivePayload, [], 0, m, DEFAULT_HOUSE_SIZE),
    }));
  }, [effectivePayload, viewMode]);

  // "Since last week" movement for the hero chip. Pure function of the
  // history series; null when no honest week-ago forward baseline exists.
  //
  // history.json only ever recorded the standard average, so on any other
  // ballot variant there is no week-ago figure to compare against — the chip
  // is suppressed rather than shown quoting margins the headline contradicts.
  // The Sandbox's settings stay in memory when the reader changes view, but the
  // other views always show plain PR of a 435-seat House.
  const inSandbox = viewMode === 'sandbox';
  const shownMethod = inSandbox ? method : 'PR';
  const shownMethodLabel = inSandbox && effective.canonicalKey === null ? effective.label : undefined;
  const shownHouseSize = inSandbox ? houseSize : DEFAULT_HOUSE_SIZE;

  const weeklyDelta = useMemo(
    () =>
      history && (!activeVariant || activeVariant.id === DEFAULT_VARIANT_ID)
        ? computeWeeklyDelta(history.points)
        : null,
    [history, activeVariant],
  );

  // The dot map under the main map: every seat, state by state. Its default
  // side is the same PR allocation the main map shows; the toggle flips to who
  // actually holds the seats. Current: the live Clerk chamber (vacancies
  // included), falling back to the November 2024 result if that feed is
  // missing. Retrospective: the selected cycle, under PR vs. as elected. Not
  // shown in the hypothetical Sandbox.
  const dotMapView = useMemo<{
    title: string;
    proportional: DelegationSet;
    actual: DelegationSet;
  } | null>(() => {
    if (!effectivePayload || viewMode === 'sandbox') return null;
    const underPr: StateDelegation[] = effectivePayload.states.map((s) => ({
      fips: s.fips,
      code: s.code,
      name: s.name,
      d: s.projected.d_seats,
      r: s.projected.r_seats,
      other: 0,
      vacant: 0,
    }));
    const asElected: StateDelegation[] = effectivePayload.states.map((s) => ({
      fips: s.fips,
      code: s.code,
      name: s.name,
      d: s.actual.d_seats,
      r: s.actual.r_seats,
      other: 0,
      vacant: 0,
    }));

    if (viewMode === 'current' && hasResults(results)) {
      // Every state, including those with nothing counted yet: their seats
      // (and uncalled races) are white dots, never folded into a party.
      const cycle = results.meta.cycle;
      return {
        title: `Every ${cycle} seat, state by state`,
        proportional: {
          delegations: results.states.map(prDelegation),
          toggleLabel: 'Under PR',
          rowLabel: 'Under PR',
          subtitle: `One dot per seat, allocated by each state’s ${cycle} vote${
            results.meta.all_certified ? '' : results.meta.all_called ? ' (provisional)' : ' counted so far'
          }`,
          vacantLabel: 'not yet reporting',
        },
        actual: {
          delegations: results.states.map(calledDelegation),
          toggleLabel: 'As elected',
          rowLabel: 'As elected',
          subtitle: `One dot per seat, by the party that won it in ${cycle}`,
          vacantLabel: 'not yet called',
        },
      };
    }

    if (viewMode === 'retrospective') {
      // effectivePayload falls back to the 2024 result when retrospectives.json
      // is missing, so only name the selected cycle when its data is really here.
      const year = retros?.cycles[String(retroYear)] ? retroYear : 2024;
      return {
        title: `Every ${year} seat, state by state`,
        proportional: {
          delegations: underPr,
          toggleLabel: 'Under PR',
          rowLabel: 'Under PR',
          subtitle: `One dot per seat, allocated by each state’s ${year} House vote`,
        },
        actual: {
          delegations: asElected,
          toggleLabel: 'As elected',
          rowLabel: 'As elected',
          subtitle: `One dot per seat, by the party that won it in November ${year}`,
        },
      };
    }

    return {
      title: 'Every seat, state by state',
      proportional: {
        delegations: underPr,
        toggleLabel: 'Under PR',
        rowLabel: 'Under PR',
        subtitle: 'One dot per seat, allocated by each state’s projected vote share',
      },
      actual: composition
        ? {
            delegations: composition.states.map((s) => ({
              fips: s.fips,
              code: s.code,
              name: s.name,
              d: s.d_seats,
              r: s.r_seats,
              other: s.other_seats,
              vacant: s.vacant,
            })),
            toggleLabel: 'Today’s House',
            rowLabel: 'Today',
            subtitle: `One dot per seat, by who holds it today${
              composition.meta.congress ? ` (${ordinal(composition.meta.congress)} Congress)` : ''
            } · Clerk of the House, as of ${composition.meta.publish_date}`,
          }
        : {
            delegations: asElected,
            toggleLabel: 'As elected',
            rowLabel: 'As elected',
            subtitle: 'One dot per seat, by the party that won it in November 2024',
          },
    };
  }, [effectivePayload, viewMode, composition, retros, retroYear, results]);

  if (error) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-12">
        <div className="bg-white border border-red-200 rounded-lg shadow-sm p-5">
          <h2 className="font-serif text-lg text-red-800">Couldn’t load this page’s data</h2>
          <p className="text-sm text-stone-600 mt-1">
            Try refreshing. If this keeps happening, your network may be blocking or slowing this
            site, or an update may be in progress.
          </p>
        </div>
      </div>
    );
  }

  if (
    !payload ||
    !topology ||
    !effectivePayload ||
    (viewMode === 'retrospective' && !retrosSettled) ||
    (viewMode === 'current' && frozen && resultsLoad === 'loading')
  ) {
    return <HomeSkeleton />;
  }

  const selectedState = selectedFips
    ? effectivePayload.states.find((s) => s.fips === selectedFips) ?? null
    : null;

  const sandboxSwing = ballot - payload.meta.baseline_2024_margin;

  // Every string on this page whose meaning changes at the election freeze.
  const copy = projectionCopy(payload.meta);

  // The average on the polling card. Beside the results it is always the final
  // projection's own: an old ?avg= link would otherwise show another average
  // there with nothing to say which.
  const pollMargin = resultsMode ? payload.meta.generic_ballot_margin : liveBallot;
  const pollLabel = fmtMargin(pollMargin);

  // First day the projection was made live; everything before it is reconstructed.
  const firstLiveDate = history?.points.find((p) => !p.reconstructed)?.date;
  const firstLive = firstLiveDate && fmtUtcDate(firstLiveDate, 'long');

  // The 2026 sentence in the 2016 explainer: only once the comparison is whole.
  const gap2026 =
    results && hasResults(results) && results.meta.all_called && !results.national.under_pr.pending_seats
      ? results.national.under_pr.d_seats - results.national.as_elected.d_seats
      : null;

  // Dataset JSON-LD, so Google Dataset Search and other crawlers can index the
  // public files behind this view. The Sandbox is hypothetical and has none.
  const datasets =
    viewMode === 'sandbox'
      ? []
      : viewMode === 'retrospective'
        ? [
            datasetSchema({
              name: 'Past U.S. House elections under proportional representation',
              description:
                'State-by-state seats in past U.S. House elections: as elected, and as Sainte-Laguë allocation of the actual votes would have assigned them.',
              canonicalPath: '/retrospective',
              dataPath: '/data/retrospectives.json',
            }),
          ]
        : [
            datasetSchema({
              name: 'U.S. House proportional representation projection',
              description:
                'State-by-state projection of the U.S. House of Representatives under proportional representation, based on 2024 House election results, generic-ballot polling, and Sainte-Laguë seat allocation.',
              canonicalPath: '/',
              dataPath: '/data/projection.json',
            }),
            ...(resultsMode && results
              ? [
                  datasetSchema({
                    name: `${results.meta.cycle} U.S. House results under proportional representation`,
                    description: `State-by-state ${results.meta.cycle} U.S. House results: votes, seats as elected, and seats under Sainte-Laguë allocation of the same votes.`,
                    canonicalPath: '/',
                    dataPath: `/data/results_${results.meta.cycle}.json`,
                  }),
                ]
              : []),
          ];

  // With extra parties the map colors each state by its leading party, so the
  // balance/distortion choice doesn't apply.
  const colorsByParty = viewMode === 'sandbox' && minors.length > 0;
  const mapColorMode = colorsByParty ? 'balance' : colorMode;

  return (
    <>
      {resultsMode && results ? (
        <>
          <ResultsHero results={results} />
          <ResultsSummary results={results} composition={composition} />
        </>
      ) : (
      <>
      {viewMode === 'current' && resultsMissing && (
        <div className="max-w-6xl mx-auto w-full px-6 pt-4">
          <div
            role="status"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-stone-800"
          >
            <p>
              {resultsLoad === 'failed'
                ? `The ${resultsCycle} results didn’t load.`
                : `The ${resultsCycle} results are still loading.`}{' '}
              The numbers below are the final projection’s
              {copy.frozenOnLong && `, published ${copy.frozenOnLong}`}, not the results.
            </p>
            {resultsLoad === 'failed' && (
              <button
                type="button"
                onClick={() => setResultsAttempt((n) => n + 1)}
                className="rounded-full bg-brand-navy px-3 py-1 font-medium text-white hover:bg-brand-navy-mid transition-colors"
              >
                Try again
              </button>
            )}
          </div>
        </div>
      )}
      <HomeHero
        payload={effectivePayload}
        viewMode={viewMode}
        structuralDGain={structuralDGain ?? undefined}
        onSelectView={setViewMode}
        sandboxPayload={sandboxPayload}
        retroYear={retroYear}
        weeklyDelta={weeklyDelta}
        ballotVariants={variants}
        activeVariantId={activeVariant?.id}
        onVariantChange={setVariantId}
      />
      <NationalSummary
        payload={effectivePayload}
        viewMode={viewMode}
        sandboxPayload={sandboxPayload}
        method={shownMethod}
        methodLabel={shownMethodLabel}
        houseSize={shownHouseSize}
        structuralDGain={structuralDGain ?? undefined}
        retroYear={retroYear}
        composition={composition}
      />
      </>
      )}

      <section className="max-w-6xl mx-auto w-full px-6 py-3">
        <ModeToggle
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          colorMode={colorMode}
          onColorModeChange={setColorMode}
          hideColorBy={colorsByParty}
          currentTab={
            // Keyed on the results themselves, not the active view: the tab must
            // keep its name while Retrospective or Sandbox is open.
            hasResults(results) && results
              ? {
                  label: `${results.meta.cycle} Results`,
                  desc: resultsStatusLabel(results),
                  title: `${results.meta.cycle} election results: the House voters elected, compared with a proportional allocation of their votes.`,
                }
              : copy.frozen
              ? {
                  label: copy.viewLabel,
                  desc: copy.viewDesc,
                  title: `The final projection${copy.frozenOn ? `, published ${copy.frozenOn}` : ''}: a proportional allocation of each state’s projected vote.`,
                }
              : undefined
          }
        />

        {viewMode === 'current' && (
          <FeaturedScenarios
            onApply={handleApplyScenario}
            onOpenSandbox={() => setViewMode('sandbox')}
          />
        )}

        {viewMode === 'current' && !resultsMode && currentMethodComparison && (
          <details className="mt-4 text-sm text-stone-700 bg-stone-50 border border-stone-200 rounded-lg p-4">
            <summary className="cursor-pointer font-medium text-brand-navy rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">
              How would other allocation methods change this projection?
            </summary>
            <MethodComparisonTable
              basePayload={effectivePayload}
              comparison={currentMethodComparison}
              activeKey="PR"
              currentRow={null}
              markerLabel="← shown above"
              subtitle="National seat totals under each allocation method, applied to the projected statewide vote shares."
            />
          </details>
        )}

        {viewMode === 'sandbox' && (
          <div className="mt-5">
            <Sandbox
              genericBallot={ballot}
              swing={sandboxSwing}
              baseline2024={payload.meta.baseline_2024_margin}
              liveBallot={liveBallot}
              onChange={setSandboxBallot}
              minors={minors}
              threshold={threshold}
              onMinorsChange={setMinors}
              onThresholdChange={setThreshold}
              onMethodChange={handleMethodChange}
              effective={effective}
              onMmdMagnitudeChange={setMmdMagnitude}
              onMmpSmdShareChange={setMmpSmdShare}
              houseSize={houseSize}
              wyomingRuleHouseSize={WYOMING_RULE_HOUSE_SIZE}
              cubeRootHouseSize={CUBE_ROOT_HOUSE_SIZE}
              onHouseSizeChange={setHouseSize}
            />
            {methodComparison && (
              <MethodComparisonTable
                basePayload={effectivePayload}
                comparison={methodComparison}
                activeKey={effective.canonicalKey}
                currentRow={currentComparisonRow}
              />
            )}
          </div>
        )}

        {viewMode === 'retrospective' && (
          <div className="mt-5 space-y-4">
            <SegmentedControl
              label="Election"
              value={String(retroYear)}
              options={(retros?.meta.cycles ?? [RETRO_DEFAULT_YEAR]).map((y) => ({
                value: String(y),
                label: String(y),
              }))}
              onChange={(v) => setRetroYear(Number(v))}
            />
            {!retros && (
              <p
                role="status"
                className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-stone-800"
              >
                Only {RETRO_DEFAULT_YEAR} is shown, because the other elections didn’t load. Try refreshing.
              </p>
            )}
            {retros && (
              <RetrospectiveTrend
                series={retros.series}
                selectedYear={retroYear}
                onSelect={setRetroYear}
              />
            )}
            {retros?.meta.cycles.includes(2016) && (
              <details className="text-sm text-stone-700 bg-stone-50 border border-stone-200 rounded-lg p-4">
                <summary className="cursor-pointer font-medium text-brand-navy">
                  Why is 2016 such an outlier?
                </summary>
                <div className="mt-2 space-y-2 text-stone-600 leading-relaxed">
                  <p>
                    In 2016 Democrats won about 49% of the two-party House vote but 45% of the seats:
                    194 of 435. Under proportional representation they would have won 214. The largest
                    shifts toward Democrats were three seats each in North Carolina, Ohio, Pennsylvania
                    and Texas. Other states moved the other way, led by California with five seats
                    toward Republicans.
                  </p>
                  <p>
                    District lines are only part of the explanation. Democratic voters are concentrated
                    in cities, so the party wins some districts by very large margins. Some races also
                    had only one major party on the ballot. Pennsylvania’s map was struck down and
                    redrawn before the 2018 election. From 2018 to 2024, shifts toward each party in
                    different states nearly canceled out, and the proportional result was within two
                    seats of the actual one each time.
                    {gap2026 !== null && (
                      <>
                        {' '}In {resultsCycle}{' '}
                        {gap2026 === 0
                          ? 'the two matched'
                          : `the gap was ${seatCount(Math.abs(gap2026))} toward ${gap2026 > 0 ? 'Democrats' : 'Republicans'}`}
                        {allCertified ? '' : ' (provisional)'}.
                      </>
                    )}
                  </p>
                </div>
              </details>
            )}
            <div className="text-sm text-stone-700 bg-stone-50 border border-stone-200 rounded-lg p-4">
              <strong>{retroYear} Retrospective.</strong>{' '}
              What if the {retroYear} House votes had been turned into seats by proportional
              representation? This uses votes, not polls.{' '}
              {retroYear === 2024 ? (
                <>
                  Vote totals come from the U.S. House Clerk, except in{' '}
                  <Link to="/methodology#limitations" className="underline underline-offset-2 hover:text-brand-navy">
                    four districts
                  </Link>{' '}
                  where the 2024 presidential vote stands in for the House vote.
                </>
              ) : (
                'Vote totals come from the MIT Election Data and Science Lab.'
              )}{' '}
              <a href="/retrospectives" className="underline underline-offset-2 hover:text-brand-navy">
                Read the written summary, 2016–2024&nbsp;→
              </a>
            </div>
          </div>
        )}

        <div className="print:break-inside-avoid mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4">
          {/* Read-first: a one-line how-to and the color key, placed above the
           * map so newcomers know what they're looking at before they look. */}
          <div className="mb-3 space-y-2">
            <p data-interactive-hint="" className="text-xs text-stone-500">
              <span className="hidden sm:inline">Hover over a state for its numbers, or click it for full detail.</span>
              <span className="sm:hidden">Tap a state for its numbers and full detail.</span>
            </p>
            {resultsMode && results && colorMode === 'distortion' && (
              // The map compares PR with the House voters elected, so say what
              // that House is.
              <div className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-[11px] uppercase tracking-wider text-stone-500 font-medium">
                    {results.meta.all_called ? 'As elected' : 'As elected so far'} ({results.meta.cycle})
                  </span>
                  <span className="text-base font-semibold">
                    <CalledCount seats={results.national.as_elected} />
                  </span>
                </div>
                <SeatBar
                  className="h-1.5 mt-1.5"
                  parties={[
                    { id: 'D', color: PARTY_D.color, seats: results.national.as_elected.d_seats, label: 'D' },
                    { id: 'O', color: '#78716c', seats: results.national.as_elected.other_seats, label: 'Other' },
                    { id: 'uncalled', color: PENDING_COLOR, seats: results.national.as_elected.uncalled_seats, label: 'Not yet called' },
                    { id: 'R', color: PARTY_R.color, seats: results.national.as_elected.r_seats, label: 'R' },
                  ]}
                />
              </div>
            )}
            <MapLegend
              mode={mapColorMode}
              sandboxPayload={sandboxPayload}
              caption={
                resultsMode && colorMode === 'balance'
                  ? `Each state’s color shows which party holds more of its seats under PR, using the ${resultsVote}.`
                  : undefined
              }
              resultsNote={
                resultsMode
                  ? colorMode === 'distortion'
                    ? (statesPending ? 'Light gray: no votes counted yet. ' : '') +
                      (results?.meta.all_called ? '' : 'Gray: races still uncalled.')
                    : statesPending
                      ? 'Gray: no votes counted yet.'
                      : undefined
                  : undefined
              }
            />
          </div>
          <USMap
            topology={topology}
            states={effectivePayload.states}
            colorMode={mapColorMode}
            selectedFips={selectedFips}
            onSelect={handleSelect}
            sandboxPayload={sandboxPayload}
            retroYear={viewMode === 'retrospective' ? retroYear : undefined}
            smallStateButtons
          />
          {/* Screen-reader-only tabular fallback for the map. */}
          <MapDataTable
            states={effectivePayload.states}
            colorMode={mapColorMode}
            results={resultsMode ? results : null}
            sandboxPayload={sandboxPayload}
            retroYear={viewMode === 'retrospective' ? retroYear : undefined}
          />
          <p className="mt-3 text-xs text-stone-500">
            {resultsMode
              ? `Each state’s seats are allocated by its ${resultsVote}` +
                (colorMode !== 'distortion'
                  ? statesPending
                    ? '; states in gray have no votes reported yet.'
                    : '.'
                  : results?.meta.all_called
                    ? ' and compared with the delegation voters elected.'
                    : ' and compared with the races called there; a state stays gray until all its races are called.')
              : viewMode === 'retrospective'
                ? `Each state’s seats are allocated by its ${retroYear} House vote.`
                : sandboxPayload
                  ? `Each state’s seats come from its vote in your scenario, under ${sandboxPayload.method_label}.`
                  : 'Each state’s seats are allocated by its projected statewide vote.'}{' '}
            <Link to="/methodology" className="underline underline-offset-2 hover:text-brand-navy">
              How it’s calculated
            </Link>
            .
          </p>
        </div>

        {/* Every seat as a dot, PR by default with a toggle to the real House.
          * Current + Retrospective only. */}
        {dotMapView && (
          <Reveal>
            <DelegationDotMap
              topology={topology}
              title={dotMapView.title}
              proportional={dotMapView.proportional}
              actual={dotMapView.actual}
              onSelect={handleSelect}
            />
          </Reveal>
        )}

        {/* Closest seats to flip — sits under the map, above the polling input.
          * Pipeline analytics, read from `effectivePayload`: on Current (where
          * alone it renders) that's the selected ballot average's own flip
          * list, restored by applyVariant. Reading `payload` here would pin the
          * list to the standard average while the map showed another. */}
        {/* Hidden once frozen: the national margin no longer moves. */}
        {viewMode === 'current' && !copy.frozen && effectivePayload.meta.closest_flips?.length ? (
          <ClosestSeats
            flips={effectivePayload.meta.closest_flips}
            currentMargin={effectivePayload.meta.generic_ballot_margin}
            onSelectState={handleSelect}
          />
        ) : null}

        {resultsMode && results && <ProjectionScorecard results={results} />}

        {/* National generic-ballot polling trend. It's the input to the Current
         * projection, so it lives under the map in that view only — not in the
         * historical Retrospective or the hypothetical Sandbox. */}
        {viewMode === 'current' && (
          <Reveal>
          <div className="print:break-inside-avoid mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div>
                <h2 className="font-serif text-xl sm:text-2xl text-brand-navy">
                  National generic-ballot polling
                </h2>
                <p className="text-xs text-stone-500">
                  {copy.frozen
                    ? `180 days to the final projection${copy.frozenOn ? ` (${copy.frozenOn})` : ''}`
                    : 'Last 180 days'}
                </p>
              </div>
              <div className="sm:text-right">
                <div
                  className={`text-2xl font-semibold tabular-nums ${
                    pollMargin >= 0 ? 'text-dem' : 'text-rep'
                  }`}
                >
                  {pollLabel}
                </div>
                <div className="text-xs text-stone-500">
                  {copy.frozen ? 'Final weighted average' : '30-day weighted average'}
                </div>
              </div>
            </div>
            <div className="mt-4">
              <LoadWhenNear placeholder={<ChartSkeleton className="h-[300px]" />}>
                <ErrorBoundary fallback={CHART_FAILED}>
                  <Suspense fallback={<ChartSkeleton className="h-[300px]" />}>
                    <PollingTrendChart currentAverageMargin={pollMargin} height={300} frozen={copy.frozen} />
                  </Suspense>
                </ErrorBoundary>
              </LoadWhenNear>
            </div>
            <p className="mt-3 text-xs text-stone-500">
              <span data-interactive-hint="">
                Each dot is one poll; larger dots are larger samples. The line is the weighted average
                the projection {copy.frozen ? 'used' : 'uses'}: the last 30 days of polls, with recent
                polls counting more.{' '}
              </span>
              Source: Silver Bulletin’s public generic-ballot database.
            </p>
          </div>
          </Reveal>
        )}

        {/* How the projection has moved over time — the *output* over time, a
         * companion to the polling-trend (the *input*). Accumulates daily, so it
         * appears once there are at least two days of points. Current view only. */}
        {viewMode === 'current' && history && history.points.length >= 2 && (
          <Reveal>
          {/* All chart: the page without JavaScript leaves this card out. */}
          <div data-interactive-hint="" className="print:break-inside-avoid mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
            <div>
              <h2 className="font-serif text-xl sm:text-2xl text-brand-navy">
                {copy.frozen ? 'How the projection moved' : 'How the projection has moved'}
              </h2>
              <p className="text-xs text-stone-500">
                Projected Democratic seats, daily {copy.frozen ? 'from' : 'since'}{' '}
                {fmtUtcDate(history.points[0].date, 'short')}
                {copy.frozen && ` to the final projection${copy.frozenOn ? ` (${copy.frozenOn})` : ''}`}
              </p>
            </div>
            <div className="mt-4">
              <LoadWhenNear placeholder={<ChartSkeleton className="h-[260px]" />}>
                <ErrorBoundary fallback={CHART_FAILED}>
                  <Suspense fallback={<ChartSkeleton className="h-[260px]" />}>
                    <ProjectionHistoryChart points={history.points} height={260} publishedOn={copy.frozenOn} />
                  </Suspense>
                </ErrorBoundary>
              </LoadWhenNear>
            </div>
            <p className="mt-3 text-xs text-stone-500">
              The dashed line marks 218 seats, a House majority.{' '}
              {firstLive ? `Points before ${firstLive}` : 'Earlier points'} are <em>reconstructed</em>{' '}
              from Silver Bulletin’s generic-ballot poll archive.{' '}
              <span data-interactive-hint="">Hover over or tap any point for detail. </span>
              <Link className="underline hover:text-brand-navy" to="/methodology#reconstructed-history">
                How they were reconstructed
              </Link>
            </p>
          </div>
          </Reveal>
        )}

        {/* Low-key pointers to the companion experiment pages — at the very bottom
         * of every home view for the curious, not in the nav. */}
        <Reveal>
          <div className="mt-8 pt-6 border-t border-stone-200/70 text-center">
            <p className="text-sm text-stone-500 max-w-xl mx-auto">
              Also on this site: the presidency and the Senate.
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Link
                to="/electoral-college"
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-brand-navy hover:border-brand-navy hover:bg-stone-50 transition-colors"
              >
                The Proportional Electoral College
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                to="/senate"
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-brand-navy hover:border-brand-navy hover:bg-stone-50 transition-colors"
              >
                The Senate’s malapportionment
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </Reveal>
      </section>

      {selectedState && createPortal(
        // The shell components provide their own positioning, animation, and
        // (on mobile) backdrop + body-scroll lock. The portal just gets the
        // dialog out of the page flow.
        <div data-state-detail-portal="true">
          <StateDetail
            state={selectedState}
            meta={effectivePayload.meta}
            allStates={effectivePayload.states}
            onClose={handleDeselect}
            sandboxState={sandboxPayload?.states.find((s) => s.fips === selectedState.fips) ?? null}
            method={shownMethod}
            methodLabel={shownMethodLabel}
            houseSize={shownHouseSize}
            threshold={threshold}
            retroHistory={selectedRetroHistory}
            viewMode={viewMode}
            retroYear={retroYear}
            composition={composition}
          />
        </div>,
        document.body
      )}

      {datasets.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(datasets.length === 1 ? datasets[0] : datasets),
          }}
        />
      )}
    </>
  );
}

/** A calendar date with no time ("2026-06-02"), read in UTC so it can't slip a day. */
function fmtUtcDate(iso: string, month: 'short' | 'long'): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month,
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** 119 → "119th", 121 → "121st". */
function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}
