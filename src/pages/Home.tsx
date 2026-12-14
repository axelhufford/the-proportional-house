import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import type { Topology } from 'topojson-specification';
import { ChartSkeleton } from '../components/ChartSkeleton';
import { ClosestSeats } from '../components/ClosestSeats';
import { DelegationDotMap, type DelegationSet } from '../components/DelegationDotMap';
import { FeaturedScenarios } from '../components/FeaturedScenarios';
import { HomeSkeleton } from '../components/HomeSkeleton';
import { Reveal } from '../components/Reveal';
import { HomeHero } from '../components/HomeHero';
import { ProjectionScorecard } from '../components/ProjectionScorecard';
import { CalledCount } from '../components/CalledCount';
import { PENDING_COLOR, ResultsHero } from '../components/ResultsHero';
import { SeatBar } from '../components/SeatBar';
import { ResultsSummary } from '../components/ResultsSummary';
import { USMap } from '../components/Map';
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
import { isFrozen, projectionCopy } from '../lib/election';
import {
  calledDelegation,
  hasResults,
  prDelegation,
  resultsStatusLabel,
  resultsToProjectionPayload,
} from '../lib/results';
import { fmtMargin } from '../lib/format';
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
import { ROUTE_META } from '../lib/routeMeta';
import type { ProjectionPayload, ViewMode, ColorMode, RetrospectivesPayload, StateRetroPoint, HistoryPayload, HouseCompositionPayload, ResultsPayload } from '../lib/types';

// recharts is ~110 KB gzipped. Lazy-load the polling chart so it lands in its
// own chunk after first paint — keeps it out of the initial bundle and off the
// homepage LCP path. The chunk fetches as soon as the Current view renders.
const PollingTrendChart = lazy(() => import('../components/PollingTrendChart'));
// The projection-over-time chart is also recharts — its own lazy chunk.
const ProjectionHistoryChart = lazy(() => import('../components/ProjectionHistoryChart'));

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

