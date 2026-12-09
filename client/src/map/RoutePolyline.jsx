import { Polyline } from 'react-leaflet';
import { toGeoJsonCoords } from '../lib/geo.js';

/** Accepts a GeoJSON LineString geometry ([lng,lat]) or a [[lat,lng]] positions array. */
export default function RoutePolyline({
  geometry,
  positions,
  color = '#2563EB',
  weight = 5,
  opacity = 0.85,
  dashed = false,
  title = 'Route',
}) {
  const coords =
    geometry?.coordinates?.length
      ? geometry.coordinates.map(([lng, lat]) => [lat, lng])
      : toGeoJsonCoords(positions || []);
  if (coords.length < 2) return null;
  return (
    <Polyline
      positions={coords}
      pathOptions={{
        color,
        weight,
        opacity,
        dashArray: dashed ? '6 8' : undefined,
        lineCap: 'round',
        lineJoin: 'round',
      }}
      eventHandlers={{ add: (e) => e.target.getElement?.()?.setAttribute('title', title) }}
    />
  );
}
