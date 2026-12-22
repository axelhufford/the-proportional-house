import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Past shares as the state panel prints them, against the baseline files they come from. */
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const retros = read('public/data/retrospectives.json');
const pct = (share: number) => (share * 100).toFixed(1);

it.each(Object.keys(retros.cycles))('%s shares print as in the baseline and add up to 100%', (year) => {
  const baseline = new Map<string, { d_share: number; r_share: number }>(
    read(`data-pipeline/baseline/house_${year}.json`).states.map((s: any) => [
      s.code,
      s.two_party_share ?? s.two_party_share_2024,
    ]),
  );
  for (const s of retros.cycles[year].states) {
    const { d_share, r_share } = s.two_party_share;
    expect(Number(pct(d_share)) + Number(pct(r_share)), s.code).toBeCloseTo(100, 5);
    // Vermont's 2024 vote is corrected on purpose; see src/lib/houseVote2024.ts.
    if (year === '2024' && s.code === 'VT') continue;
    expect([pct(d_share), pct(r_share)], s.code).toEqual([
      pct(baseline.get(s.code)!.d_share),
      pct(baseline.get(s.code)!.r_share),
    ]);
  }
});
