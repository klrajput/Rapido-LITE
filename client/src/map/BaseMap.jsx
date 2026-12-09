import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import { GOOGLE_MAPS_ENABLED, MAPS, MAP_PROVIDER } from '../lib/mapConfig.js';
import { loadGoogleMaps } from './google/googleLoader.js';
import { MapContext } from './MapContext.js';

export const DEFAULT_CENTER = { lat: 27.4924, lng: 77.6737 };

const decodeHtml = (value = '') =>
  String(value)
    .replace(/&copy;/g, '\u00a9')
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, '');

/* ------------------------------------------------------------------ Leaflet ------- */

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

function LeafletBaseMap({ center, zoom, bounds, onReady, children, className, interactive, attributionControl }) {
  const lat = Number.isFinite(Number(center?.lat)) ? Number(center.lat) : DEFAULT_CENTER.lat;
  const lng = Number.isFinite(Number(center?.lng)) ? Number(center.lng) : DEFAULT_CENTER.lng;
  const context = useMemo(() => ({ provider: 'leaflet', map: null, google: null }), []);
  // Free tile providers, tried in order when a network blocks the previous one (no paid fallback).
  const providers = useMemo(
    () => [
      { url: MAPS.tileUrl, attribution: MAPS.tileAttribution },
      ...(MAPS.tileFallbacks || []).map((f) => ({ url: f.url, attribution: decodeHtml(f.attribution || MAPS.tileAttribution) })),
    ],
    []
  );
  const [tileIndex, setTileIndex] = useState(0);
  const [tileProblem, setTileProblem] = useState(false);
  const tileErrors = useRef(0);

  const onTileError = () => {
    tileErrors.current += 1;
    if (tileErrors.current < 6) return;
    tileErrors.current = 0;
    setTileIndex((idx) => {
      if (idx < providers.length - 1) return idx + 1;
      setTileProblem(true);
      return idx;
    });
  };
  const provider = providers[tileIndex] || providers[0];
  return (
    <MapContext.Provider value={context}>
      <MapContainer
        key={`leaflet-${tileIndex}`}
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
          key={provider.url}
          attribution={`${provider.attribution} · Search: ${MAPS.geocoder === 'nominatim' ? 'Nominatim' : 'Photon'}`}
          url={provider.url}
          eventHandlers={{
            tileerror: onTileError,
            load: () => {
              tileErrors.current = 0;
              setTileProblem(false);
            },
          }}
        />
        {tileProblem ? (
          <div className="pointer-events-auto absolute inset-x-3 top-3 z-[500] rounded-xl border border-amber-300 bg-amber-50/95 px-3 py-2 text-[11px] text-amber-900 shadow">
            <p className="font-semibold">Map tiles are blocked on this network.</p>
            <p>Address search still works below. </p>
            <button
              type="button"
              className="btn-secondary mt-1 min-h-[30px] px-2 text-[11px]"
              onClick={() => {
                tileErrors.current = 0;
                setTileProblem(false);
                setTileIndex(0);
              }}
            >
              Retry tiles
            </button>
          </div>
        ) : null}
        <MapBridge center={center} zoom={zoom} bounds={bounds} onReady={onReady} />
        {children}
      </MapContainer>
    </MapContext.Provider>
  );
}

/* ------------------------------------------------------------------- Google ------- */

/** Adapter so existing pages that call `map.invalidateSize()` keep working with Google Maps. */
function toMapAdapter(map, google) {
  if (!map) return null;
  return {
    provider: 'google',
    invalidateSize: () => google?.maps?.event?.trigger(map, 'resize'),
    getZoom: () => map.getZoom(),
    setView: (latlng, nextZoom) => {
      if (Array.isArray(latlng)) map.setCenter({ lat: latlng[0], lng: latlng[1] });
      if (nextZoom) map.setZoom(nextZoom);
    },
    panTo: (target) => map.panTo({ lat: target.lat, lng: target.lng }),
    raw: map,
  };
}

