import { Link } from 'react-router-dom';
import { easternDate } from '../lib/election';
import { fmtMargin } from '../lib/format';
import type { ResultsPayload } from '../lib/types';
import { CalledCount } from './CalledCount';
import { ScrollArea } from './ScrollArea';

interface Props {
  results: ResultsPayload;
}

/**
 * "How the final projection compares" — the frozen pre-election projection set
 * against the votes counted. Everything on the results side is provisional
 * until certification, and says so; nothing here is a verdict until then.
 */
export function ProjectionScorecard({ results }: Props) {
  const vs = results.vs_final_projection;
  if (!vs) return null;
  const { meta } = results;
  const counted = vs.counted_two_party_d_margin_points;
  const miss = counted == null ? null : vs.final_generic_ballot_margin - counted;
  const reporting = results.states
    .filter((s) => s.under_pr && s.two_party_share && s.final_projection)
    .sort((a, b) => a.name.localeCompare(b.name));
  const publishedOn = easternDate(vs.final_generated_at);
  const counting = !meta.all_called;
  const missPoints = miss == null ? 0 : Number(Math.abs(miss).toFixed(1));

  return (
    <section
      id="projection-scorecard"
      className="print:break-inside-avoid mt-4 scroll-mt-24 bg-white rounded-xl border border-stone-200 shadow-sm p-4 sm:p-6"
    >
      <h2 className="font-serif text-xl sm:text-2xl text-brand-navy">How the final projection compares</h2>
      <p className="text-xs text-stone-500">
        The final projection, published {publishedOn}, against the {meta.cycle}{' '}
        {!vs.provisional
          ? 'certified results'
          : counting
            ? 'votes counted so far (provisional)'
            : 'results (provisional)'}
      </p>

      <dl className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <div className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2">
          <dt className="text-[11px] uppercase tracking-wider text-stone-500">National margin</dt>
          <dd className="mt-0.5 tabular-nums">
            Final polls <strong>{fmtMargin(vs.final_generic_ballot_margin)}</strong>
            {' · '}{counting ? 'counted so far' : 'result'} <strong>{counted == null ? '—' : fmtMargin(counted)}</strong>
          </dd>
          {miss != null && (
            <dd className="text-xs text-stone-500 mt-0.5">
              {missPoints === 0
                ? 'The final polls matched the vote'
                : `The final polls overstated ${miss > 0 ? 'Democrats' : 'Republicans'} by ${missPoints.toFixed(1)} points`}
              {vs.provisional && ' (provisional)'}
            </dd>
          )}
        </div>
        <div className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2">
          <dt className="text-[11px] uppercase tracking-wider text-stone-500">Final projection, under PR</dt>
          <dd className="mt-0.5 tabular-nums">
            <strong><CalledCount seats={vs.final_projected_pr} /></strong>
          </dd>
        </div>
        <div className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2">
          <dt className="text-[11px] uppercase tracking-wider text-stone-500">{vs.provisional ? `${meta.cycle} vote${counting ? ' counted so far' : ''}` : 'Certified vote'}, under PR</dt>
          <dd className="mt-0.5 tabular-nums">
            <strong><CalledCount seats={vs.pr_on_counted_votes} /></strong>
            {vs.pr_on_counted_votes.pending_seats > 0 && (
              <span className="text-stone-500"> · {vs.pr_on_counted_votes.pending_seats} pending</span>
            )}
          </dd>
        </div>
      </dl>

      {reporting.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium text-brand-navy rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">
            State by state{reporting.length < 50 && ` (${reporting.length} of 50 reporting)`}
          </summary>
          <ScrollArea label="Projection and result by state" className="mt-2 max-sm:-mr-3">
            {/* Sized so that both PR columns fit across a phone without scrolling. */}
            <table className="w-full text-[11px] sm:text-xs tabular-nums">
              <thead>
                <tr className="text-left text-stone-500 border-b border-stone-200">
                  <th scope="col" className="py-1 pr-1.5 sm:pr-3 font-medium">State</th>
                  <th scope="col" className="py-1 pr-1.5 sm:pr-3 font-medium">Projected D share</th>
                  <th scope="col" className="py-1 pr-1.5 sm:pr-3 font-medium">{meta.cycle} D share</th>
                  <th scope="col" className="py-1 pr-1.5 sm:pr-3 font-medium">Projected PR</th>
                  <th scope="col" className="py-1 pr-1.5 sm:pr-3 font-medium">{meta.cycle} PR</th>
                  <th scope="col" className="max-sm:hidden py-1 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {reporting.map((s) => {
                  const fp = s.final_projection!;
                  return (
                    <tr key={s.code} className="border-b border-stone-100">
                      <th scope="row" className="py-1 pr-1.5 sm:pr-3 font-medium text-stone-800 text-left">
                        {s.name}
                        {s.status !== 'certified' && (
                          <span className="sm:hidden block font-normal text-stone-500">{s.status}</span>
                        )}
                      </th>
                      <td className="py-1 pr-1.5 sm:pr-3">{(fp.d_share * 100).toFixed(1)}%</td>
                      <td className="py-1 pr-1.5 sm:pr-3">{(s.two_party_share!.d_share * 100).toFixed(1)}%</td>
                      <td className="py-1 pr-1.5 sm:pr-3 whitespace-nowrap">D {fp.d_seats} / R {fp.r_seats}</td>
                      <td className="py-1 pr-1.5 sm:pr-3 whitespace-nowrap">D {s.under_pr!.d_seats} / R {s.under_pr!.r_seats}</td>
                      <td className="max-sm:hidden py-1 text-stone-500">
                        {s.status}
                        {/* NBC's figure tops out near 100% long before certification. */}
                        {s.reporting_pct != null && s.reporting_pct < 99 && s.status !== 'certified' ? ` · ${s.reporting_pct}% in` : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollArea>
        </details>
      )}

      <p className="mt-3 text-xs text-stone-500">
        The final projection has not changed since it was published, before any votes were counted.
        To explore it on the map, open the{' '}
        <Link to="/sandbox" className="underline hover:text-brand-navy">Sandbox</Link>, which starts
        at the final polling average. Shares are of the two-party House vote. In {meta.cycle}{' '}
        races without both a Democrat and a Republican, only the votes cast are counted.
      </p>
    </section>
  );
}
