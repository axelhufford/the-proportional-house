import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildNationalCardSvg, buildNationalTweetIntent, downloadNationalCard } from './shareNational';
import type { ProjectionMeta, ViewMode } from './types';

const META: ProjectionMeta = {
  generated_at: '',
  data_source: 'test',
  method: 'sainte-lague',
  generic_ballot_margin: -3.4,
  baseline_2024_margin: -2.5,
  swing: -0.9,
};

function params(viewMode: ViewMode, pr: number, elected: number, extra: { margin?: number; retroYear?: number } = {}) {
  return {
    viewMode,
    retroYear: extra.retroYear,
    meta: { ...META, generic_ballot_margin: extra.margin ?? META.generic_ballot_margin },
    national: {
      seats: 435,
      projected: { d_seats: pr, r_seats: 435 - pr },
      actual: { d_seats: elected, r_seats: 435 - elected },
    },
  };
}

const tweet = (...args: Parameters<typeof params>) =>
  new URL(buildNationalTweetIntent(params(...args))).searchParams.get('text');

describe('buildNationalTweetIntent', () => {
  it('counts one seat as one seat', () => {
    expect(tweet('retrospective', 223, 222, { retroYear: 2020 })).toBe(
      'In 2020, a proportional U.S. House would have given Democrats 1 more seat than they won: D 223 / R 212, instead of D 222 / R 213.',
    );
  });

  it('puts the gaining party first and calls the Sandbox a what-if', () => {
    expect(tweet('sandbox', 210, 215)).toBe(
      'A what-if: with the national House vote at R+3.4, proportional representation would produce a House of D 210 / R 225 (+5 R / −5 D vs. the 2024 result).',
    );
  });

  it('reads naturally at a tie', () => {
    expect(tweet('sandbox', 215, 215, { margin: 0 })).toContain('with the national House vote tied');
  });
});

describe('buildNationalCardSvg', () => {
  it('is well-formed, sized, and labels past votes as votes', () => {
    const svg = buildNationalCardSvg(params('retrospective', 214, 194, { retroYear: 2016 }));
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.documentElement.getAttribute('width')).toBe('1200');
    expect(svg).toContain('AS ELECTED 2016');
    expect(svg).toContain('UNDER PR · 2016 VOTE');
    expect(svg).not.toMatch(/PROJECTED/);
  });

  it('marks a Sandbox card as hypothetical', () => {
    expect(buildNationalCardSvg(params('sandbox', 210, 215))).toContain('hypothetical');
  });
});

describe('downloadNationalCard', () => {
  afterEach(() => vi.unstubAllGlobals());

  // The site's Content-Security-Policy allows image sources 'self' and data:.
  it('loads the card from a data: URL and rejects when it cannot be drawn', async () => {
    const sources: string[] = [];
    class FakeImage {
      onerror: (() => void) | null = null;
      set src(value: string) {
        sources.push(value);
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', FakeImage);
    await expect(downloadNationalCard(params('sandbox', 210, 215))).rejects.toThrow();
    expect(sources[0]).toMatch(/^data:image\/svg\+xml/);
  });
});