function parseMinor(raw: string | null): MinorState | null {
  if (!raw) return null;
  const parts = raw.split(':');
  const presetRaw = parts[0]?.toUpperCase();
  const sharePct = Number(parts[1]);
  if (!Number.isFinite(sharePct) || sharePct < 0 || sharePct > 25) return null;
  const share = sharePct / 100;

  // Optional explicit draw — accepted for any preset, required for Custom.
  // For PROG / AF, omitting means "use the preset's canonical ratio."
  const drawDPct = parts.length > 2 ? Number(parts[2]) : NaN;
  const explicitDrawD =
    Number.isFinite(drawDPct) && drawDPct >= 0 && drawDPct <= 100 ? drawDPct / 100 : undefined;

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
    const label = labelField ? decodeURIComponent(labelField) : undefined;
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
  return n / 100;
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
 * from the URL once, when it mounts; after that the state drives the URL, not
 * the reverse. The three view paths share one mounted HomeView (Layout gives
 * them one error-boundary key), so switching views in-page keeps the loaded
 * data and every control's state.
 *
 * Back/Forward is different: it can land on a URL whose scenario differs from
 * the current state, so a history move to another path remounts the view to
 * re-read the URL, exactly like a fresh visit. History moves within one path
 * (opening or closing a state panel) don't remount; the ?state= sync handles
 * those.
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

  const [payload, setPayload] = useState<ProjectionPayload | null>(null);
  const [topology, setTopology] = useState<Topology | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  // Path → view: keep the active view in sync when a link changes the path
  // from outside this component (the masthead's "Map" link from /sandbox).
  // HomeView stays mounted across the /, /retrospective, /sandbox routes, so
  // the initializer above only runs once — this effect handles later changes.
  // (Back/Forward remounts instead; see `Home` below.) A value-based ref (not
  // a "first run" flag) so it's correct under StrictMode's double-invoked
  // effects, and so the mount path '/' of a legacy `?view=` link isn't
  // mistaken for Current before the sync effect upgrades it to the clean path.
  const lastPathRef = useRef(location.pathname);
  useEffect(() => {
    if (location.pathname === lastPathRef.current) return;
    lastPathRef.current = location.pathname;
    const v = pathToView(location.pathname);
    if (v && v !== viewMode) setViewMode(v);
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  // Multi-cycle retrospectives + the selected cycle (Retrospective view only).
  const [retros, setRetros] = useState<RetrospectivesPayload | null>(null);
  // True once retrospectives.json has loaded or failed. Until then the
  // Retrospective view can't tell a past cycle from its 2024 fallback.
  const [retrosSettled, setRetrosSettled] = useState(false);
  // Today's chamber from the Clerk. Display-only — never feeds the projection.
  const [composition, setComposition] = useState<HouseCompositionPayload | null>(null);
  // Projection-over-time series (accumulates daily). Non-fatal if absent.
  const [history, setHistory] = useState<HistoryPayload | null>(null);
  // Election results (public/data/results_<cycle>.json), fetched once the
  // projection is frozen for the election. See the effect below.
  const [results, setResults] = useState<ResultsPayload | null>(null);
  const [retroYear, setRetroYear] = useState<number>(() => parseRetroYear(searchParams.get('year')));
  // Sandbox slider state: hypothetical generic-ballot margin in points.
  // Initialized from URL `ballot=` if present; otherwise from the pipeline
  // value once the payload loads.
  const [sandboxBallot, setSandboxBallot] = useState<number | null>(() => parseBallot(searchParams.get('ballot')));
  // Sandbox extended mode: up to two minor parties + a per-state threshold.
  // Initialized from URL params (?minor1, ?minor2, ?threshold). Empty
  // array means extended mode is off and rendering stays two-party.
  const [minors, setMinors] = useState<MinorState[]>(() => {
    const m1 = parseMinor(searchParams.get('minor1'));
    const m2 = parseMinor(searchParams.get('minor2'));
    const m3 = parseMinor(searchParams.get('minor3'));
    return [m1, m2, m3].filter((x): x is MinorState => x !== null);
  });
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
  // Track the last URL state code we've *processed* in the URL→state effect.
  // Without this, after a close (setSelectedFips(null)) the URL→state effect
  // would re-fire (selectedFips changed), see the still-stale ?state=WY in
  // searchParams, and reopen the panel before the state→URL effect strips it.
  const lastSeenUrlStateRef = useRef<string | null>(searchParams.get('state'));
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
        path?.focus();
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
        // Anchor the untouched sandbox slider to the selected average. Resolved
        // off the just-fetched payload rather than `liveBallot`, which is still
        // derived from the pre-fetch (null) payload at this point.
        setSandboxBallot((cur) => (cur === null ? resolveVariant(proj, variantId).margin : cur));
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
        if (alive) setError(e instanceof Error ? e.message : String(e));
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
  }, [onMetaChange]);

  // URL → app state: when the URL gets a `?state=XX` from outside this
  // component (StateSearch input, /state/:code redirect, browser back/
  // forward), adopt it and open the matching panel. Without this effect
  // the in-SPA URL change would be silently overwritten by the
  // app-state-→-URL effect below.
  //
  // Gated on lastSeenUrlStateRef so the effect only fires when the URL's
  // state code actually *changed in the URL*, not just because selectedFips
  // changed (which would otherwise cause close → reopen loops, since the
  // URL is updated by the second effect after a tick).
  useEffect(() => {
    if (!payload) return;
    const urlStateCode = searchParams.get('state');
    if (urlStateCode === lastSeenUrlStateRef.current) return;
    lastSeenUrlStateRef.current = urlStateCode;
    if (!urlStateCode) return;
    const match = payload.states.find((s) => s.code === urlStateCode.toUpperCase());
    if (match && match.fips !== selectedFips) {
      lastSelectedFipsRef.current = match.fips;
      setSelectedFips(match.fips);
    }
  }, [payload, searchParams, selectedFips]);

  // "Click logo → go home" reset. The masthead logo is a `<Link to="/">`
  // which clears the URL but doesn't otherwise touch the React state above
  // (viewMode, minors, threshold, method, houseSize are all useState
  // values that stay stuck on whatever the user set them to). Without
  // this effect, clicking the logo from a Sandbox URL clears the URL but
  // leaves the user visually in Sandbox — confusing.
  //
  // The effect only fires on the *transition* "URL went from has-params
  // to bare" — that's the genuine logo-click signal. The previous-attempt
  // version had every state value in the dep array, which made it fire
  // on every toggle click, racing the state→URL effect below and
  // reverting the user's click on the same frame (broke the Mode and
  // Color toggles entirely). Using a ref to compare current vs prior
  // searchParams avoids the race: the effect only runs reset when the
  // URL actually became bare *after* having had params.
  const prevUrlRef = useRef<string>(
    location.pathname + (searchParams.toString() ? `?${searchParams.toString()}` : ''),
  );
  // The last URL the state → URL effect below navigated to. Switching to the
  // Current view in-page also lands on a bare '/', but that's Home's own
  // navigation, not a logo click, and must keep the Sandbox scenario intact.
  const selfNavUrlRef = useRef<string | null>(null);
  useEffect(() => {
    const search = searchParams.toString();
    const url = location.pathname + (search ? `?${search}` : '');
    const prev = prevUrlRef.current;
    prevUrlRef.current = url;
    // Skip unless the URL just became the bare home '/' after being something
    // else, and something other than Home's own view switch put it there.
    if (url !== '/' || prev === '/' || url === selfNavUrlRef.current) return;
    setViewMode('current');
    setColorMode('balance');
    setMinors([]);
    setThreshold(DEFAULT_THRESHOLD);
    setMethod('PR');
    setMmdMagnitude(null);
    setMmpSmdShare(null);
    setHouseSize(DEFAULT_HOUSE_SIZE);
    setSelectedFips(null);
    setVariantId(DEFAULT_VARIANT_ID);
    // sandboxBallot: snap back to the live polling margin so a future
    // visit to Sandbox starts at the headline number, not the last value
    // the user dragged the slider to. The bare URL means the standard
    // average, which setVariantId above has just restored — so read that
    // variant's margin, not the (still stale this render) liveBallot.
    if (payload) setSandboxBallot(resolveVariant(payload, DEFAULT_VARIANT_ID).margin);
  }, [location.pathname, searchParams, payload]);

  // App state → URL: keep the URL in sync with the current view so links
  // are shareable. Crucially, `searchParams` is NOT a dep here — that
  // would clobber external URL changes from the effect above.
  //
  // Push vs replace matters for the Back button. Control churn (dragging the
  // ballot slider, nudging a threshold) uses `replace` so one drag doesn't
  // stack dozens of history entries. But switching view or opening a state
  // panel is a real navigation and gets pushed: previously *everything* was
  // replaced, so landing on / and clicking "Sandbox" overwrote the entry and
  // Back left the site entirely — and on mobile the Back gesture, the natural
  // way to dismiss the state sheet, exited instead of closing it.
  const lastNavKeyRef = useRef<string | null>(null);
  // `navigate` is called through a ref rather than listed as a dep: React
  // Router hands out a new one whenever the pathname changes, so as a dep it
  // re-ran this effect on every path change — Back included — with state that
  // hadn't caught up to the new path yet. The effect navigated straight back,
  // the path → view effect flipped it again, and the two looped forever.
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const locationRef = useRef(location);
  locationRef.current = location;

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
    if (viewMode === 'sandbox' && sandboxBallot !== null) {
      if (Math.abs(sandboxBallot - liveBallot) > 0.05) {
        next.set('ballot', sandboxBallot.toFixed(1));
      }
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
    const isFirstEmit = lastNavKeyRef.current === null;
    const push = !isFirstEmit && navKey !== lastNavKeyRef.current;
    lastNavKeyRef.current = navKey;
    const to = { pathname: VIEW_PATH[viewMode], search: search ? `?${search}` : '' };
    // Nothing to do when the URL already says this, e.g. state catching up to
    // a masthead link or a Back. Navigating anyway would push a duplicate
    // entry and wipe out Forward.
    const here = locationRef.current;
    if (here.pathname === to.pathname && here.search === to.search) return;
    selfNavUrlRef.current = to.pathname + to.search;
    navigateRef.current(to, { replace: !push });
  }, [payload, viewMode, colorMode, retroYear, sandboxBallot, minors, threshold, method, mmdMagnitude, mmpSmdShare, houseSize, selectedFips, activeVariant, liveBallot]);

  // Election results, once the projection is frozen (lib/election). Optional:
  // until a state has votes counted the file is all-pending, and a failed
  // fetch just leaves the frozen projection on screen.
  const frozen = payload ? isFrozen(payload.meta) : false;
  const resultsCycle = payload?.meta.election?.cycle;
  useEffect(() => {
    if (!frozen || !resultsCycle) return;
    fetchJson<ResultsPayload>(`/data/results_${resultsCycle}.json`)
      .then(setResults)
      .catch(() => {});
  }, [frozen, resultsCycle]);
  // The Current view becomes the results view once any votes are counted.
  const resultsMode = viewMode === 'current' && hasResults(results);
  const allCertified = results?.meta.all_certified ?? false;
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
      return cycle ? cycleToProjectionPayload(cycle, retroYear) : recomputeWithSwing(payload, 0);
    }
    // sandbox
    const ballot = sandboxBallot ?? liveBallot;
    const swing = ballot - payload.meta.baseline_2024_margin;
    return recomputeWithSwing(payload, swing);
  }, [payload, viewMode, sandboxBallot, retros, retroYear, activeVariant, liveBallot, results]);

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
          subtitle: `One dot per seat, allocated by each state’s ${cycle} vote${results.meta.all_certified ? '' : ' counted so far'}`,
          vacantLabel: 'not yet reporting',
        },
        actual: {
          delegations: results.states.map(calledDelegation),
          toggleLabel: 'As elected',
          rowLabel: 'As elected',
          subtitle: `One dot per seat, by the party that won it in November ${cycle}`,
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
          <h2 className="font-serif text-lg text-red-800">Couldn’t load the projection</h2>
          <p className="text-sm text-stone-600 mt-1">{error}</p>
          <p className="text-xs text-stone-500 mt-3">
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
    (viewMode === 'retrospective' && !retrosSettled)
  ) {
    return <HomeSkeleton />;
  }

  const selectedState = selectedFips
    ? effectivePayload.states.find((s) => s.fips === selectedFips) ?? null
    : null;

  const ballot = sandboxBallot ?? liveBallot;
  const sandboxSwing = ballot - payload.meta.baseline_2024_margin;

  // Every string on this page whose meaning changes at the election freeze.
  const copy = projectionCopy(payload.meta);

  // Current generic-ballot average, for the polling-trend card under the map.
  const pollMargin = liveBallot;
  const pollLabel = fmtMargin(pollMargin);

  // Dataset JSON-LD for the homepage — declares the projection as a public
  // dataset that Google Dataset Search and other crawlers can index. Kept
  // page-scoped (only emitted on /) so it doesn't pollute every route.
  const datasetSchema = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'U.S. House proportional representation projection',
    description: 'State-by-state projection of the U.S. House of Representatives under proportional representation, based on 2024 House election results, generic-ballot polling, and Sainte-Laguë seat allocation.',
    url: 'https://proportionalhouse.org/',
    isAccessibleForFree: true,
    // Data license (CC BY 4.0): free to reuse with attribution. Clears the
    // "missing field license" Dataset warning and lets Google Dataset Search
    // filter/surface it by license.
    license: 'https://creativecommons.org/licenses/by/4.0/',
    creator: {
      '@type': 'Person',
      name: 'Axel Hufford',
      url: 'https://axelhufford.com',
    },
    distribution: {
      '@type': 'DataDownload',
      encodingFormat: 'application/json',
      contentUrl: 'https://proportionalhouse.org/data/projection.json',
    },
  };

  return (
    <>
      {resultsMode && results ? (
        <>
          <ResultsHero results={results} />
          <ResultsSummary results={results} composition={composition} />
        </>
      ) : (
      <>
      <HomeHero
        payload={effectivePayload}
        viewMode={viewMode}
        structuralDGain={structuralDGain ?? undefined}
        onSelectView={setViewMode}
        sandboxPayload={sandboxPayload}
        methodLabel={effective.label}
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
        method={method}
        methodLabel={effective.canonicalKey === null ? effective.label : undefined}
        houseSize={houseSize}
        structuralDGain={structuralDGain ?? undefined}
        retroYear={retroYear}
        composition={composition}
      />
      </>
      )}

      <section id="main" className="max-w-6xl mx-auto w-full px-6 py-3">
        <ModeToggle
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          colorMode={colorMode}
          onColorModeChange={setColorMode}
          currentTab={
            // Keyed on the results themselves, not the active view: the tab must
            // keep its name while Retrospective or Sandbox is open.
            hasResults(results) && results
              ? {
                  label: `${results.meta.cycle} Results`,
                  desc: resultsStatusLabel(results),
                  title: `${results.meta.cycle} election results: the House voters elected vs. a proportional allocation of the votes${allCertified ? '' : ' counted'}.`,
                }
              : copy.frozen
              ? {
                  label: copy.viewLabel,
                  desc: copy.viewDesc,
                  title: `The final pre-election projection${copy.frozenOn ? `, frozen ${copy.frozenOn}` : ''}, vs. a proportional allocation of the projected statewide vote.`,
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
              method={method}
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
              label="Cycle"
              value={String(retroYear)}
              options={(retros?.meta.cycles ?? [RETRO_DEFAULT_YEAR]).map((y) => ({
                value: String(y),
                label: String(y),
              }))}
              onChange={(v) => setRetroYear(Number(v))}
            />
            {retros && (
              <RetrospectiveTrend
                series={retros.series}
                selectedYear={retroYear}
                onSelect={setRetroYear}
              />
            )}
            {retros && (
              <details className="text-sm text-stone-700 bg-stone-50 border border-stone-200 rounded-lg p-4">
                <summary className="cursor-pointer font-medium text-brand-navy">
                  Why is 2016 such an outlier?
                </summary>
                <div className="mt-2 space-y-2 text-stone-600 leading-relaxed">
                  <p>
                    In 2016, Democrats won about 49% of the House vote nationwide but only 45% of the
                    seats. Proportional representation would have closed almost all of that gap, adding
                    roughly 20 Democratic seats. And it wasn’t one rogue state. A dozen states with
                    Republican-drawn maps (Texas, Pennsylvania, Ohio, North Carolina, Michigan,
                    Georgia, and more) each turned a near-even statewide vote into a lopsided
                    delegation. Those were the most aggressive maps of the decade, drawn after the
                    2010 census and not yet thrown out by courts.
                  </p>
                  <p>
                    It also reflects something the map keeps showing: Democratic voters cluster in
                    cities, so the party piles up big margins in a few districts and “wastes” a lot of
                    votes. By 2018 Pennsylvania’s map had been struck down and redrawn, and a strong
                    Democratic year turned votes into seats more efficiently. The maps behind 2022 and
                    2024 are close to nationally balanced: independent-commission and court-ordered
                    redraws (Michigan, North Carolina) landed alongside offsetting new gerrymanders —
                    Democratic in Illinois, Republican in Florida and Texas — so they roughly cancel
                    out. That’s why proportional representation changes far fewer seats now — the small
                    gaps you see in the other cycles.
                  </p>
                </div>
              </details>
            )}
            <div className="text-sm text-stone-700 bg-stone-50 border border-stone-200 rounded-lg p-4">
              <strong>{retroYear} Retrospective.</strong>{' '}
              What if {retroYear}’s actual House votes had been allocated by proportional
              representation, with no swing applied? This isolates the distortion of that election’s
              district map from any polling or projection.
              {retroYear !== 2024 &&
                ' Prior-cycle vote totals come from the MIT Election Lab; 2024 from the U.S. House Clerk.'}
              {' '}
              <a href="/retrospectives" className="underline underline-offset-2 hover:text-brand-navy whitespace-nowrap">
                Read the write-up →
              </a>
            </div>
          </div>
        )}

        <div className="mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4">
          {/* Read-first: a one-line how-to and the color key, placed above the
           * map so newcomers know what they're looking at before they look. */}
          <div className="mb-3 space-y-2">
            <p className="text-xs text-stone-500">
              <span className="hidden sm:inline">Hover a state for its numbers · click any state for full detail.</span>
              <span className="sm:hidden">Tap any state for its numbers and full detail.</span>
            </p>
            {resultsMode && results && colorMode === 'distortion' && (
              // The map compares PR with the House voters elected, so say what
              // that House is so far.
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
              mode={colorMode}
              sandboxPayload={sandboxPayload}
              caption={
                resultsMode && colorMode === 'balance'
                  ? `Each state’s color shows which party holds more of its seats under PR of the ${allCertified ? 'certified vote' : 'votes counted so far'}.`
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
            colorMode={colorMode}
            selectedFips={selectedFips}
            onSelect={handleSelect}
            sandboxPayload={sandboxPayload}
          />
          {/* Screen-reader-only tabular fallback for the map. */}
          <div className="sr-only">
            <table>
              <caption>
                {resultsMode
                  ? `${results?.meta.cycle} House results by state: ${allCertified ? 'as elected' : 'races called'}, and a proportional allocation of the votes${allCertified ? '' : ' counted'}.`
                  : colorMode === 'balance'
                  ? 'Projected House delegation by state under proportional representation.'
                  : 'Distortion shift by state under proportional representation.'}
              </caption>
              <thead>
                <tr>
                  <th scope="col">State</th>
                  <th scope="col">Seats</th>
                  <th scope="col">{resultsMode ? (allCertified ? 'As elected' : 'Races called') : 'As elected (2024)'}</th>
                  <th scope="col">{resultsMode ? `Under PR (${allCertified ? 'certified vote' : 'votes counted'})` : 'Projected under PR'}</th>
                </tr>
              </thead>
              <tbody>
                {effectivePayload.states.map((s) => (
                  <tr key={s.fips}>
                    <th scope="row">{s.name}</th>
                    <td>{s.seats}</td>
                    <td>{`Democratic ${s.actual.d_seats}, Republican ${s.actual.r_seats}`}</td>
                    <td>
                      {s.result?.status === 'pending'
                        ? 'No votes reported yet'
                        : `Democratic ${s.projected.d_seats}, Republican ${s.projected.r_seats}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-stone-500">
            {resultsMode
              ? colorMode === 'distortion'
                ? allCertified
                  ? 'Each state’s seats are allocated by its certified two-party vote and compared with the delegation voters elected.'
                  : 'Each state’s seats are allocated by its two-party vote counted so far and compared with the races called there; a state stays gray until all its races are called.'
                : `Each state’s seats are allocated by its ${allCertified ? 'certified two-party vote' : 'two-party vote counted so far'}` +
                  (statesPending ? '; states in gray have no votes reported yet.' : '.')
              : 'Each state’s seats are allocated by its projected statewide vote share.'}{' '}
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
          <div className="mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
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
                    pollMargin >= 0 ? 'text-blue-700' : 'text-red-700'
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
              <Suspense fallback={<ChartSkeleton className="h-[300px]" />}>
                <PollingTrendChart currentAverageMargin={pollMargin} height={300} frozen={copy.frozen} />
              </Suspense>
            </div>
            <p className="mt-3 text-xs text-stone-500">
              Each dot is one poll; size scales with sample size. The navy line is the same weighted
              average (30-day window, 14-day half-life) we use in the projection.
              {copy.frozen && ' Polls stopped counting when the projection was frozen for Election Day.'}{' '}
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
          <div className="mt-4 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6">
            <div>
              <h2 className="font-serif text-xl sm:text-2xl text-brand-navy">
                {copy.frozen ? 'How the projection moved' : 'How the projection has moved'}
              </h2>
              <p className="text-xs text-stone-500">
                Projected Democratic seats, daily {copy.frozen ? 'from' : 'since'}{' '}
                {new Date(`${history.points[0].date}T00:00:00Z`).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                  timeZone: 'UTC',
                })}
                {copy.frozen && copy.frozenOn && ` to the final projection on ${copy.frozenOn}`}
              </p>
            </div>
            <div className="mt-4">
              <Suspense fallback={<ChartSkeleton className="h-[260px]" />}>
                <ProjectionHistoryChart points={history.points} height={260} />
              </Suspense>
            </div>
            <p className="mt-3 text-xs text-stone-500">
              Each point is that day’s projection of Democratic seats; the dashed line marks 218,
              a House majority.{copy.frozen && ' The series ends at the final pre-election projection.'} Earlier
              points are <em>reconstructed</em> from Nate Silver’s generic-ballot
              poll archive — hover any point for detail.{' '}
              <Link className="underline hover:text-brand-navy" to="/methodology#limitations">
                How &amp; why
              </Link>.
            </p>
          </div>
          </Reveal>
        )}

        {/* Low-key pointers to the companion experiment pages — at the very bottom
         * of every home view for the curious, not in the nav. */}
        <Reveal>
          <div className="mt-8 pt-6 border-t border-stone-200/70 text-center">
            <p className="text-sm text-stone-500 max-w-xl mx-auto">
              More experiments, beyond the House: the same structural lens turned on the presidency
              and the Senate.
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
            method={method}
            methodLabel={effective.canonicalKey === null ? effective.label : undefined}
            houseSize={houseSize}
            threshold={threshold}
            retroHistory={selectedRetroHistory}
            viewMode={viewMode}
            retroYear={retroYear}
            composition={composition}
          />
        </div>,
        document.body
      )}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(datasetSchema) }}
      />
    </>
  );
}

/** 119 → "119th", 121 → "121st". */
function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}
