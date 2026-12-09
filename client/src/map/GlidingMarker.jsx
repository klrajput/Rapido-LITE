import { useEffect, useRef, useState } from 'react';
import { Marker } from 'react-leaflet';
import L from 'leaflet';

const divIcon = (html, size = 38) =>
  L.divIcon({ html, className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

const bikeSvg = (color) =>
  `<div style="width:38px;height:38px;border-radius:9999px;background:${color};display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,.35);border:2px solid #111">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M5.5 17.5 9 9h5l4 8"/><path d="M9 9h6"/></svg>
  </div>`;

const riderDotSvg = () =>
  `<div style="width:20px;height:20px;border-radius:9999px;background:#111;border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.5)"></div>`;

function iconFor({ color, heading, kind }) {
  if (kind === 'rider') return divIcon(riderDotSvg(), 20);
  const rotate = Number.isFinite(Number(heading)) ? `transform:rotate(${Number(heading)}deg);` : '';
  return divIcon(
    `<div style="${rotate}transition:transform .4s linear;transform-origin:center">${bikeSvg(color)}</div>`,
    38
  );
}

/**
 * Animated marker: interpolates between position updates with requestAnimationFrame
 * (never jumps) and rotates to the latest heading. Default export stays stable for slice E.
 */
export default function GlidingMarker({
  position,
  color = '#FFD400',
  durationMs = 2000,
  onClick,
  label = 'Captain',
  heading = null,
  kind = 'captain',
  zIndexOffset = 500,
}) {
  const [display, setDisplay] = useState(position);
  const displayRef = useRef(position);
  const animRef = useRef(null);

  useEffect(() => {
    if (!position) {
      displayRef.current = null;
      setDisplay(null);
      return undefined;
    }
    const from = displayRef.current || position;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / Math.max(80, durationMs));
      const next = {
        lat: from.lat + (position.lat - from.lat) * t,
        lng: from.lng + (position.lng - from.lng) * t,
      };
      displayRef.current = next;
      setDisplay(next);
      if (t < 1) animRef.current = requestAnimationFrame(step);
    };
    animRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animRef.current);
  }, [position?.lat, position?.lng, durationMs]);

  if (!display) return null;
  return (
    <Marker
      position={[display.lat, display.lng]}
      icon={iconFor({ color, heading, kind })}
      zIndexOffset={zIndexOffset}
      eventHandlers={onClick ? { click: onClick } : undefined}
      alt={label}
      title={label}
    />
  );
}
