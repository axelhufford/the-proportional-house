/** The one-line note under the Sandbox's method buttons. */
import { METHOD_DESCRIPTIONS, type EffectiveMethod } from './methods';

/**
 * Describes the method actually applied: the preset's own description, or one
 * built from the slider when it is off a preset (7-seat districts, 30% MMP).
 */
export function methodNote(effective: EffectiveMethod): string {
  let note: string;
  if (effective.canonicalKey) {
    note = METHOD_DESCRIPTIONS[effective.canonicalKey];
  } else if (effective.family === 'MMD') {
    note = `Multi-member districts: each state is split into districts of up to ${effective.size} seats, with PR inside each.`;
  } else {
    const pct = Math.round((effective.smdShare ?? 0.5) * 100);
    note = `Mixed-member proportional: ${pct}% of the seats from single-member districts, ${100 - pct}% from party lists that bring each party toward its share of the vote.`;
  }
  return effective.family === 'MMP'
    ? `${note} The single-member seats follow each state’s 2024 delegation.`
    : note;
}
