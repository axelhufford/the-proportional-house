/**
 * Comparison table showing national seat totals under every allocation
 * method, with the House elected in 2024 as the first row.
 *
 * Renders inside the Sandbox view so users can see proportionality
 * differences across reform models without flipping the method picker.
 * The row matching the currently-selected method gets a subtle highlight
 * to tie the table back to the map above.
 */
import { useState, type ReactNode } from 'react';
import type { ProjectionPayload } from '../lib/types';
import type { SandboxPayload } from '../lib/sandboxTypes';
import {
  type AllocationMethodKind,
  METHOD_DESCRIPTIONS,
  METHOD_LABELS,
} from '../lib/methods';
import { readableTextColor } from '../lib/colors';
import { displayName } from '../lib/parties';
import { formatSeatPct } from '../lib/format';

/**
 * The method column. On phones it stays in place while the party columns scroll
 * sideways, so each cell needs an opaque background of its own.
 */
const METHOD_CELL = 'px-3 sm:px-4 sticky left-0 z-10 sm:static';
const ZERO_COLOR = '#57534e';

interface MethodRow {
  method: AllocationMethodKind;
  payload: SandboxPayload;
}

interface Props {
  /** Base payload for the "As elected" row (always two-party). */
  basePayload: ProjectionPayload;
  /** One entry per canonical method; produced by Home from buildSandboxPayload. */
  comparison: MethodRow[];
  /**
   * The active canonical method (its row gets highlighted), or null when the
   * user has dialed an off-grid magnitude/share — in which case no canonical
   * row is highlighted and `currentRow` supplies the highlighted custom row.
   */
  activeKey: AllocationMethodKind | null;
  /**
   * Off-grid "current" row to insert + highlight (e.g. MMD-4 / MMP-30).
   * Null when the live setting matches a canonical preset.
   */
  currentRow: { label: string; payload: SandboxPayload } | null;
  /**
   * Marker on the highlighted row. The sandbox default reads "← your
   * setting"; the Current-view disclosure passes "← shown above" since there
   * the whole page IS the current view.
   */
  markerLabel?: string;
  /** Sentence under the "Compare reform models" heading. Sandbox default. */
  subtitle?: ReactNode;
}