function GoogleBaseMap({ center, zoom, bounds, onReady, children, className, interactive }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const googleRef = useRef(null);
  const [status, setStatus] = useState(GOOGLE_MAPS_ENABLED ? 'loading' : 'failed');
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    let cancelled = false;
    if (!GOOGLE_MAPS_ENABLED) {
      setStatus('failed');
      return undefined;
    }
    const onAuthFailure = () => setStatus('failed');
    window.addEventListener('rapido:gmaps-auth-failure', onAuthFailure);

    loadGoogleMaps()
      .then((google) => {
        if (cancelled || !containerRef.current) return;
        googleRef.current = google;
        const lat = Number.isFinite(Number(center?.lat)) ? Number(center.lat) : DEFAULT_CENTER.lat;
        const lng = Number.isFinite(Number(center?.lng)) ? Number(center.lng) : DEFAULT_CENTER.lng;
        const map = new google.maps.Map(containerRef.current, {
          center: { lat, lng },
          zoom,
          disableDefaultUI: true,
          zoomControl: false,
          fullscreenControl: false,
          streetViewControl: false,
          mapTypeControl: false,
          clickableIcons: false,
          gestureHandling: interactive === false ? 'none' : 'greedy',
          ...(MAPS.mapId ? { mapId: MAPS.mapId } : {}),
        });
        mapRef.current = map;
        const adapter = toMapAdapter(map, google);
        readyRef.current?.(adapter);
        if (typeof ResizeObserver !== 'undefined') {
          const ro = new ResizeObserver(() => google.maps.event.trigger(map, 'resize'));
          ro.observe(containerRef.current);
          map.__rapidoResizeObserver = ro;
        }
        setStatus('ready');
      })
      .catch((err) => {
        console.warn('[map] Google Maps unavailable, falling back to Leaflet:', err.message);
        if (!cancelled) setStatus('failed');
      });

    return () => {
      cancelled = true;
      window.removeEventListener('rapido:gmaps-auth-failure', onAuthFailure);
      mapRef.current?.__rapidoResizeObserver?.disconnect();
      if (mapRef.current && googleRef.current) googleRef.current.maps.event.clearInstanceListeners(mapRef.current);
      mapRef.current = null;
    };
  }, []);

  const boundsKey = Array.isArray(bounds) && bounds.length >= 2 ? JSON.stringify(bounds) : '';
  const centerKey = center ? `${center.lat},${center.lng}` : '';
  const zoomKey = zoom ?? '';

  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== 'ready') return;
    const google = googleRef.current;
    if (boundsKey) {
      const points = JSON.parse(boundsKey).map(([lat, lng]) => ({ lat: Number(lat), lng: Number(lng) }));
      if (points.length === 1) {
        map.setCenter(points[0]);
      } else {
        const b = new google.maps.LatLngBounds();
        points.forEach((p) => b.extend(p));
        map.fitBounds(b, 56);
        if (map.getZoom() > 16) map.setZoom(16);
      }
      return;
    }
    if (centerKey) {
      const [lat, lng] = centerKey.split(',').map(Number);
      map.setCenter({ lat, lng });
      if (zoomKey) map.setZoom(Number(zoomKey));
    }
  }, [status, boundsKey, centerKey, zoomKey]);

  const context = useMemo(
    () =>
      status === 'ready'
        ? { provider: 'google', map: mapRef.current, google: googleRef.current, mapId: MAPS.mapId }
        : { provider: 'google', map: null, google: null, mapId: MAPS.mapId },
    [status]
  );

  if (status === 'failed') {
    return (
      <LeafletBaseMap
        center={center}
        zoom={zoom}
        bounds={bounds}
        onReady={onReady}
        className={className}
        interactive={interactive}
        attributionControl
      >
        {children}
      </LeafletBaseMap>
    );
  }

  return (
    <div className={`relative ${className}`}>
      <div ref={containerRef} className="h-full w-full" />
      {status === 'loading' ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-neutral-200/70">
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold shadow">Loading Google Maps…</span>
        </div>
      ) : null}
      <MapContext.Provider value={context}>{status === 'ready' ? children : null}</MapContext.Provider>
    </div>
  );
}

/** Provider-agnostic map: Google Maps when configured, otherwise Leaflet + OpenStreetMap. */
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
  const provider = MAP_PROVIDER === 'google' ? 'google' : 'leaflet';
  if (provider === 'google') {
    return (
      <GoogleBaseMap
        center={center}
        zoom={zoom}
        bounds={bounds}
        onReady={onReady}
        className={className}
        interactive={interactive}
      >
        {children}
      </GoogleBaseMap>
    );
  }
  return (
    <LeafletBaseMap
      center={center}
      zoom={zoom}
      bounds={bounds}
      onReady={onReady}
      className={className}
      interactive={interactive}
      attributionControl={attributionControl}
    >
      {children}
    </LeafletBaseMap>
  );
}
