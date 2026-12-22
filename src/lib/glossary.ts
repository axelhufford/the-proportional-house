/**
 * Single source of truth for the plain-language glossary surfaced by the
 * <Term> component. Each entry is a short definition shown inline at
 * the point of use, with an `anchor` that deep-links into the matching
 * Methodology section (ScrollManager handles the hash scroll).
 *
 * Method definitions reuse METHOD_DESCRIPTIONS from ./methods so the tooltip
 * and the Sandbox/comparison-table copy never diverge.
 */
import { METHOD_DESCRIPTIONS } from './methods';

export interface GlossaryEntry {
  /** Canonical display name — used when <Term> is given no children. */
  term: string;
  /** Plain-language definition of one to three sentences, shown in the tooltip. */
  short: string;
  /** Methodology section id for the "Learn more →" deep link. */
  anchor?: string;
}

export type GlossarySlug =
  | 'pure-pr'
  | 'sainte-lague'
  | 'dhondt'
  | 'hamilton'
  | 'mmd'
  | 'mmp'
  | 'generic-ballot'
  | 'swing'
  | 'baseline-2024'
  | 'elasticity'
  | 'threshold'
  | 'house-size'
  | 'polling-error';

export const GLOSSARY: Record<GlossarySlug, GlossaryEntry> = {
  'pure-pr': {
    term: 'Pure PR',
    short: METHOD_DESCRIPTIONS.PR,
    anchor: 'sainte-lague',
  },
  'sainte-lague': {
    term: 'Sainte-Laguë',
    short:
      'A formula for turning votes into whole seats. Each party’s votes are divided by 1, 3, 5 and so on, and the largest results win the seats. It favors neither large nor small parties.',
    anchor: 'sainte-lague',
  },
  dhondt: {
    term: 'D’Hondt',
    short: METHOD_DESCRIPTIONS['PR-DH'],
    anchor: 'methods',
  },
  hamilton: {
    term: 'Hamilton',
    short: METHOD_DESCRIPTIONS['PR-HAM'],
    anchor: 'methods',
  },
  mmd: {
    term: 'MMD',
    short:
      'Multi-member districts: each state is split into districts of several seats, such as 3 or 5, and seats are shared proportionally within each. Less proportional than statewide PR.',
    anchor: 'methods',
  },
  mmp: {
    term: 'MMP',
    short:
      'Mixed-member proportional: some seats come from single-member districts and the rest from party lists that bring each party toward its share of the vote. Germany and New Zealand use versions of it.',
    anchor: 'methods',
  },
  'generic-ballot': {
    term: 'generic ballot',
    short:
      'A national poll question: which party’s House candidate would you vote for?',
    anchor: 'the-math',
  },
  swing: {
    term: 'swing',
    short:
      'The change in the national margin since the 2024 House vote, in percentage points. It is applied to each state, adjusted for how much that state tends to move.',
    anchor: 'the-math',
  },
  'baseline-2024': {
    term: '2024 baseline',
    short:
      'The national House vote in 2024, which the swing is measured from. In each state the swing is added to that state’s 2024 House vote; in four districts the presidential vote is used instead.',
    anchor: 'the-math',
  },
  elasticity: {
    term: 'elasticity',
    short:
      'How much a state moves when the nation moves. Above 1, it moves more than the nation; below 1, less.',
    anchor: 'the-math',
  },
  threshold: {
    term: 'threshold',
    short:
      'The smallest share of a state’s vote that can win a party seats there, such as 5%. Votes for parties below it are set aside before the seats are divided.',
    anchor: 'sandbox-view',
  },
  'house-size': {
    term: 'House size',
    short:
      'How many seats the House has in total. Fixed at 435 by a 1929 law. The Sandbox also offers the Wyoming Rule (573) and the cube root rule (692).',
    anchor: 'house-size',
  },
  'polling-error': {
    term: 'Polling error',
    short:
      'How far final generic-ballot averages typically missed the House vote from 2016 to 2024. The projection is also run with the margin moved by that much each way. This is a range, not a probability.',
    anchor: 'polling-uncertainty',
  },
};
