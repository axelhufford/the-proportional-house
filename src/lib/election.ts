/**
 * The election lifecycle, client side.
 *
 * The pipeline stamps `meta.election` into projection.json (see
 * data-pipeline/election.py). Its `phase` is the phase as of the run that wrote
 * the file — but at freeze_at (5 AM ET on election day) the site has to switch
 * without waiting for a pipeline run or a deploy. So the phase is read through
 * `electionPhase`, which promotes a 'projection' payload to 'counting' once the
 * clock passes freeze_at. The v1 API does the same (functions/api/v1).
 *
 * After the freeze, projection.json is the final pre-election projection,
 * republished unchanged. Nothing about it is "today's" or "current" any more,
 * which is what `projectionCopy` is for: every string whose meaning changes at
 * the freeze comes from here, so the two phases can't drift apart.
 */
import type { ElectionMeta, ElectionPhase, ProjectionMeta } from './types';

/** The election this build covers. projection.json's own cycle wins once it loads. */
export const ELECTION_CYCLE = 2026;

export function electionPhase(
  election: ElectionMeta | null | undefined,
  now: number = Date.now(),
): ElectionPhase {
  if (!election) return 'projection';
  if (election.phase && election.phase !== 'projection') return election.phase;
  const freezeMs = Date.parse(election.freeze_at);
  return Number.isFinite(freezeMs) && now >= freezeMs ? 'counting' : 'projection';
}

/** True once the projection is frozen for the election (counting or results). */
export function isFrozen(
  meta: Pick<ProjectionMeta, 'election'> | null | undefined,
  now: number = Date.now(),
): boolean {
  return electionPhase(meta?.election, now) !== 'projection';
}

/**
 * Calendar date of a timestamp in Eastern time, e.g. "Nov 3, 2026". Eastern
 * because the freeze is an Election Day event; a 1 AM ET run is "Nov 3" to
 * the reader even though it's Nov 3 06:00 UTC. Labels use the short month;
 * sentences use the long one ("November 3, 2026").
 */
export function easternDate(iso: string, month: 'short' | 'long' = 'short'): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toLocaleDateString('en-US', {
    month,
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/New_York',
  });
}

/** "9:30 PM ET" — the time of day of a timestamp in Eastern time. */
export function easternTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return (
    new Date(ms).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/New_York',
    }) + ' ET'
  );
}

/**
 * "Nov 2, 2026, 9:30 PM ET" — a timestamp read in Eastern time, wherever the
 * reader is. Date and time are joined here because Safari puts "at" between
 * them when it formats both at once.
 */
export function easternDateTime(iso: string): string {
  const date = easternDate(iso);
  return date && `${date}, ${easternTime(iso)}`;
}

export interface ProjectionCopy {
  frozen: boolean;
  /** The election year the projection is for. */
  cycle: number;
  /** Tab / card heading: "Current Projection" → "Final Projection". */
  viewLabel: string;
  /** One-line descriptor under the tab label. */
  viewDesc: string;
  /** Inline prose: "today's polling" → "the final pre-election polling". */
  pollingPhrase: string;
  /** Sentence-start label: "Current polling" → "Final pre-election polling". */
  pollingLabel: string;
  /** Uppercase share-card label: "CURRENT POLLING" → "FINAL PROJECTION". */
  shareLabel: string;
  /** Footer timestamp prefix: "Updated" → "Final projection published". */
  updatedLabel: string;
  /** Date the frozen projection was published (Eastern), or '' before the freeze. */
  frozenOn: string;
  /** The same date for running text: "November 2, 2026". */
  frozenOnLong: string;
}

export function projectionCopy(
  meta: Pick<ProjectionMeta, 'election' | 'generated_at'> | null | undefined,
  now: number = Date.now(),
): ProjectionCopy {
  const cycle = meta?.election?.cycle ?? ELECTION_CYCLE;
  if (!isFrozen(meta, now)) {
    return {
      frozen: false,
      cycle,
      viewLabel: 'Current Projection',
      viewDesc: 'Today’s polling',
      pollingPhrase: 'today’s polling',
      pollingLabel: 'Current polling',
      shareLabel: 'CURRENT POLLING',
      updatedLabel: 'Updated',
      frozenOn: '',
      frozenOnLong: '',
    };
  }
  const frozenOn = meta?.generated_at ? easternDate(meta.generated_at) : '';
  return {
    frozen: true,
    cycle,
    viewLabel: 'Final Projection',
    viewDesc: frozenOn ? `Polls as of ${frozenOn.replace(/, \d{4}$/, '')}` : 'Final pre-election polls',
    pollingPhrase: 'the final pre-election polling',
    pollingLabel: 'Final pre-election polling',
    shareLabel: 'FINAL PROJECTION',
    updatedLabel: 'Final projection published',
    frozenOn,
    frozenOnLong: meta?.generated_at ? easternDate(meta.generated_at, 'long') : '',
  };
}
