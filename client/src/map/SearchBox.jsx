import { useEffect, useRef, useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';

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

/** Photon reverse geocoding for dragged pins -> {label,lat,lng} (never throws). */
export async function reverseGeocode(lat, lng) {
  const fallback = { label: `Dropped pin (${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)})`, lat, lng };
  try {
    const json = await rateLimitedFetch(`${PHOTON_REVERSE}?lat=${lat}&lon=${lng}&limit=1&lang=en`);
    const f = (json.features || [])[0];
    const label = featureLabel(f);
    return label ? { label, lat, lng } : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Photon search input: debounced ~600 ms, cached, max one request/second, keyboard friendly.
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
        const items = await photonSearch(q);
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
        </ul>
      ) : null}
    </div>
  );
}
