import { useEffect, useRef } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';

export const DEFAULT_CENTER = { lat: 27.4924, lng: 77.6737 };

/**
 * Bridges imperative Leaflet concerns:
 * - exposes the map instance once via onReady (invalidateSize after sheets move)
 * - re-fits bounds when they change, else re-centres
 * - watches its own container size (bottom sheet drag) and invalidates automatically
 */
function MapBridge({ center, zoom, bounds, onReady }) {
  const map = useMap();
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  const boundsKey = Array.isArray(bounds) && bounds.length >= 2 ? JSON.stringify(bounds) : '';
  const centerKey = center ? `${center.lat},${center.lng}` : '';
  const zoomKey = zoom ?? '';

  useEffect(() => {
    const container = map.getContainer();
    readyRef.current?.(map);
    const t1 = setTimeout(() => map.invalidateSize({ pan: false }), 120);
    const t2 = setTimeout(() => map.invalidateSize({ pan: false }), 450);
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
      observer.observe(container);
    }
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      observer?.disconnect();
    };
  }, [map]);

  useEffect(() => {
    if (boundsKey) {
      map.fitBounds(JSON.parse(boundsKey), { padding: [56, 56], maxZoom: 16 });
      return;
    }
    if (centerKey) {
      const [lat, lng] = centerKey.split(',').map(Number);
      map.setView([lat, lng], zoomKey || map.getZoom());
    }
  }, [map, boundsKey, centerKey, zoomKey]);

  return null;
}

/** OSM tiles, full-height container, divIcon markers only (default Leaflet images break under Vite). */
export default function BaseMap({
  center = DEFAULT_CENTER,
  zoom = 14,
  bounds = null,
  onReady,
  children,
  className = 'h-full w-full',
  interactive = true,
  attributionControl = true,
}) {
  const lat = Number.isFinite(Number(center?.lat)) ? Number(center.lat) : DEFAULT_CENTER.lat;
  const lng = Number.isFinite(Number(center?.lng)) ? Number(center.lng) : DEFAULT_CENTER.lng;
  return (
    <MapContainer
      center={[lat, lng]}
      zoom={zoom}
      zoomControl={false}
      attributionControl={attributionControl}
      scrollWheelZoom={interactive}
      dragging={interactive}
      doubleClickZoom={interactive}
      touchZoom={interactive}
      className={className}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapBridge center={center} zoom={zoom} bounds={bounds} onReady={onReady} />
      {children}
    </MapContainer>
  );
}
