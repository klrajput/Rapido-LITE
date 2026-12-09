import { useEffect } from 'react';
import { Circle } from 'react-leaflet';
import { useMapProvider } from './MapContext.js';

/**
 * Soft geohash6 cell-level dots for GET /captains/nearby.
 * Never renders exact captain positions: radius is proportional to the free count in the cell
 * and the dot is centred on the cell centre returned by the server.
 */
function cellsWithRadius(cells) {
  return cells
    .map((cell) => {
      const free = Math.max(0, Number(cell.free) || 0);
      const busy = Math.max(0, Number(cell.busy) || 0);
      return { ...cell, free, busy, radius: 420 + free * 170 + busy * 60 };
    })
    .filter((cell) => cell.free || cell.busy);
}

function GoogleNearbyCaptains({ cells, onCellClick }) {
  const { map, google } = useMapProvider();
  useEffect(() => {
    if (!map || !google || !cells.length) return undefined;
    const circles = cells.map((cell) => {
      const circle = new google.maps.Circle({
        map,
        center: { lat: Number(cell.lat), lng: Number(cell.lng) },
        radius: cell.radius,
        strokeColor: cell.free ? '#E6BF00' : '#9CA3AF',
        strokeWeight: 1,
        strokeOpacity: 0.55,
        fillColor: '#FFD400',
        fillOpacity: Math.min(0.42, 0.12 + cell.free * 0.06),
        zIndex: 5,
      });
      if (onCellClick) circle.addListener('click', () => onCellClick(cell));
      return circle;
    });
    return () => circles.forEach((c) => c.setMap(null));
  }, [map, google, cells, onCellClick]);
  return null;
}

export default function NearbyCaptains({ cells = [], visible = true, onCellClick }) {
  const { provider } = useMapProvider();
  if (!visible) return null;
  const prepared = cellsWithRadius(cells);
  if (provider === 'google') return <GoogleNearbyCaptains cells={prepared} onCellClick={onCellClick} />;
  return prepared.map((cell) => (
    <Circle
      key={cell.cell || `${cell.lat},${cell.lng}`}
      center={[Number(cell.lat), Number(cell.lng)]}
      radius={cell.radius}
      pathOptions={{
        color: cell.free ? '#E6BF00' : '#9CA3AF',
        weight: 1,
        opacity: 0.55,
        fillColor: '#FFD400',
        fillOpacity: Math.min(0.42, 0.12 + cell.free * 0.06),
      }}
      eventHandlers={onCellClick ? { click: () => onCellClick(cell) } : undefined}
    />
  ));
}
