/**
 * The source credit at the foot of each embed. Embeds sit in other people's
 * articles, so each view names only the sources its own numbers come from.
 */
export type EmbedSourceView =
  /** The projection, or a Sandbox scenario at its polling average: 2024 votes plus polls. */
  | { view: 'projection' }
  /** A Sandbox scenario at a margin the embed's address sets: no polls in it. */
  | { view: 'hypothetical' }
  /** Election results; `certified` once every state shown has certified. */
  | { view: 'results'; certified: boolean; states: 'one' | 'all' }
  | { view: 'retrospective'; year: number };

export function embedSourceLine(v: EmbedSourceView): string {
  if (v.view === 'retrospective') {
    // Same split as retrospectives.json's meta.sources.
    return v.year === 2024 ? 'Source: U.S. House Clerk' : 'Source: MIT Election Data and Science Lab';
  }
  if (v.view === 'hypothetical') return 'Source: U.S. House Clerk';
  if (v.view === 'results') {
    if (v.certified) return 'Source: official state results';
    return v.states === 'one'
      ? 'Source: Associated Press count as published by NBC News'
      : 'Sources: official state results; Associated Press count as published by NBC News where a state has not certified';
  }
  return 'Sources: U.S. House Clerk, Silver Bulletin polls';
}
