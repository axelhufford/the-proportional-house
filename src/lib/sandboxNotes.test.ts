import { expect, it } from 'vitest';
import { METHOD_DESCRIPTIONS, resolveEffectiveMethod } from './methods';
import { methodNote } from './sandboxNotes';

it('describes the slider value, not the preset it started from', () => {
  expect(methodNote(resolveEffectiveMethod('MMD-3', 7))).toContain('up to 7 seats');
  const mmp = methodNote(resolveEffectiveMethod('MMP-50', null, 0.3));
  expect(mmp).toContain('30% of the seats from single-member districts, 70%');
  expect(mmp).toContain('2024 delegation');
  expect(methodNote(resolveEffectiveMethod('MMD-3'))).toBe(METHOD_DESCRIPTIONS['MMD-3']);
});
