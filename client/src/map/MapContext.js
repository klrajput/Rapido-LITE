import { createContext, useContext } from 'react';

/**
 * Map provider context. Leaflet children get `{ provider: 'leaflet' }`; Google children get the
 * instantiated google.maps.Map plus the loaded `google` namespace.
 */
export const MapContext = createContext({ provider: 'leaflet', map: null, google: null });

export const useMapProvider = () => useContext(MapContext);

export default MapContext;
