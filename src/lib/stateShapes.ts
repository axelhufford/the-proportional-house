import { geoAlbersUsa, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { FeatureCollection, Geometry } from 'geojson';
import type { Topology } from 'topojson-specification';

/** The frame every U.S. map on the site is drawn in. */
export const MAP_W = 975;
export const MAP_H = 610;

export type StateFeature = FeatureCollection<Geometry, { name: string }>['features'][number];

function build(topology: Topology) {
  const collection = feature(topology, topology.objects.states) as unknown as FeatureCollection<
    Geometry,
    { name: string }
  >;
  const projection = geoAlbersUsa().fitSize([MAP_W, MAP_H], collection);
  const pathGen = geoPath(projection);
  const paths = new Map(collection.features.map((f) => [f, pathGen(f) ?? '']));
  return {
    features: collection.features,
    projection,
    /** For anything that isn't one state's outline: bounds, centers, merged states. */
    pathGen,
    /** A state's outline as an SVG path. */
    pathOf: (f: StateFeature) => paths.get(f) ?? '',
  };
}

const cache = new WeakMap<Topology, ReturnType<typeof build>>();

/**
 * State outlines projected into the shared frame, from /data/states-10m.json (a
 * copy of us-atlas@3's states-10m.json, from npm). Projecting them is the
 * slowest part of drawing a map, so it happens once per topology: Home's two
 * maps share the result, and no map repeats it when it redraws.
 */
export function stateShapes(topology: Topology) {
  let shapes = cache.get(topology);
  if (!shapes) {
    shapes = build(topology);
    cache.set(topology, shapes);
  }
  return shapes;
}
