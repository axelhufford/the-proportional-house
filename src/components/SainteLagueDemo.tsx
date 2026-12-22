import { useMemo, useState } from 'react';
import { ScrollArea } from './ScrollArea';
import { allocate, quotientTable } from '../lib/allocation';
import { fmtSigned, formatSeatPct, seatCount } from '../lib/format';
import { lastSeatTie } from '../lib/lastSeatTie';

/** More than any state holds today; the table draws a row per seat. */
export const MAX_SEATS = 60;
const MAX_VOTES = 1_000_000_000;

const PRESETS = [
  { label: 'Texas 2024 (38 seats)', d: 4310913, r: 6234918, seats: 38 },
  { label: 'New York 2024 (26 seats)', d: 4330117, r: 3039739, seats: 26 },
  { label: '60/40 (5 seats)', d: 600, r: 400, seats: 5 },
  { label: 'Exact tie: 55/45 (10 seats)', d: 550, r: 450, seats: 10 },
];

/**
 * What was typed, as a number the allocator accepts: blank, unfinished or
 * negative input counts as 0, and the maximum caps the rest.
 */
function toCount(text: string, max: number): number {
  const n = Number(text);
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
}

export function SainteLagueDemo() {
  // The fields hold text, not numbers, so they can be emptied and retyped.
  const [seatsText, setSeatsText] = useState('5');
  const [dText, setDText] = useState('600');
  const [rText, setRText] = useState('400');

  const seats = Math.floor(toCount(seatsText, MAX_SEATS));
  const d = toCount(dText, MAX_VOTES);
  const r = toCount(rText, MAX_VOTES);

  const { allocation, rows, tie } = useMemo(() => {
    const input = { seats, d_votes: d, r_votes: r };
    return {
      allocation: allocate(input, 'sainte-lague'),
      rows: quotientTable(input, 'sainte-lague'),
      tie: lastSeatTie(seats, d, r),
    };
  }, [seats, d, r]);

  const total = d + r;
  const dShare = total > 0 ? (d / total) * 100 : 0;
  const rShare = total > 0 ? (r / total) * 100 : 0;

  return (
    <div className="border border-stone-200 rounded-lg bg-white p-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <DemoInput label="D votes" text={dText} value={d} onChange={setDText} max={MAX_VOTES} />
        <DemoInput label="R votes" text={rText} value={r} onChange={setRText} max={MAX_VOTES} />
        <DemoInput
          label={`Seats (up to ${MAX_SEATS})`}
          text={seatsText}
          value={seats}
          onChange={setSeatsText}
          max={MAX_SEATS}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-stone-500 uppercase tracking-wider">Examples:</span>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setDText(String(p.d));
              setRText(String(p.r));
              setSeatsText(String(p.seats));
            }}
            className="px-2 py-1 rounded border border-stone-300 hover:bg-stone-100 text-stone-700"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
        <Stat
          label="Two-party share"
          value={
            total > 0 ? (
              <span className="whitespace-nowrap">
                D {dShare.toFixed(1)}% / R {rShare.toFixed(1)}%
              </span>
            ) : (
              '—'
            )
          }
        />
        <Stat
          label="Seats won"
          value={
            <span className="whitespace-nowrap">
              <span className="text-dem font-semibold">
                D {allocation.d_seats}{' '}
                <span className="text-xs font-normal text-stone-500 tabular-nums">
                  {total > 0 && formatSeatPct(allocation.d_seats, seats)}
                </span>
              </span>
              <span className="text-stone-500"> / </span>
              <span className="text-rep font-semibold">
                R {allocation.r_seats}{' '}
                <span className="text-xs font-normal text-stone-500 tabular-nums">
                  {total > 0 && formatSeatPct(allocation.r_seats, seats)}
                </span>
              </span>
            </span>
          }
        />
        <Stat
          label="Compared with exact share"
          value={
            <span className="tabular-nums">
              {total > 0 && seats > 0
                ? driftNote(allocation.d_seats - (dShare / 100) * seats)
                : '—'}
            </span>
          }
        />
      </div>

      {total <= 0 && (
        <p className="mt-4 text-sm text-stone-600">Enter votes for at least one party.</p>
      )}
      {tie && (
        <p className="mt-4 text-sm text-stone-700 rounded bg-stone-50 border border-stone-200 px-3 py-2">
          <strong>Exact tie for the last seat.</strong> D votes ÷ {tie.d_divisor} and R votes ÷{' '}
          {tie.r_divisor} are both {fmtQuotient(tie.quotient)}, and only one can win.{' '}
          {d === r
            ? 'The parties have the same number of votes, so the calculator gives the seat to D, which it lists first.'
            : `The calculator gives the seat to ${tie.winner}, the party with more votes.`}
        </p>
      )}

      {rows.length > 0 && total > 0 && (
        <div className="mt-5">
          <ScrollArea label="Votes divided by each divisor">
          <table className="w-full text-xs tabular-nums">
            <caption className="sr-only">Votes divided by each divisor, with the winning results marked</caption>
            <thead className="text-stone-500 text-left">
              <tr>
                <th scope="col" className="py-1 pr-3">Divide by</th>
                <th scope="col" className="py-1 pr-3 text-dem">D result</th>
                <th scope="col" className="py-1 pr-3 text-rep">R result</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.divisor} className="border-t border-stone-100">
                  <th scope="row" className="py-1 pr-3 text-left font-normal text-stone-500">{row.divisor}</th>
                  <td className={`py-1 pr-3 ${row.d_wins ? 'font-semibold text-dem' : 'text-stone-500'}`}>
                    {fmtQuotient(row.d_quotient)}
                    {row.d_wins && ' ✓'}
                  </td>
                  <td className={`py-1 pr-3 ${row.r_wins ? 'font-semibold text-rep' : 'text-stone-500'}`}>
                    {fmtQuotient(row.r_quotient)}
                    {row.r_wins && ' ✓'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </ScrollArea>
          <p className="mt-2 text-xs text-stone-500">
            Each party’s votes are divided by 1, 3, 5 and so on.{' '}
            {seats === 1
              ? 'The largest result wins the seat'
              : `The ${seats} largest results win the ${seatCount(seats)}`}{' '}
            (marked ✓). If two results are equal, the one from the party with more votes comes first.
          </p>
        </div>
      )}
    </div>
  );
}

function DemoInput({
  label,
  text,
  value,
  onChange,
  max,
}: {
  label: string;
  text: string;
  /** The number in use, which replaces the typed text when the field is left. */
  value: number;
  onChange: (text: string) => void;
  max: number;
}) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-wider text-stone-500 font-medium">{label}</span>
      <input
        type="number"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => onChange(String(value))}
        min={0}
        max={max}
        className="mt-1 block w-full rounded border border-stone-300 px-2 py-1 text-sm tabular-nums focus:outline-none focus:border-brand-navy focus:ring-1 focus:ring-brand-navy"
      />
    </label>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-stone-500 font-medium">{label}</div>
      <div className="mt-1 text-base">{value}</div>
    </div>
  );
}

function fmtQuotient(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** D's seats minus its exact share of them, e.g. "−0.28 D seats". */
function driftNote(drift: number): string {
  if (Math.abs(drift) < 0.005) return 'exactly proportional';
  return `${fmtSigned(drift, 2)} D seats`;
}
