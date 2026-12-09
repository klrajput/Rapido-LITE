import { GOOGLE_MAPS_ENABLED, MAPS } from '../../lib/mapConfig.js';

let loaderPromise = null;

/** Loads the Google Maps JavaScript API once per page. Rejects when not configured or blocked. */
export function loadGoogleMaps() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (!GOOGLE_MAPS_ENABLED) return Promise.reject(new Error('Google Maps is not configured'));
  if (loaderPromise) return loaderPromise;

  loaderPromise = new Promise((resolve, reject) => {
    const callback = '__rapidoGoogleMapsReady';
    const timer = setTimeout(() => reject(new Error('Google Maps timed out')), 15000);

    // Google calls this when the key is invalid / not authorised for this origin.
    window.gm_authFailure = () => {
      window.dispatchEvent(new window.Event('rapido:gmaps-auth-failure'));
    };

    window[callback] = () => {
      clearTimeout(timer);
      delete window[callback];
      if (window.google?.maps?.Map) resolve(window.google.maps);
      else
        reject(
          new Error(
            'Google Maps API did not initialise (invalid key, Maps JavaScript API not enabled, or billing not active)'
          )
        );
    };

    const params = new URLSearchParams({
      key: MAPS.apiKey,
      callback,
      libraries: 'geocoding,places',
      language: 'en',
      region: 'IN',
      loading: 'async',
      v: 'weekly',
    });
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Google Maps script failed to load'));
    };
    document.head.appendChild(script);
  }).catch((err) => {
    loaderPromise = null;
    throw err;
  });

  return loaderPromise;
}

export default loadGoogleMaps;
