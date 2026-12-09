import { Marker, Circle } from 'react-leaflet';
import L from 'leaflet';

const pin = (color, letter) =>
  L.divIcon({
    html: `<div style="position:relative;width:26px;height:26px;border-radius:9999px 9999px 9999px 2px;transform:rotate(-45deg);background:${color};border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center">
      <span style="transform:rotate(45deg);color:#fff;font:700 11px/1 system-ui;letter-spacing:.02em">${letter}</span>
    </div>`,
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 26],
  });

/**
 * Draggable pickup / drop pins (P green, D red) + optional radius circle.
 * `onDragEnd(kind, {lat,lng})` — callers reverse geocode the dropped point.
 */
export default function PinLayer({
  pickup,
  drop,
  draggable = true,
  onDragEnd,
  radiusM = 0,
  radiusCenter,
  radiusOptions = {},
}) {
  return (
    <>
      {pickup ? (
        <Marker
          position={[pickup.lat, pickup.lng]}
          icon={pin('#16A34A', 'P')}
          draggable={draggable}
          zIndexOffset={300}
          alt="Pickup pin"
          title="Pickup (drag to move)"
          eventHandlers={onDragEnd ? { dragend: (e) => onDragEnd('pickup', e.target.getLatLng()) } : undefined}
        />
      ) : null}
      {drop ? (
        <Marker
          position={[drop.lat, drop.lng]}
          icon={pin('#DC2626', 'D')}
          draggable={draggable}
          zIndexOffset={300}
          alt="Drop pin"
          title="Drop (drag to move)"
          eventHandlers={onDragEnd ? { dragend: (e) => onDragEnd('drop', e.target.getLatLng()) } : undefined}
        />
      ) : null}
      {radiusCenter && radiusM ? (
        <Circle
          center={[radiusCenter.lat, radiusCenter.lng]}
          radius={radiusM}
          pathOptions={{
            color: '#FFD400',
            weight: 1.5,
            opacity: 0.7,
            fillColor: '#FFD400',
            fillOpacity: 0.08,
            dashArray: '4 6',
            ...radiusOptions,
          }}
        />
      ) : null}
    </>
  );
}
