import { useEffect, useRef } from 'react';
import { Marker, Circle } from 'react-leaflet';
import L from 'leaflet';
import { useMapProvider } from './MapContext.js';
import { dotIcon } from './google/icons.js';

const pin = (color = '#111') =>
  L.divIcon({
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45)"></div>`,
    className: '',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

function LeafletPinLayer({ pickup, drop, draggable, onDragEnd, radiusM, radiusCenter }) {
  return (
    <>
      {pickup ? (
        <Marker
          position={[pickup.lat, pickup.lng]}
          icon={pin('#16A34A')}
          draggable={draggable}
          eventHandlers={onDragEnd ? { dragend: (e) => onDragEnd('pickup', e.target.getLatLng()) } : undefined}
        />
      ) : null}
      {drop ? (
        <Marker
          position={[drop.lat, drop.lng]}
          icon={pin('#DC2626')}
          draggable={draggable}
          eventHandlers={onDragEnd ? { dragend: (e) => onDragEnd('drop', e.target.getLatLng()) } : undefined}
        />
      ) : null}
      {radiusCenter && radiusM ? (
        <Circle center={[radiusCenter.lat, radiusCenter.lng]} radius={radiusM} pathOptions={{ color: '#FFD400', fillOpacity: 0.08 }} />
      ) : null}
    </>
  );
}

function useGoogleDot(map, google, point, color, draggable, onDragEnd, kind) {
  const ref = useRef(null);
  useEffect(() => {
    if (!map || !google || !point) return undefined;
    if (!ref.current) {
      ref.current = new google.maps.Marker({
        map,
        position: { lat: point.lat, lng: point.lng },
        icon: { url: dotIcon(color), scaledSize: new google.maps.Size(20, 20), anchor: new google.maps.Point(10, 10) },
        draggable: Boolean(draggable),
        zIndex: 20,
      });
      if (draggable && onDragEnd) {
        ref.current.addListener('dragend', (e) => {
          const lat = e.latLng.lat();
          const lng = e.latLng.lng();
          onDragEnd(kind, { lat, lng });
        });
      }
    } else {
      ref.current.setPosition({ lat: point.lat, lng: point.lng });
    }
    return () => {
      if (ref.current) {
        ref.current.setMap(null);
        ref.current = null;
      }
    };
  }, [map, google, point?.lat, point?.lng, draggable]);
}

function GooglePinLayer({ pickup, drop, draggable, onDragEnd, radiusM, radiusCenter }) {
  const { map, google } = useMapProvider();
  useGoogleDot(map, google, pickup, '#16A34A', draggable, onDragEnd, 'pickup');
  useGoogleDot(map, google, drop, '#DC2626', draggable, onDragEnd, 'drop');

  useEffect(() => {
    if (!map || !google || !radiusCenter || !radiusM) return undefined;
    const circle = new google.maps.Circle({
      map,
      center: { lat: radiusCenter.lat, lng: radiusCenter.lng },
      radius: Number(radiusM),
      strokeColor: '#FFD400',
      strokeOpacity: 0.9,
      strokeWeight: 1,
      fillColor: '#FFD400',
      fillOpacity: 0.08,
    });
    return () => circle.setMap(null);
  }, [map, google, radiusCenter?.lat, radiusCenter?.lng, radiusM]);

  return null;
}

/** Draggable pickup / drop pins + optional search radius pulse. Provider-agnostic. */
export default function PinLayer({ pickup, drop, draggable = true, onDragEnd, radiusM = 0, radiusCenter }) {
  const { provider } = useMapProvider();
  if (provider === 'google') {
    return (
      <GooglePinLayer pickup={pickup} drop={drop} draggable={draggable} onDragEnd={onDragEnd} radiusM={radiusM} radiusCenter={radiusCenter} />
    );
  }
  return <LeafletPinLayer pickup={pickup} drop={drop} draggable={draggable} onDragEnd={onDragEnd} radiusM={radiusM} radiusCenter={radiusCenter} />;
}
