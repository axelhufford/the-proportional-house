import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PollTooltipCard } from './PollingTrendChart';

type Point = Parameters<typeof PollTooltipCard>[0]['point'];
const card = (p: Partial<Point>) =>
  renderToStaticMarkup(
    <PollTooltipCard
      point={{ id: 0, ts: Date.parse('2026-10-30'), margin: 5.3, smoothed: null, pollster: 'A Pollster', sample_size: 3566, population: 'A', date: '2026-10-30', ...p }}
    />,
  );

describe('PollTooltipCard', () => {
  it('names who was polled', () => {
    expect(card({})).toContain('Oct 30 · 3,566 adults');
  });

  it('survives a poll with no published sample size', () => {
    // Nine shipped polls have none; pointing at one used to take the page down.
    expect(card({ sample_size: null, population: 'LV' })).toContain('likely voters, sample size not given');
  });

  it('renders every shipped poll', () => {
    const { polls } = JSON.parse(readFileSync('public/data/polling_trend.json', 'utf8')) as { polls: Partial<Point>[] };
    for (const p of polls) expect(card(p)).toContain(p.pollster!.replace(/&/g, '&amp;').slice(0, 5));
  });
});
