import { Circle } from 'react-leaflet';

/**
 * Soft geohash6 cell-level dots for GET /captains/nearby.
 * Never renders exact captain positions: radius is proportional to the free count in the cell
 * and the dot is centred on the cell centre returned by the server.
 */
export default function NearbyCaptains({ cells = [], visible = true, onCellClick }) {
  if (!visible) return null;
  return cells.map((cell) => {
    const free = Math.max(0, Number(cell.free) || 0);
    const busy = Math.max(0, Number(cell.busy) || 0);
    if (!free && !busy) return null;
    const radius = 420 + free * 170 + busy * 60;
    return (
      <Circle
        key={cell.cell || `${cell.lat},${cell.lng}`}
        center={[Number(cell.lat), Number(cell.lng)]}
        radius={radius}
        pathOptions={{
          color: free ? '#E6BF00' : '#9CA3AF',
          weight: 1,
          opacity: 0.55,
          fillColor: '#FFD400',
          fillOpacity: Math.min(0.42, 0.12 + free * 0.06),
        }}
        eventHandlers={onCellClick ? { click: () => onCellClick(cell) } : undefined}
      />
    );
  });
}
