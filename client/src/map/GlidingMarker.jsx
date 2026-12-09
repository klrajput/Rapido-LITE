import { useEffect, useRef, useState } from 'react';
import { Marker } from 'react-leaflet';
import L from 'leaflet';
import { useMapProvider } from './MapContext.js';
import { vehicleIcon } from './google/icons.js';

const divIcon = (html, size = 34) =>
  L.divIcon({ html, className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

const bikeDiv = (color = '#FFD400') =>
  `<div style="width:34px;height:34px;border-radius:9999px;background:${color};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.35);border:2px solid #111">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M5.5 17.5 9 9h5l4 8"/><path d="M9 9h6"/></svg>
  </div>`;

/** Shared interpolation: animate from the previous position to the new one (never jump). */
function useGlide(position, durationMs) {
  const [display, setDisplay] = useState(position);
  const animRef = useRef(null);
  const fromRef = useRef(position);

  useEffect(() => {
    if (!position) return undefined;
    const from = fromRef.current || position;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / durationMs);
      setDisplay({
        lat: from.lat + (position.lat - from.lat) * t,
        lng: from.lng + (position.lng - from.lng) * t,
      });
      if (t < 1) animRef.current = requestAnimationFrame(step);
      else fromRef.current = position;
    };
    animRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animRef.current);
  }, [position?.lat, position?.lng, durationMs]);

  return display;
}

function LeafletGlidingMarker({ position, color, durationMs, onClick, label }) {
  const display = useGlide(position, durationMs);
  if (!display) return null;
  return (
    <Marker
      position={[display.lat, display.lng]}
      icon={divIcon(bikeDiv(color))}
      eventHandlers={onClick ? { click: onClick } : undefined}
      alt={label}
    />
  );
}

function GoogleGlidingMarker({ position, color, durationMs, onClick, label }) {
  const { map, google } = useMapProvider();
  const markerRef = useRef(null);
  const display = useGlide(position, durationMs);

  useEffect(() => {
    if (!map || !google || !display) return undefined;
    if (!markerRef.current) {
      markerRef.current = new google.maps.Marker({
        map,
        position: { lat: display.lat, lng: display.lng },
        icon: { url: vehicleIcon(color), scaledSize: new google.maps.Size(34, 34), anchor: new google.maps.Point(17, 17) },
        title: label,
        zIndex: 999,
        optimized: false,
      });
      if (onClick) markerRef.current.addListener('click', onClick);
    } else {
      markerRef.current.setPosition({ lat: display.lat, lng: display.lng });
    }
    return () => {
      if (markerRef.current) {
        markerRef.current.setMap(null);
        markerRef.current = null;
      }
    };
  }, [map, google, display?.lat, display?.lng]);

  return null;
}

/** Animated marker: interpolates between position updates with requestAnimationFrame (never jumps). */
export default function GlidingMarker({
  position,
  color = '#FFD400',
  durationMs = 2000,
  onClick,
  label = 'Captain',
}) {
  const { provider } = useMapProvider();
  if (provider === 'google') {
    return <GoogleGlidingMarker position={position} color={color} durationMs={durationMs} onClick={onClick} label={label} />;
  }
  return <LeafletGlidingMarker position={position} color={color} durationMs={durationMs} onClick={onClick} label={label} />;
}
