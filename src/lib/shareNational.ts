import { projectionCopy } from './election';
import { variantText } from './ballotVariant';
import { fmtMargin, fmtSigned, seatCount } from './format';
import type { NationalTotals, ProjectionMeta, ViewMode } from './types';

const LOGOMARK_SVG = `<g transform="translate(60, 95) scale(1.8)">
  <path d="M 100,10 L 103.5,32 L 96.5,32 Z" fill="#1F2E4D"/>
  <rect x="91" y="32" width="18" height="5" fill="#1F2E4D"/>
  <rect x="86" y="37" width="28" height="11" fill="#1F2E4D"/>
  <path d="M 50,132 C 50,82 72,55 100,55 C 128,55 150,82 150,132 Z" fill="#1F2E4D"/>
  <rect x="35" y="132" width="130" height="6" fill="#1F2E4D"/>
  <rect x="25" y="138" width="150" height="8" fill="#1F2E4D"/>
  <rect x="31" y="184" width="8" height="10" fill="#A04848"/>
  <rect x="44" y="181" width="8" height="13" fill="#974856"/>
  <rect x="57" y="178" width="8" height="16" fill="#8E4763"/>
  <rect x="70" y="174" width="8" height="20" fill="#844871"/>
  <rect x="83" y="171" width="8" height="23" fill="#774A80"/>
  <rect x="96" y="168" width="8" height="26" fill="#6B4C8E"/>
  <rect x="109" y="165" width="8" height="29" fill="#5F4F93"/>
  <rect x="122" y="162" width="8" height="32" fill="#535298"/>
  <rect x="135" y="158" width="8" height="36" fill="#475597"/>
  <rect x="148" y="155" width="8" height="39" fill="#3B5892"/>
  <rect x="161" y="152" width="8" height="42" fill="#2F5B8C"/>
  <rect x="20" y="194" width="160" height="6" fill="#1F2E4D"/>
</g>`;

export interface NationalShareParams {
  national: NationalTotals;
  meta: ProjectionMeta;
  viewMode: ViewMode;
  /** Selected cycle in the Retrospective view (labels + deep link). */
  retroYear?: number;
}

/** "+10 R / −10 D": the party that gains comes first. '' when nothing shifts. */
function shiftSplit(dGain: number): string {
  if (dGain === 0) return '';
  const n = Math.abs(dGain);
  return dGain > 0 ? `${fmtSigned(n)} D / ${fmtSigned(-n)} R` : `${fmtSigned(n)} R / ${fmtSigned(-n)} D`;
}

const splitText = (s: { d_seats: number; r_seats: number }) => `D ${s.d_seats} / R ${s.r_seats}`;

const SANS = "'Inter',system-ui,-apple-system,sans-serif";
const SERIF = "'Source Serif 4',Georgia,'Times New Roman',serif";

/**
 * The 1200x630 card, laid out like the site's own social card (_home_card in
 * data-pipeline/generate_state_og.py): the seat shift, what it is based on,
 * and the two seat splits.
 */
