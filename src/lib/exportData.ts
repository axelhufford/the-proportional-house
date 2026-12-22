/**
 * Browser-side downloads of the numbers on screen.
 *
 * The projection reuses the curated v1 shape from `apiShape.ts`, so a file
 * downloaded today has the same structure as the public API response. A past
 * cycle or a Sandbox scenario is not the projection: each gets its own file
 * name and column names, so it can't be mistaken for the projection or for
 * another year once it is on someone's disk.
 */
import type { ProjectionPayload, StateProjection, ViewMode } from './types';
import { toApiV1, toApiV1Csv } from './apiShape';
import { DEFAULT_VARIANT_ID } from './ballotVariant';
import { fmtMargin } from './format';

/** Pretty-printed JSON of the v1 payload, terminated by a newline. */
export function toJsonExport(payload: ProjectionPayload): string {
  return toJson(toApiV1(payload));
}

/** CSV form of the v1 payload (re-exported for symmetry). */
export const toCsvExport = toApiV1Csv;

export interface ExportView {
  payload: ProjectionPayload;
  viewMode: ViewMode;
  /** The cycle shown in the Retrospective. */
  retroYear?: number;
}

export interface ExportFile {
  filename: string;
  mime: string;
  content: string;
}

function toJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + '\n';
}

/** Plain cells only: state names, codes and numbers never need quoting. */
function toCsv(rows: Record<string, string | number>[]): string {
  const headers = Object.keys(rows[0] ?? {});
  return [headers, ...rows.map((r) => headers.map((h) => r[h]))].map((c) => c.join(',')).join('\n') + '\n';
}

function byCode(states: StateProjection[]): StateProjection[] {
  return states.slice().sort((a, b) => a.code.localeCompare(b.code));
}

/** Points to the three decimals the projection publishes, without float noise (-0.8999999…). */
const points = (n: number) => Number(n.toFixed(3));

const split = (s: { d_seats: number; r_seats: number }) => ({ D: s.d_seats, R: s.r_seats });

/** The file behind the CSV / JSON buttons for the view on screen. */
export function buildExport({ payload, viewMode, retroYear = 2024 }: ExportView, format: 'csv' | 'json'): ExportFile {
  const file = (name: string, content: string): ExportFile => ({
    filename: `proportional-house-${name}.${format}`,
    mime: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
    content,
  });
  const { meta, national } = payload;
  const states = byCode(payload.states);

  if (viewMode === 'retrospective') {
    const name = `retrospective-${retroYear}`;
    if (format === 'csv') {
      return file(name, toCsv(states.map((s) => ({
        cycle: retroYear,
        code: s.code,
        name: s.name,
        fips: s.fips,
        total_seats: s.seats,
        as_elected_D: s.actual.d_seats,
        as_elected_R: s.actual.r_seats,
        under_pr_D: s.projected.d_seats,
        under_pr_R: s.projected.r_seats,
        shift_D: s.projected.d_seats - s.actual.d_seats,
        vote_share_D: s.baseline_2024.d_share.toFixed(6),
        vote_share_R: s.baseline_2024.r_share.toFixed(6),
      }))));
    }
    return file(name, toJson({
      type: 'retrospective',
      cycle: retroYear,
      description: `The ${retroYear} U.S. House vote allocated by proportional representation in each state, beside the delegation elected that year. Not a projection.`,
      source: 'https://proportionalhouse.org/retrospective',
      method: meta.method,
      national: {
        total_seats: national.seats,
        vote_margin: meta.baseline_2024_margin,
        as_elected: split(national.actual),
        under_pr: split(national.projected),
      },
      states: states.map((s) => ({
        code: s.code,
        name: s.name,
        fips: s.fips,
        total_seats: s.seats,
        as_elected: split(s.actual),
        under_pr: split(s.projected),
        vote_share: { D: s.baseline_2024.d_share, R: s.baseline_2024.r_share },
      })),
    }));
  }

  if (viewMode === 'sandbox') {
    const label = fmtMargin(meta.generic_ballot_margin);
    const margin = label === 'Tie' ? 'tied' : label;
    const name = `sandbox-${margin}`;
    if (format === 'csv') {
      return file(name, toCsv(states.map((s) => ({
        scenario: `hypothetical ${margin}`,
        code: s.code,
        name: s.name,
        fips: s.fips,
        total_seats: s.seats,
        as_elected_2024_D: s.actual.d_seats,
        as_elected_2024_R: s.actual.r_seats,
        scenario_D: s.projected.d_seats,
        scenario_R: s.projected.r_seats,
        shift_D: s.projected.d_seats - s.actual.d_seats,
        vote_share_2024_D: s.baseline_2024.d_share.toFixed(6),
        vote_share_2024_R: s.baseline_2024.r_share.toFixed(6),
        vote_share_scenario_D: s.projected.d_share.toFixed(6),
        vote_share_scenario_R: s.projected.r_share.toFixed(6),
      }))));
    }
    return file(name, toJson({
      type: 'sandbox',
      hypothetical: true,
      scenario: margin,
      description: 'A hypothetical scenario built by a reader in the Sandbox. Not the site’s projection and not an election result.',
      source: 'https://proportionalhouse.org/sandbox',
      method: meta.method,
      generic_ballot_margin: points(meta.generic_ballot_margin),
      baseline_2024_margin: meta.baseline_2024_margin,
      swing: points(meta.swing),
      national: {
        total_seats: national.seats,
        as_elected_2024: split(national.actual),
        scenario: split(national.projected),
      },
      states: states.map((s) => ({
        code: s.code,
        name: s.name,
        fips: s.fips,
        total_seats: s.seats,
        as_elected_2024: split(s.actual),
        scenario: split(s.projected),
        vote_share_2024: { D: s.baseline_2024.d_share, R: s.baseline_2024.r_share },
        vote_share_scenario: { D: s.projected.d_share, R: s.projected.r_share },
      })),
    }));
  }

  // The projection, in the public v1 shape. Another polling average than the
  // default one is named in the file name.
  const variant = meta.active_ballot_variant;
  const suffix = variant && variant.id !== DEFAULT_VARIANT_ID ? `-${variant.id}` : '';
  return file(`projection${suffix}`, format === 'csv' ? toCsvExport(payload) : toJsonExport(payload));
}

/**
 * Trigger a file download in the browser. Creates a transient Blob URL,
 * clicks a hidden <a download>, and revokes the URL on the next tick so
 * the browser has a chance to start the download first.
 */
export function downloadBlob(filename: string, mime: string, content: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Revoke after a tick — revoking synchronously can race the download
  // start in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadExport(view: ExportView, format: 'csv' | 'json'): void {
  const { filename, mime, content } = buildExport(view, format);
  downloadBlob(filename, mime, content);
}
