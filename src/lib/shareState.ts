/**
 * The post and link behind a state panel's "Share on X" button. Built from the
 * numbers the panel shows, naming the election or scenario they belong to, and
 * linking back to that same view.
 */
import { isMinorParty } from './colors';
import { isFrozen } from './election';
import { fmtMargin } from './format';
import { DEFAULT_HOUSE_SIZE } from './sandboxSwing';
import type { SandboxStateProjection } from './sandboxTypes';
import type { ProjectionMeta, SeatSplit, StateProjection, ViewMode } from './types';

export interface StateShareParams {
  state: StateProjection;
  meta: ProjectionMeta;
  viewMode: ViewMode;
  retroYear: number;
  sandboxState?: SandboxStateProjection | null;
  /** Short label of the active method, e.g. "PR" or "MMD-3". */
  methodLabel: string;
  houseSize: number;
  /** The page's address; the Sandbox keeps its whole scenario there. */
  currentUrl: string;
}

/** The method in words a reader of the post can place without the site. */
function methodInWords(label: string): string {
  if (label.startsWith('MMD')) return `multi-member districts (${label})`;
  if (label.startsWith('MMP')) return `mixed-member proportional voting (${label})`;
  return label.replace(/^PR/, 'proportional representation');
}

const split = (s: SeatSplit) => `D ${s.d_seats} / R ${s.r_seats}`;

export function stateShare(p: StateShareParams): { text: string; url: string } {
  const { state, meta, viewMode, retroYear, sandboxState } = p;
  const { origin } = new URL(p.currentUrl);
  const { name, actual, projected, result } = state;
  const statePage = `${origin}/state/${state.code.toLowerCase()}`;

  if (viewMode === 'sandbox' && sandboxState) {
    const margin = fmtMargin(meta.generic_ballot_margin);
    const minors = sandboxState.parties.filter((x) => isMinorParty(x.party.id));
    const scenario = new Intl.ListFormat('en-US').format([
      margin === 'Tie' ? 'a tied national House vote' : `${margin.startsWith('R') ? 'an' : 'a'} ${margin} national House vote`,
      ...(p.houseSize === DEFAULT_HOUSE_SIZE ? [] : [`a ${p.houseSize}-seat House`]),
      ...minors.map((x) => `votes for ${x.party.label}`),
    ]);
    const won = sandboxState.parties.filter((x) => x.seats > 0);
    const seats = won.some((x) => isMinorParty(x.party.id))
      ? won.map((x) => `${isMinorParty(x.party.id) ? x.party.label : x.party.id} ${x.seats}`).join(' · ')
      : split({ d_seats: sandboxState.parties[0]?.seats ?? 0, r_seats: sandboxState.parties[1]?.seats ?? 0 });
    // The 2024 delegation is only a like-for-like comparison at the same size.
    const versus = sandboxState.total_seats === state.seats ? `, compared with ${split(actual)} elected in 2024` : '';
    return {
      text: `A hypothetical: with ${scenario}, ${methodInWords(p.methodLabel)} would give ${name} ${seats}${versus}:`,
      url: p.currentUrl,
    };
  }

  if (viewMode === 'retrospective') {
    return {
      text: `In ${retroYear}, ${name} elected ${split(actual)}. Under proportional representation, the same votes would have given ${split(projected)}:`,
      url: `${origin}/retrospective?year=${retroYear}&state=${state.code}`,
    };
  }

  if (result && result.status !== 'pending') {
    const cycle = meta.election?.cycle ?? 2026;
    const { uncalled_seats, other_seats } = result.as_elected;
    const under = `Under proportional representation, the ${uncalled_seats ? 'votes counted so far' : 'same votes'} would give ${split(projected)}:`;
    return {
      text: uncalled_seats
        ? `${name}, ${cycle} election. ${under}`
        : `In ${cycle}, ${name} elected ${split(actual)}${other_seats ? ` · ${other_seats} other` : ''}. ${under}`,
      url: statePage,
    };
  }

  return {
    text:
      `The ${isFrozen(meta) ? 'final' : 'current'} projection for ${meta.election?.cycle ?? 2026}: under proportional representation, ` +
      `${name} would elect ${split(projected)}${result ? '' : `, compared with ${split(actual)} in 2024`}:`,
    url: statePage,
  };
}
