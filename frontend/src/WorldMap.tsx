import { useMemo } from 'react';
import { geoEqualEarth, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import land from 'world-atlas/land-110m.json';

const WIDTH = 640,
  HEIGHT = 330;

/** Yerel paketli Natural Earth haritasında tek bir konum. Dışarıya istek atılmaz. */
export function WorldMap({ lat, lon, label }: { lat: number; lon: number; label: string }) {
  const { landPath, grid, point } = useMemo(() => {
    const projection = geoEqualEarth().fitSize([WIDTH, HEIGHT], { type: 'Sphere' });
    const path = geoPath(projection);
    const topology = land as unknown as Topology<{ land: GeometryCollection }>;
    return {
      landPath: path(feature(topology, topology.objects.land)) || '',
      grid: path(geoGraticule10()) || '',
      point: projection([lon, lat]),
    };
  }, [lat, lon]);
  return (
    <svg
      className="world-map"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Konum: ${label}`}
    >
      <path className="wm-grid" d={grid} />
      <path className="wm-land" d={landPath} />
      {point && (
        <g transform={`translate(${point[0]},${point[1]})`}>
          <circle className="wm-ring" r="14" />
          <circle className="wm-dot" r="4.5" />
          <text className="wm-label" x="12" y="-10">
            {label}
          </text>
        </g>
      )}
    </svg>
  );
}
