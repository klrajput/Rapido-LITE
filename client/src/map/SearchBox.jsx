import { useEffect, useRef, useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import { GOOGLE_MAPS_ENABLED, MAPS } from '../lib/mapConfig.js';
import { loadGoogleMaps } from './google/googleLoader.js';

const PHOTON_API = 'https://photon.komoot.io/api/';
const PHOTON_REVERSE = 'https://photon.komoot.io/reverse';

// Geocoding etiquette: max one outbound request per second, shared by forward + reverse calls.
let lastRequestAt = 0;
export async function rateLimitedFetch(url) {
  const wait = Math.max(0, 1100 - (Date.now() - lastRequestAt));
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastRequestAt = Date.now();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Geocoder responded ${res.status}`);
  return res.json();
}

export const featureLabel = (f) => {
  const p = f?.properties || {};
  return [p.name, p.street, p.district, p.city, p.state].filter(Boolean).slice(0, 4).join(', ');
};

/* ---------------------------------------------------------------- OpenStreetMap ---- */

/** Photon forward geocoding -> [{label,lat,lng}] (debounced + cached by SearchBox). */
export async function photonSearch(query, limit = 5) {
  const q = String(query || '').trim();
  if (q.length < 3) return [];
  const json = await rateLimitedFetch(`${PHOTON_API}?q=${encodeURIComponent(q)}&limit=${limit}&lang=en`);
  return (json.features || [])
    .map((f) => ({
      label: featureLabel(f),
      lat: f.geometry?.coordinates?.[1],
      lng: f.geometry?.coordinates?.[0],
    }))
    .filter((r) => r.label && Number.isFinite(r.lat) && Number.isFinite(r.lng));
}

async function photonReverse(lat, lng) {
  const json = await rateLimitedFetch(`${PHOTON_REVERSE}?lat=${lat}&lon=${lng}&limit=1&lang=en`);
  const f = (json.features || [])[0];
  return featureLabel(f);
}

/* -------------------------------------------------------------------- Nominatim ---- */

/** Nominatim usage policy: identify the app (email), 1 request/second, cache, no bulk geocoding. */
const nominatimBase = () => MAPS.geocoderUrl || 'https://nominatim.openstreetmap.org';

function nominatimParams(extra = {}) {
  const params = new URLSearchParams({ format: 'jsonv2', 'accept-language': 'en', ...extra });
  if (MAPS.geocoderEmail) params.set('email', MAPS.geocoderEmail);
  return params;
}

/** Nominatim forward search (OpenStreetMap's own geocoder) -> [{label,lat,lng}]. */
const toNominatimResults = (json) => {
  const seen = new Set();
  return (Array.isArray(json) ? json : [])
    .map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }))
    .filter((r) => {
      if (!r.label || !Number.isFinite(r.lat) || !Number.isFinite(r.lng) || seen.has(r.label)) return false;
      seen.add(r.label);
      return true;
    });
};

export async function nominatimSearch(query, limit = 5) {
  const q = String(query || '').trim();
  if (q.length < 3) return [];
  // Bias every search to the demo service area (Mathura/Vrindavan) so "GLA University" never
  // resolves to a similarly named place in another country.
  const viewbox = '77.2,27.2,78.1,27.9';
  const base = { q, addressdetails: '1', dedupe: '1', limit: String(limit), viewbox, bounded: '0' };
  const local = await rateLimitedFetch(
    `${nominatimBase()}/search?${nominatimParams({ ...base, countrycodes: 'in' }).toString()}`
  );
  const results = toNominatimResults(local);
  if (results.length) return results;
  // Strict fallback: only places inside the same map view, then Photon (handled by searchPlaces).
  const bounded = await rateLimitedFetch(
    `${nominatimBase()}/search?${nominatimParams({ ...base, countrycodes: 'in', bounded: '1' }).toString()}`
  );
  return toNominatimResults(bounded);
}

/** Nominatim reverse geocoding -> display label (never throws). */
async function nominatimReverse(lat, lng) {
  const params = nominatimParams({
    lat: String(lat),
    lon: String(lng),
    zoom: '18',
    addressdetails: '1',
  });
  const json = await rateLimitedFetch(`${nominatimBase()}/reverse?${params.toString()}`);
  return json?.display_name || '';
}

/* ------------------------------------------------------------------- Google Maps ---- */

let googleGeocodeFailed = false;

async function googleGeocoder() {
  if (!GOOGLE_MAPS_ENABLED || googleGeocodeFailed) return null;
  try {
    const google = await loadGoogleMaps();
    if (!google?.maps?.Geocoder) return null;
    return new google.maps.Geocoder();
  } catch {
    googleGeocodeFailed = true;
    return null;
  }
}

/** Google Geocoding API forward search -> [{label,lat,lng}], falling back to Photon. */
export async function googleSearch(query, limit = 5) {
  const geocoder = await googleGeocoder();
  if (!geocoder) return photonSearch(query, limit);
  try {
    const { results } = await geocoder.geocode({
      address: String(query || '').trim(),
      componentRestrictions: { country: 'IN' },
    });
    return (results || []).slice(0, limit).map((r) => ({
      label: r.formatted_address,
      lat: r.geometry.location.lat(),
      lng: r.geometry.location.lng(),
    }));
  } catch {
    return photonSearch(query, limit);
  }
}

/** Provider-aware forward search used by the input (Nominatim by default). */
export async function searchPlaces(query, limit = 5) {
  if (GOOGLE_MAPS_ENABLED) return googleSearch(query, limit);
  if (MAPS.geocoder === 'photon') return photonSearch(query, limit);
  try {
    const items = await nominatimSearch(query, limit);
    return items.length ? items : photonSearch(query, limit);
  } catch {
    return photonSearch(query, limit);
  }
}

/** Provider-aware reverse geocoding for dragged pins -> {label,lat,lng} (never throws). */
export async function reverseGeocode(lat, lng) {
  const fallback = { label: `Dropped pin (${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)})`, lat, lng };
  if (GOOGLE_MAPS_ENABLED) {
    const geocoder = await googleGeocoder();
    if (geocoder) {
      try {
        const { results } = await geocoder.geocode({ location: { lat: Number(lat), lng: Number(lng) } });
        const label = results?.[0]?.formatted_address;
        if (label) return { label, lat, lng };
      } catch {
        /* fall through to Photon */
      }
    }
  }
  if (MAPS.geocoder !== 'photon') {
    try {
      const label = await nominatimReverse(lat, lng);
      if (label) return { label, lat, lng };
    } catch {
      /* fall through to Photon */
    }
  }
  try {
    const label = await photonReverse(lat, lng);
    return label ? { label, lat, lng } : fallback;
  } catch {
    return fallback;
  }
}

/* ---------------------------------------------------------------------- component ---- */

/**
 * Address search input: debounced ~600 ms, cached, max one request/second, keyboard friendly.
 * Uses Google Geocoding when a Google Maps key is configured, Photon otherwise.
 * Default export name/props (`onSelect`, `placeholder`, `className`) are stable for reuse.
 */
export default function SearchBox({
  placeholder = 'Where to?',
  onSelect,
  className = '',
  autoFocus = false,
  disabled = false,
  compact = false,
  icon: Icon = Search,
  inputMode = 'search',
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const cache = useRef(new Map());
  const timer = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (query.trim().length < 3) {
      setResults([]);
      setLoading(false);
      return undefined;
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const q = query.trim();
      if (cache.current.has(q)) {
        setResults(cache.current.get(q));
        setOpen(true);
        return;
      }
      setLoading(true);
      try {
        const items = await searchPlaces(q);
        cache.current.set(q, items);
        setResults(items);
        setOpen(true);
      } catch {
        setResults([]);
        setOpen(true);
      } finally {
        setLoading(false);
      }
    }, 600);
    return () => clearTimeout(timer.current);
  }, [query]);

  const pick = (r) => {
    onSelect?.(r);
    setResults([]);
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  return (
    <div className={`relative ${className}`}>
      <div
        className={`flex items-center gap-2 rounded-xl border border-neutral-300 bg-white focus-within:border-ink focus-within:ring-2 focus-within:ring-brand/50 ${
          compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
        }`}
      >
        <Icon size={16} className="shrink-0 text-neutral-500" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => query.trim().length >= 3 && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) pick(results[0]);
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={placeholder}
          className="w-full bg-transparent text-sm outline-none placeholder:text-neutral-400"
          aria-label={placeholder}
          autoFocus={autoFocus}
          disabled={disabled}
          type={inputMode}
          autoComplete="off"
        />
        {loading ? <span className="shrink-0 text-[10px] text-neutral-400">searching…</span> : null}
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            className="shrink-0 rounded-full p-0.5 text-neutral-400 hover:text-ink"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
              inputRef.current?.focus();
            }}
          >
            <X size={14} />
          </button>
        ) : null}
      </div>
      {open && (results.length > 0 || (!loading && query.trim().length >= 3)) ? (
        <ul className="absolute z-[600] mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-neutral-200 bg-white shadow-lg">
          {results.length === 0 ? (
            <li className="px-3 py-3 text-xs text-neutral-500">No matches. Try a landmark or area.</li>
          ) : (
            results.map((r, i) => (
              <li key={`${r.label}-${i}`}>
                <button
                  type="button"
                  className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs hover:bg-neutral-50"
                  onClick={() => pick(r)}
                >
                  <MapPin size={14} className="mt-0.5 shrink-0 text-danger" />
                  <span>{r.label}</span>
                </button>
              </li>
            ))
          )}
          <li className="border-t border-neutral-100 px-3 py-1.5 text-[10px] text-neutral-400">
            Search © OpenStreetMap contributors
            {MAPS.geocoder === 'nominatim' ? ' · Nominatim' : MAPS.geocoder === 'photon' ? ' · Photon' : ''}
          </li>
        </ul>
      ) : null}
    </div>
  );
}