export function buildNationalCardSvg({ national, meta, viewMode, retroYear = 2024 }: NationalShareParams): string {
  const { projected, actual } = national;
  const dGain = projected.d_seats - actual.d_seats;
  const ballot = fmtMargin(meta.generic_ballot_margin);

  let headline = 'No shift';
  let headlineColor = '#5C5C5A';
  if (dGain !== 0) {
    headline = `+${seatCount(Math.abs(dGain))} toward ${dGain > 0 ? 'Democrats' : 'Republicans'}`;
    headlineColor = dGain > 0 ? '#2166ac' : '#b2182b';
  }

  let basis: string;
  let rightLabel = 'PROJECTED UNDER PR';
  if (viewMode === 'retrospective') {
    basis = `${retroYear} House vote under PR`;
    rightLabel = `UNDER PR · ${retroYear} VOTE`;
  } else if (viewMode === 'sandbox') {
    basis = `hypothetical Sandbox scenario: ${ballot === 'Tie' ? 'tied national vote' : `national vote ${ballot}`}`;
    rightLabel = 'UNDER PR · HYPOTHETICAL';
  } else {
    // Name the average when it isn't the default one, so a card showing the
    // likely-voter number can't be mistaken for the headline projection.
    const variant = meta.active_ballot_variant;
    const polls = projectionCopy(meta).frozen ? 'the final polls' : 'today’s polls';
    basis = `under PR in ${polls} (${ballot}${variant ? `, ${variantText(variant).name.toLowerCase()} only` : ''}), compared with 2024`;
  }
  // The left stat column is the 2024 result in Current/Sandbox (the projection
  // baseline, not "today's" House) and that cycle's in a Retrospective.
  const leftLabel = `AS ELECTED ${viewMode === 'retrospective' ? retroYear : 2024}`;

  const column = (x: number, label: string, s: { d_seats: number; r_seats: number }) => `
  <text x="${x}" y="343" font-family="${SANS}" font-size="20" letter-spacing="1" fill="#5C5C5A">${label}</text>
  <text x="${x}" y="393" font-family="${SANS}" font-size="42" font-weight="600"><tspan fill="#2166ac">D ${s.d_seats}</tspan><tspan fill="#5C5C5A" font-weight="400"> / </tspan><tspan fill="#b2182b">R ${s.r_seats}</tspan></text>`;

  // Explicit width and height: Firefox won't draw an SVG image without them.
  // The headline is smaller than the site card's: this one is drawn in whatever
  // serif the reader's device has, and "+31 seats toward Republicans" must fit.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F4EDE0"/>
  ${LOGOMARK_SVG}
  <text x="500" y="150" font-family="${SANS}" font-size="16" letter-spacing="3" fill="#5C5C5A">THE PROPORTIONAL HOUSE</text>
  <text x="500" y="218" font-family="${SERIF}" font-size="42" font-weight="600" fill="${headlineColor}" letter-spacing="-0.01em">${headline}</text>
  <text x="500" y="258" font-family="${SERIF}" font-size="22" font-style="italic" fill="#5C5C5A">${basis}</text>
${column(500, leftLabel, actual)}
${column(820, rightLabel, projected)}

  <text x="500" y="555" font-family="${SERIF}" font-size="20" fill="#1F2E4D">The Proportional House</text>
  <text x="500" y="585" font-family="${SANS}" font-size="18" fill="#5C5C5A">proportionalhouse.org</text>
</svg>`;
}

/**
 * Draw the card and download it as a PNG. Rejects if the browser can't draw
 * or save it, so the caller can tell the reader.
 *
 * The SVG is loaded from a data: URL, not a blob: URL. The site's
 * Content-Security-Policy allows images only from 'self' and data:, so a blob:
 * image is blocked.
 */
export function downloadNationalCard(params: NationalShareParams): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('The card image could not be drawn'));
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1200;
        canvas.height = 630;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas is unavailable');
        ctx.drawImage(img, 0, 0, 1200, 630);
        const link = document.createElement('a');
        link.href = canvas.toDataURL('image/png');
        const suffix =
          params.viewMode === 'retrospective' ? `retrospective-${params.retroYear ?? 2024}` : params.viewMode;
        link.download = `proportional-house-national-${suffix}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        resolve();
      } catch (e) {
        reject(e);
      }
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildNationalCardSvg(params))}`;
  });
}

export function buildNationalTweetIntent({ national, meta, viewMode, retroYear = 2024 }: NationalShareParams): string {
  const { projected, actual } = national;
  const dGain = projected.d_seats - actual.d_seats;
  const absGain = Math.abs(dGain);
  const ballot = fmtMargin(meta.generic_ballot_margin);

  // Current/Sandbox compare against the 2024 result; a Retrospective compares
  // the PR allocation to what was actually elected *that* cycle.
  const versus2024 = dGain === 0 ? 'the same split as the 2024 result' : `${shiftSplit(dGain)} vs. the 2024 result`;

  let text: string;
  if (viewMode === 'retrospective') {
    text =
      dGain === 0
        ? `In ${retroYear}, the U.S. House matched what proportional representation of the vote would have produced: ${splitText(projected)}.`
        : `In ${retroYear}, a proportional U.S. House would have given ${dGain > 0 ? 'Democrats' : 'Republicans'} ${absGain} more ${absGain === 1 ? 'seat' : 'seats'} than they won: ${splitText(projected)}, instead of ${splitText(actual)}.`;
  } else if (viewMode === 'sandbox') {
    text = `A what-if: ${ballot === 'Tie' ? 'with the national House vote tied' : `with the national House vote at ${ballot}`}, proportional representation would produce a House of ${splitText(projected)} (${versus2024}).`;
  } else {
    const variant = meta.active_ballot_variant;
    const copy = projectionCopy(meta);
    const polling = variant
      ? `${copy.frozen ? 'the final ' : ''}${variant.label.toLowerCase().replace(/ only$/, '')}`
      : copy.pollingPhrase;
    text = `Under proportional representation, ${polling} (${ballot}) would produce a House of ${splitText(projected)} (${versus2024}).`;
  }

  const SITE = 'https://proportionalhouse.org';
  let deepLink: string;
  if (viewMode === 'retrospective') {
    deepLink = retroYear === 2024 ? `${SITE}/retrospective` : `${SITE}/retrospective?year=${retroYear}`;
  } else if (viewMode === 'sandbox') {
    deepLink = `${SITE}/sandbox?ballot=${meta.generic_ballot_margin.toFixed(1)}`;
  } else {
    // Carry the selected average so the link lands on the numbers being shared.
    const variant = meta.active_ballot_variant;
    deepLink = variant ? `${SITE}/?avg=${variant.id}` : SITE;
  }

  return (
    'https://twitter.com/intent/tweet?text=' +
    encodeURIComponent(text) +
    '&url=' +
    encodeURIComponent(deepLink)
  );
}
