import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PARTY_D, PARTY_R } from '../lib/parties';
import { seatCount } from '../lib/format';
import { checkedLabel, fmtUpdated, resultsStatusLabel } from '../lib/results';
import type { ResultsPayload } from '../lib/types';
import { CalledCount } from './CalledCount';
import { Hemicycle } from './Hemicycle';
import { PrExplainer } from './PrExplainer';

/** Seats not yet allocated: races uncalled, or states with no votes counted. */
export const PENDING_COLOR = '#d6d3d1';
const OTHER_COLOR = '#78716c';

interface Props {
  results: ResultsPayload;
}

/**
 * The homepage hero once election results are in — the counterpart of
 * HomeHero's projection. The headline comparison (PR of the vote vs. the seats
 * voters elected) is only stated once every race is called and every state has
 * votes counted; before that the hero says what is known so far, and what
 * isn't, rather than a gap between two incomplete numbers.
 */
export function ResultsHero({ results }: Props) {
  const { meta, national } = results;
  const cycle = meta.cycle;
  const status = resultsStatusLabel(results);
  const pr = national.under_pr;
  const el = national.as_elected;
  const complete = meta.all_called && pr.pending_seats === 0;
  const dGain = pr.d_seats - el.d_seats;
  const absGain = Math.abs(dGain);
  const towardColor = dGain > 0 ? 'text-dem' : dGain < 0 ? 'text-rep' : 'text-stone-700';
  // Named once it is the only state left to certify.
  const uncertified = results.states.filter((s) => s.status !== 'certified');
  const lastState = uncertified.length === 1 ? uncertified[0].name : null;
  const reporting = results.states.filter((s) => s.under_pr !== null).length;

  // The seat chart shows either the House under PR of the vote or the House as
  // elected, with any uncalled races gray.
  const [chart, setChart] = useState<'pr' | 'elected'>('pr');
  const hemiParties =
    chart === 'pr'
      ? [
          { id: 'D', color: PARTY_D.color, seats: pr.d_seats },
          { id: 'R', color: PARTY_R.color, seats: pr.r_seats },
          ...(pr.pending_seats ? [{ id: 'pending', color: PENDING_COLOR, seats: pr.pending_seats }] : []),
        ]
      : [
          { id: 'D', color: PARTY_D.color, seats: el.d_seats },
          ...(el.other_seats ? [{ id: 'O', color: OTHER_COLOR, seats: el.other_seats }] : []),
          // Uncalled in the middle, as on election-night seat charts.
          ...(el.uncalled_seats ? [{ id: 'uncalled', color: PENDING_COLOR, seats: el.uncalled_seats }] : []),
          { id: 'R', color: PARTY_R.color, seats: el.r_seats },
        ];
  const hemiAria =
    chart === 'pr'
      ? `${cycle} U.S. House under proportional representation of the vote${complete ? '' : ' counted so far'}: ` +
        `D ${pr.d_seats}, R ${pr.r_seats}` +
        (pr.pending_seats ? `, ${pr.pending_seats} seats in states not yet reporting` : '') +
        '.'
      : `${cycle} U.S. House as elected${meta.all_called ? '' : ' so far'}: D ${el.d_seats}, R ${el.r_seats}` +
        (el.other_seats ? `, ${el.other_seats} other` : '') +
        (el.uncalled_seats ? `, ${el.uncalled_seats} races not yet called` : '') +
        '.';

  return (
    <section className="max-w-6xl mx-auto w-full px-6 pt-4 sm:pt-6">
      <p className="text-xs uppercase tracking-wider text-stone-500 font-medium">
        {cycle} election results · {status}
        {meta.as_of && !meta.all_certified && (
          <> · <span className="sm:whitespace-nowrap">as of <span className="whitespace-nowrap">{fmtUpdated(meta)}</span></span></>
        )}
        {!meta.all_certified && checkedLabel(meta) && (
          <> · <span className="whitespace-nowrap">{checkedLabel(meta)}</span></>
        )}
      </p>
      <h1 className="mt-1 font-serif text-4xl sm:text-6xl font-medium text-brand-navy tracking-tight leading-[1.03]">
        The U.S. House under proportional representation
      </h1>

      <div className="mt-4 sm:mt-6 lg:grid lg:grid-cols-2 lg:gap-10 lg:items-center">
        <div>
          {complete ? (
            <>
              <div className="flex items-end gap-3">
                <span
                  className={`font-serif font-semibold tabular-nums leading-[0.85] text-6xl sm:text-7xl ${
                    dGain === 0 ? 'text-stone-500' : towardColor
                  }`}
                >
                  {absGain}
                </span>
                <span className="pb-1.5 text-sm sm:text-base font-medium leading-snug">
                  {dGain === 0 ? (
                    <span className="text-stone-600">seats: no net shift under PR</span>
                  ) : (
                    <>
                      <span className="text-stone-700">{absGain === 1 ? 'seat' : 'seats'}</span>{' '}
                      <span className={towardColor}>
                        toward {dGain > 0 ? 'Democrats' : 'Republicans'}
                      </span>
                    </>
                  )}
                </span>
              </div>
              <p className="mt-2 text-[11px] uppercase tracking-wide text-stone-500">
                Difference under proportional representation, {cycle} votes
              </p>
              <p className="mt-4 text-base sm:text-lg text-stone-800 leading-relaxed">
                {dGain === 0 ? (
                  <>
                    In the {cycle} election, the House voters elected had the same party split that
                    proportional representation of their votes would have produced:{' '}
                    <CalledCount seats={pr} />.
                  </>
                ) : (
                  <>
                    In {cycle}, voters elected <CalledCount seats={el} />. If each state had divided its
                    seats in proportion to its House vote, the result would have been{' '}
                    <CalledCount seats={pr} />, a shift of{' '}
                    <strong className={towardColor}>
                      {seatCount(absGain)} toward {dGain > 0 ? 'Democrats' : 'Republicans'}
                    </strong>
                    .
                  </>
                )}
              </p>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                This applies a different system to the votes people cast. Under proportional
                representation, parties, candidates and voters might have acted differently.
              </p>
              {!meta.all_certified && (
                <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                  Every race is called.{' '}
                  {lastState ? (
                    <>
                      Every state except {lastState} has certified its results. {lastState}’s votes are
                      provisional,
                    </>
                  ) : (
                    <>
                      Vote counts are provisional until each state certifies its results (
                      {meta.status_counts.certified} of 50 have),
                    </>
                  )}{' '}
                  so the seats under proportional representation can still change.
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-base sm:text-lg text-stone-800 leading-relaxed">
                Votes are being counted. Races called so far:{' '}
                <strong className="text-dem">Democrats {el.d_seats}</strong>,{' '}
                <strong className="text-rep">Republicans {el.r_seats}</strong>
                {el.other_seats ? `, other ${el.other_seats}` : ''}, with{' '}
                <strong>{el.uncalled_seats} of 435</strong> not yet called
                {reporting < 50 ? (
                  <>
                    ; <strong>{reporting} of 50</strong> states have votes in
                  </>
                ) : null}
                . Allocated proportionally, the vote counted so far gives{' '}
                <strong><CalledCount seats={pr} /></strong>
                {pr.pending_seats ? `, with ${pr.pending_seats} seats in states not yet reporting` : ''}.
              </p>
              <p className="mt-3 text-sm text-stone-600 leading-relaxed">
                The comparison between proportional representation and the House voters elected waits
                until every race is called. Every number here is provisional: partial counts shift
                as mail and late ballots come in.
              </p>
            </>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
            <a
              href="#projection-scorecard"
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-navy text-white px-4 py-2 hover:bg-brand-navy-mid transition-colors"
            >
              How the final projection compares <span aria-hidden="true">↓</span>
            </a>
            <Link
              to="/methodology#election-day"
              className="text-stone-600 hover:text-brand-navy underline underline-offset-2"
            >
              How the results are sourced
            </Link>
          </div>
        </div>

        <figure className="mt-8 lg:mt-0">
          <div role="group" aria-label="Seat chart" className="mb-3 flex justify-center">
            <div className="inline-flex rounded-full border border-stone-200 bg-white p-0.5 text-xs font-medium">
              {([
                ['pr', 'Under PR'],
                ['elected', meta.all_called ? 'As elected' : 'As elected so far'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={chart === id}
                  onClick={() => setChart(id)}
                  className={`rounded-full px-3 py-1 transition-colors ${
                    chart === id ? 'bg-brand-navy text-white' : 'text-stone-600 hover:text-brand-navy'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <Hemicycle parties={hemiParties} ariaLabel={hemiAria} className="w-full max-w-md mx-auto" />
          <figcaption className="mt-2 flex items-center justify-center gap-x-3 gap-y-1 flex-wrap text-xs text-stone-500">
            {chart === 'pr' ? (
              <>
                <span>
                  {cycle} vote{meta.all_certified ? '' : complete ? ' (provisional)' : ' counted so far'}, under PR
                </span>
                <span aria-hidden="true" className="text-stone-300">·</span>
                <span className="font-semibold">
                  <CalledCount seats={pr} />
                </span>
                {pr.pending_seats > 0 && (
                  <span className="tabular-nums" style={{ color: OTHER_COLOR }}>
                    {pr.pending_seats} not yet reporting
                  </span>
                )}
              </>
            ) : (
              <>
                <span>
                  {meta.all_called ? `${cycle} House as elected` : `${cycle} races called so far`}
                </span>
                <span aria-hidden="true" className="text-stone-300">·</span>
                <span className="font-semibold">
                  <CalledCount seats={el} />
                </span>
              </>
            )}
          </figcaption>
        </figure>
      </div>

      <PrExplainer />
    </section>
  );
}
