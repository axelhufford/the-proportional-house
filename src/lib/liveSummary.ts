/**
 * The home page's numbers in plain text, for readers without JavaScript: a
 * clause added to the meta description, and the <noscript> paragraph. Built at
 * build time by vite.config.ts from meta.json and results_<cycle>.json.
 *
 * Both are empty strings when the data isn't available; the static copy then
 * ships as it is.
 */
import { easternDate, electionPhase } from './election';
import { fmtMargin, seatCount } from './format';

type Json = Record<string, any>;

const escText = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const split = (s: Json) =>
  `D ${s.d_seats} / R ${s.r_seats}` + (s.other_seats ? ` · ${s.other_seats} other` : '');

export function buildLiveSummary(
  meta: Json | null,
  results: Json | null,
): { todayLine: string; noscriptSummary: string } {
  const projected = meta?.national?.projected;
  const margin = meta?.generic_ballot?.margin;
  const generated = String(meta?.generated_at ?? '');
  if (!projected || typeof margin !== 'number' || !generated) {
    return { todayLine: '', noscriptSummary: '' };
  }
  const date = easternDate(generated) || generated.slice(0, 10);
  const marginLabel = fmtMargin(margin);
  const unc = meta?.uncertainty;
  const majority = meta?.majority;
  // The comparison is the 2024 election result, not "today's" House.
  const actual = meta?.national?.actual;
  const actualClause = actual ? ` (as elected in 2024: ${split(actual)})` : '';

  if (electionPhase(meta?.election) !== 'projection') {
    const published = easternDate(meta?.election?.final_projection?.generated_at ?? '') || date;
    const cycle = meta?.election?.cycle ?? 2026;
    // Once votes are counted, lead with the results (build_results.py).
    const reporting = (results?.states ?? []).filter((s: Json) => s.under_pr);
    if (results && reporting.length) {
      const { all_called: allCalled, all_certified: certified, seats_called: called } = results.meta;
      const status = certified ? 'certified' : 'provisional';
      const elected = split(results.national.as_elected);
      const pr = results.national.under_pr;
      const pending = pr.pending_seats
        ? `, with ${seatCount(pr.pending_seats)} in states not yet reporting`
        : '';
      const outcome = allCalled
        ? `voters elected ${elected}`
        : `${called} of 435 races called (${elected})`;
      const vote = certified ? 'the certified vote gives' : allCalled ? 'the votes give' : 'the votes counted so far give';
      return {
        todayLine:
          ` ${cycle} results (${status}): ${elected} ${allCalled ? 'elected' : 'called so far'};` +
          ` ${split(pr)} under PR${pending}.`,
        noscriptSummary:
          `<p>${cycle} election results (${status}): ${outcome}. Allocated proportionally, ${vote} ` +
          `${split(pr)}${pending}. The final projection, published ${escText(published)}, was ` +
          `${split(projected)} at ${escText(marginLabel)}.</p>`,
      };
    }
    const range = unc
      ? ` A polling miss of the historical ±${unc.epsilon_points} points would make the range ` +
        `D ${unc.d_seats_low}–${unc.d_seats_high}.`
      : '';
    return {
      todayLine: ` Final ${cycle} projection: ${split(projected)} (polls ${marginLabel}), published ${published}.`,
      noscriptSummary:
        `<p>The final projection, published ${escText(published)}, before any ${cycle} votes were ` +
        `counted: with the last polling average (${escText(marginLabel)}), a proportional U.S. House ` +
        `would be ${split(projected)}${actualClause}.${range} ${cycle} results are being counted.</p>`,
    };
  }

  const pollMiss = unc
    ? ` If polls miss by the historical ±${unc.epsilon_points} points, the range is ` +
      `D ${unc.d_seats_low}–${unc.d_seats_high}.`
    : '';
  const flip = majority
    ? ` Control of a proportional House would flip at ${escText(fmtMargin(majority.tipping_margin))} on the generic ballot.`
    : '';
  return {
    todayLine: ` Today: ${split(projected)} (polls ${marginLabel}). Updated ${date}.`,
    noscriptSummary:
      `<p>As of ${escText(date)}: with today’s polling (${escText(marginLabel)}), a proportional ` +
      `U.S. House would be ${split(projected)}${actualClause}.${pollMiss}${flip}</p>`,
  };
}