export function MethodComparisonTable({
  basePayload,
  comparison,
  activeKey,
  currentRow,
  markerLabel = '← your setting',
  subtitle = 'National seat totals under each allocation method, with your settings.',
}: Props) {
  // Column set: every party that has seats in at least one row. Ordered
  // canonical (D, R, then minors in the order the sandbox added them).
  // Using the first method's national.parties as the source of truth for
  // ordering — every method produces the same party list (just different
  // seat counts).
  const columnParties = comparison[0]?.payload.national.parties ?? [];

  // Hovered/focused method row — drives the live definition in the footer
  // strip. Native `title` alone is too slow to notice (same finding as the
  // history chart's selector) and never fires on touch or keyboard focus.
  const [hoveredMethod, setHoveredMethod] = useState<{ label: string; description: string } | null>(
    null,
  );

  // For the "As elected" row, only D and R have data; minors are zero.
  const actualSeats = (partyId: string): number => {
    if (partyId === 'D') return basePayload.national.actual.d_seats;
    if (partyId === 'R') return basePayload.national.actual.r_seats;
    return 0;
  };

  return (
    <section
      aria-label="Allocation method comparison"
      className="mt-5 border border-stone-200 bg-white rounded-lg overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-stone-200 bg-stone-50">
        <h2 className="text-sm font-medium text-stone-900">Compare reform models</h2>
        <p className="text-xs text-stone-600 mt-0.5">
          {subtitle}
          {/* Pull house_size from the first comparison row — all rows share the same value. */}
          {comparison[0] && comparison[0].payload.house_size !== 435 && (
            <>
              {' '}The House has <strong>{comparison[0].payload.house_size} seats</strong>, divided
              among states by the Huntington-Hill method; the “As elected” row stays at 435, the
              size elected in 2024.
            </>
          )}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase tracking-wider text-stone-500 bg-stone-50/40">
            <tr>
              <th scope="col" className={`text-left font-medium py-2 bg-stone-50 ${METHOD_CELL}`}>Method</th>
              {columnParties.map((p) => (
                <th
                  key={p.party.id}
                  scope="col"
                  className="text-right font-medium px-2 sm:px-3 py-2 tabular-nums"
                  style={{ color: readableTextColor(p.party.color) }}
                >
                  {/* Only a long custom name may break; it keeps room for a word or two. */}
                  <span
                    className={
                      displayName(p.party).length > 10
                        ? 'inline-block min-w-24 max-w-36 [overflow-wrap:anywhere]'
                        : 'whitespace-nowrap'
                    }
                  >
                    {displayName(p.party)}
                  </span>
                </th>
              ))}
              <th scope="col" className="text-right font-medium px-2 sm:px-4 py-2 text-stone-500">Total</th>
            </tr>
          </thead>
          <tbody>
            {(() => {
              const actualTotal =
                basePayload.national.actual.d_seats + basePayload.national.actual.r_seats;
              return (
                <tr className="border-t border-stone-200">
                  <th scope="row" className={`text-left font-medium py-2 text-stone-700 bg-white ${METHOD_CELL}`}>
                    As elected (2024)
                  </th>
                  {columnParties.map((p) => {
                    const seats = actualSeats(p.party.id);
                    return (
                      <td
                        key={p.party.id}
                        className="text-right px-2 sm:px-3 py-2 tabular-nums"
                        style={{ color: seats > 0 ? readableTextColor(p.party.color) : ZERO_COLOR }}
                      >
                        {seats}
                        {seats > 0 && (
                          <span className="hidden sm:inline ml-1 text-[11px] font-normal text-stone-500">
                            {formatSeatPct(seats, actualTotal)}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="text-right px-2 sm:px-4 py-2 tabular-nums text-stone-700">{actualTotal}</td>
                </tr>
              );
            })()}
            {(() => {
              // Render a parties row (used for both canonical and the custom
              // "current" row). `highlight` adds the amber active background;
              // `label` is the row's method name; `marker` shows `markerLabel`
              // on the active row.
              const renderRow = (
                key: string,
                label: string,
                parties: SandboxPayload['national']['parties'],
                opts: { highlight: boolean; marker: boolean; title?: string },
              ) => {
                const total = parties.reduce((s, p) => s + p.seats, 0);
                return (
                  <tr
                    key={key}
                    className={['border-t border-stone-200', opts.highlight ? 'bg-amber-50' : ''].join(' ')}
                  >
                    <th
                      scope="row"
                      className={`text-left py-2 font-medium text-stone-700 ${METHOD_CELL} ${opts.highlight ? 'bg-amber-50' : 'bg-white'}`}
                      title={opts.title}
                      tabIndex={opts.title ? 0 : undefined}
                      onMouseEnter={
                        opts.title
                          ? () => setHoveredMethod({ label, description: opts.title! })
                          : undefined
                      }
                      onMouseLeave={opts.title ? () => setHoveredMethod(null) : undefined}
                      onFocus={
                        opts.title
                          ? () => setHoveredMethod({ label, description: opts.title! })
                          : undefined
                      }
                      onBlur={opts.title ? () => setHoveredMethod(null) : undefined}
                    >
                      {opts.title ? (
                        <span className="cursor-help border-b border-dotted border-stone-400 hover:border-stone-600">
                          {label}
                        </span>
                      ) : (
                        label
                      )}
                      {opts.marker && (
                        <span className="text-stone-500 text-xs font-normal block whitespace-nowrap sm:inline sm:ml-2">{markerLabel}</span>
                      )}
                    </th>
                    {parties.map((p) => (
                      <td
                        key={p.party.id}
                        className="text-right px-2 sm:px-3 py-2 tabular-nums"
                        style={{ color: p.seats > 0 ? readableTextColor(p.party.color) : ZERO_COLOR }}
                      >
                        {p.seats}
                        {p.seats > 0 && (
                          <span className="hidden sm:inline ml-1 text-[11px] font-normal text-stone-500">
                            {formatSeatPct(p.seats, total)}
                          </span>
                        )}
                      </td>
                    ))}
                    <td className="text-right px-2 sm:px-4 py-2 tabular-nums text-stone-700">{total}</td>
                  </tr>
                );
              };

              // Insert the off-grid "current" row right after its family's
              // last canonical row (MMD → after MMD-5; MMP → after MMP-50).
              const currentFamily = currentRow
                ? currentRow.label.startsWith('MMD')
                  ? 'MMD'
                  : 'MMP'
                : null;
              const anchorMethod: AllocationMethodKind | null =
                currentFamily === 'MMD' ? 'MMD-5' : currentFamily === 'MMP' ? 'MMP-50' : null;

              const rows: ReactNode[] = [];
              for (const row of comparison) {
                rows.push(
                  renderRow(row.method, METHOD_LABELS[row.method], row.payload.national.parties, {
                    highlight: row.method === activeKey,
                    marker: row.method === activeKey,
                    title: METHOD_DESCRIPTIONS[row.method],
                  }),
                );
                if (currentRow && row.method === anchorMethod) {
                  rows.push(
                    renderRow('__current__', currentRow.label, currentRow.payload.national.parties, {
                      highlight: true,
                      marker: true,
                    }),
                  );
                }
              }
              return rows;
            })()}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-2 border-t border-stone-200 bg-stone-50 text-[11px] text-stone-500">
        {/* Live explainer: swaps to the hovered/focused method's definition
          * (aria-live so keyboard users hear it too). */}
        <span aria-live="polite">
          {hoveredMethod ? (
            <>
              <strong className="text-stone-700">{hoveredMethod.label}:</strong>{' '}
              {hoveredMethod.description}
            </>
          ) : (
            <span data-interactive-hint="">Hover over or select a method name for a one-line definition.</span>
          )}
        </span>{' '}
        This model’s MMP always fills exactly the chosen House size. It adds no extra (“overhang”)
        seats when a party wins more districts than its share of the vote would give it.
      </div>
    </section>
  );
}
