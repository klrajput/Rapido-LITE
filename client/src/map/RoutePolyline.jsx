import { useEffect, useMemo } from 'react';
import { Polyline } from 'react-leaflet';
import { toGeoJsonCoords } from '../lib/geo.js';
import { useMapProvider } from './MapContext.js';

function toLatLngs(geometry, positions) {
  if (geometry?.coordinates?.length) return geometry.coordinates.map(([lng, lat]) => [lat, lng]);
  return toGeoJsonCoords(positions || []);
}

function GoogleRoutePolyline({ coords, color, weight }) {
  const { map, google } = useMapProvider();
  const path = useMemo(() => coords.map(([lat, lng]) => ({ lat, lng })), [coords]);

  useEffect(() => {
    if (!map || !google || path.length < 2) return undefined;
    const line = new google.maps.Polyline({
      map,
      path,
      strokeColor: color,
      strokeOpacity: 0.85,
      strokeWeight: Number(weight) || 5,
      zIndex: 10,
    });
    return () => line.setMap(null);
  }, [map, google, path, color, weight]);

  return null;
}

/** Accepts GeoJSON LineString coordinates ([lng,lat]) or a [[lat,lng]] array. */
export default function RoutePolyline({ geometry, positions, color = '#2563EB', weight = 5 }) {
  const { provider } = useMapProvider();
  const coords = toLatLngs(geometry, positions);
  if (!coords.length) return null;
  if (provider === 'google') return <GoogleRoutePolyline coords={coords} color={color} weight={weight} />;
  return <Polyline positions={coords} pathOptions={{ color, weight, opacity: 0.85 }} />;
}
