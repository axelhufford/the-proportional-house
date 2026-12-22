import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Topology } from 'topojson-specification';
import { PRESET_MINORS } from '../lib/parties';
import { buildSandboxPayload } from '../lib/sandboxSwing';
import type { ProjectionPayload, StateProjection } from '../lib/types';
import { USMap } from './Map';
import { MapLegend } from './MapLegend';

function state(fips: string, code: string, name: string, seats: number, d: number): StateProjection {
  return {
    fips, code, name, seats,
    actual: { d_seats: seats, r_seats: 0 },
    baseline_2024: { d_share: d, r_share: 1 - d },
    projected: { d_share: d, r_share: 1 - d, d_seats: Math.round(seats * d), r_seats: seats - Math.round(seats * d) },
  };
}

// Vermont is too small for a 15% party to win a seat; Texas is not.
const STATES = [state('48', 'TX', 'Texas', 38, 0.4), state('50', 'VT', 'Vermont', 1, 0.7)];
const PAYLOAD: ProjectionPayload = {
  meta: { generated_at: '', data_source: '', method: '', generic_ballot_margin: 0, baseline_2024_margin: 0, swing: 0 },
  national: { seats: 39, projected: { d_seats: 16, r_seats: 23 }, actual: { d_seats: 39, r_seats: 0 } },
  states: STATES,
};
const TOPOLOGY = {
  type: 'Topology',
  arcs: [
    [[-100, 30], [-100, 34], [-96, 34], [-96, 30], [-100, 30]],
    [[-73, 43], [-73, 45], [-72, 45], [-72, 43], [-73, 43]],
  ],
  objects: {
    states: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: '48', arcs: [[0]] },
        { type: 'Polygon', id: '50', arcs: [[1]] },
      ],
    },
  },
} as unknown as Topology;

const sandboxPayload = buildSandboxPayload(PAYLOAD, [{ party: PRESET_MINORS.PROG, national_share: 0.15 }], 0.05);
const base = { topology: TOPOLOGY, states: STATES, selectedFips: null };

/** The rendered markup as a detached element. */
function render(element: ReactElement): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = renderToStaticMarkup(element);
  return root;
}
const labels = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll(selector)].map((el) => el.getAttribute('aria-label') ?? '');

describe('USMap', () => {
  it('uses one color scheme, the legend’s, when an extra party is on', () => {
    const root = render(
      <USMap {...base} colorMode="distortion" onSelect={() => {}} sandboxPayload={sandboxPayload} />,
    );
    const fills = [...root.querySelectorAll('path:not([role])')].map((p) => p.getAttribute('fill'));
    // Texas: striped, over the leading party's red. Vermont: solid D blue.
    expect(fills).toEqual(['url(#stripe-b2182b-059669)', '#2166ac']);
    expect(labels(root, 'path[role=button]')[0]).toMatch(/^Texas.*Progressive Left/);
  });

  it('has no dead buttons when nothing can be selected', () => {
    const root = render(<USMap {...base} colorMode="balance" smallStateButtons />);
    expect(root.querySelectorAll('[role=button], button, [tabindex]')).toHaveLength(0);
    expect(labels(root, 'svg[role=img]')[0]).toContain('map of each state’s House delegation');
  });

  it('offers buttons for the small states on phones', () => {
    const root = render(<USMap {...base} colorMode="balance" onSelect={() => {}} smallStateButtons />);
    expect(labels(root, 'button')).toEqual([expect.stringMatching(/^VT, Vermont, 1 seat:/)]);
  });
});

describe('MapLegend', () => {
  it('describes parties and stripes with extra parties, and the scenario’s method without', () => {
    const extra = render(<MapLegend mode="distortion" sandboxPayload={sandboxPayload} />).textContent;
    expect(extra).toContain('Progressive Left (PROG)');
    expect(extra).toContain('Stripes');
    const mmd = buildSandboxPayload(PAYLOAD, [], 0, 'MMD-3', 435, { mmdMagnitude: 4 });
    const scale = render(<MapLegend mode="distortion" sandboxPayload={mmd} />).textContent;
    expect(scale).toContain('MMD-4 shifts toward\u00a0D');
    expect(scale).toContain('elected in 2024');
  });
});
