import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Bike,
  ChevronRight,
  Clock3,
  Crosshair,
  Flame,
  Home as HomeIcon,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  Wallet as WalletIcon,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import BottomSheet from '../../components/BottomSheet.jsx';
import SearchBox, { reverseGeocode } from '../../map/SearchBox.jsx';
import BaseMap, { DEFAULT_CENTER } from '../../map/BaseMap.jsx';
import NearbyCaptains from '../../map/NearbyCaptains.jsx';
import PinLayer from '../../map/PinLayer.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import AvatarMenu from '../../components/ui/AvatarMenu.jsx';
import api from '../../lib/api.js';
import { formatRupees } from '../../lib/money.js';
import useAuth from '../../store/auth.js';
import useRide from '../../store/ride.js';

const RECENT_KEY = 'rapido_recent_places';
const ROUTE_KEY = 'rapido_last_route';
const ACTIVE_STATUSES = ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'];
// Demo shortcuts with known coordinates so every demo address works instantly and stays local.
const POPULAR_PLACES = [
  { label: 'GLA University', address: 'GLA University, Mathura', lat: 27.4924, lng: 77.6737 },
  { label: 'Mathura Junction', address: 'Mathura Junction, Mathura', lat: 27.503, lng: 77.681 },
  { label: 'Vrindavan Bus Stand', address: 'Vrindavan Bus Stand', lat: 27.58, lng: 77.7 },
  { label: 'Mathura Cantt', address: 'Mathura Cantt', lat: 27.5, lng: 77.67 },
  { label: 'Chatikara', address: 'Chatikara, Mathura', lat: 27.525, lng: 77.685 },
];

const readRecent = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
};
const placeLabel = (place) => place?.address || place?.label || 'Pinned location';
const shortLabel = (label = '') => label.split(',')[0].slice(0, 28);

function LocationRow({ kind, value, placeholder, onSearch, onClear, onLocate, locating }) {
  const isPickup = kind === 'pickup';
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="mt-1.5 flex flex-col items-center">
        <span
          className={`h-3 w-3 rounded-full ring-4 ${
            isPickup ? 'bg-success ring-success/15' : 'bg-danger ring-danger/15'
          }`}
        />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            {isPickup ? 'Pickup' : 'Drop'}
          </p>
          {isPickup ? (
            <button type="button" onClick={onLocate} disabled={locating} className="flex items-center gap-1 text-[11px] font-bold text-route">
              <Crosshair size={11} className={locating ? 'animate-spin' : ''} /> {locating ? 'Locating…' : 'Locate me'}
            </button>
          ) : value ? (
            <button type="button" onClick={onClear} className="text-[11px] font-bold text-ink-muted">
              Change
            </button>
          ) : null}
        </div>
        {value ? (
          <p className="mt-0.5 truncate text-sm font-semibold text-ink">{placeLabel(value)}</p>
        ) : (
          <button type="button" onClick={onSearch} className="mt-0.5 flex w-full items-center gap-2 text-left">
            <Search size={14} className="shrink-0 text-ink-muted" />
            <span className="truncate text-sm text-ink-muted">{placeholder}</span>
          </button>
        )}
      </div>
    </div>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const fetchActive = useRide((s) => s.fetchActive);

  const mapRef = useRef(null);
  const mountedRef = useRef(true);
  const [expanded, setExpanded] = useState(false);
  const [pickup, setPickup] = useState(null);
  const [drop, setDrop] = useState(null);
  const [recent, setRecent] = useState(readRecent);
  const [nearby, setNearby] = useState({ cells: [], freeCount: 0 });
  const [nearbyState, setNearbyState] = useState({ loading: true, error: null });
  const [activeRide, setActiveRide] = useState(null);
  const [locating, setLocating] = useState(false);
  const [editing, setEditing] = useState(null); // 'pickup' | 'drop' | null

  useEffect(() => {
    mountedRef.current = true;
    const raw = sessionStorage.getItem(ROUTE_KEY);
    if (raw) {
      try {
        const saved = JSON.parse(raw);
        if (saved?.pickup) setPickup(saved.pickup);
        if (saved?.drop) setDrop(saved.drop);
      } catch {
        /* ignore malformed cache */
      }
    }
    fetchActive().then((ride) => {
      if (ride && ACTIVE_STATUSES.includes(ride.status)) setActiveRide(ride);
    });
    return () => {
      mountedRef.current = false;
    };
  }, [fetchActive]);

  const loadNearby = useCallback(async (center) => {
    if (!center) return;
    setNearbyState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await api.get('/captains/nearby', {
        params: { lat: Number(center.lat), lng: Number(center.lng) },
      });
      if (!mountedRef.current) return;
      const cells = Array.isArray(data?.cells) ? data.cells : [];
      setNearby({ cells, freeCount: Number(data?.freeCount ?? cells.reduce((n, c) => n + (Number(c.free) || 0), 0)) });
      setNearbyState({ loading: false, error: null });
    } catch (err) {
      if (!mountedRef.current) return;
      setNearbyState({ loading: false, error: err });
    }
  }, []);

  const locate = useCallback(
    async ({ silent = false } = {}) => {
      setLocating(true);
      const fallback = async (message) => {
        const place = await reverseGeocode(DEFAULT_CENTER.lat, DEFAULT_CENTER.lng);
        setPickup(place);
        setNearbyState((s) => ({ ...s, error: null }));
        loadNearby(place);
        if (!silent) toast(message, { icon: '📍' });
        return place;
      };
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        await fallback('Location not supported — using demo pickup near GLA University');
        setLocating(false);
        return null;
      }
      return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const { latitude, longitude } = pos.coords;
            const place = await reverseGeocode(latitude, longitude);
            if (mountedRef.current) {
              setPickup(place);
              loadNearby(place);
              if (!silent) toast.success('Pickup set to your location');
            }
            setLocating(false);
            resolve(place);
          },
          async () => {
            const place = await fallback('Location blocked — using demo pickup near GLA University');
            setLocating(false);
            resolve(place);
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
        );
      });
    },
    [loadNearby]
  );

  useEffect(() => {
    locate({ silent: true });
  }, []);

  useEffect(() => {
    if (!pickup) return undefined;
    loadNearby(pickup);
    const t = setInterval(() => loadNearby(pickup), 15000);
    return () => clearInterval(t);
  }, [pickup?.lat, pickup?.lng, loadNearby, pickup]);

  const saveRecent = (place) => {
    setRecent((prev) => {
      const next = [place, ...prev.filter((p) => !(Math.abs(p.lat - place.lat) < 1e-5 && Math.abs(p.lng - place.lng) < 1e-5))].slice(0, 5);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* storage may be full or disabled */
      }
      return next;
    });
  };

  const chooseDrop = (place) => {
    const next = { lat: Number(place.lat), lng: Number(place.lng), address: place.label || place.address };
    setDrop(next);
    setEditing(null);
    saveRecent(next);
    toast.success('Destination set');
  };

  const choosePickup = (place) => {
    const next = { lat: Number(place.lat), lng: Number(place.lng), address: place.label || place.address };
    setPickup(next);
    setEditing(null);
    toast.success('Pickup updated');
  };

  const clearDrop = () => {
    setDrop(null);
    sessionStorage.removeItem(ROUTE_KEY);
  };

  const selectPopular = (place) => {
    chooseDrop({ lat: place.lat, lng: place.lng, label: place.address });
  };

  const seeEstimate = () => {
    if (!pickup) return toast.error('Pickup location missing — tap the locate button');
    if (!drop) return toast.error('Choose a destination first');
    const payload = {
      pickup: { lat: pickup.lat, lng: pickup.lng, address: placeLabel(pickup) },
      drop: { lat: drop.lat, lng: drop.lng, address: placeLabel(drop) },
    };
    sessionStorage.setItem(ROUTE_KEY, JSON.stringify(payload));
    navigate('/rider/estimate', { state: payload });
  };

  const mapCenter = useMemo(() => (pickup ? { lat: pickup.lat, lng: pickup.lng } : DEFAULT_CENTER), [pickup?.lat, pickup?.lng]);
  const mapBounds = useMemo(
    () => (pickup && drop ? [[pickup.lat, pickup.lng], [drop.lat, drop.lng]] : null),
    [pickup, drop]
  );
  const invalidate = () => setTimeout(() => mapRef.current?.invalidateSize?.({ pan: false }), 380);

  return (
    <Layout
      bare
      title={user?.name ? `Hi ${user.name.split(' ')[0]}` : 'Book a bike taxi'}
      subtitle={`${nearby.freeCount} captains around Mathura`}
      headerRight={
        <div className="flex items-center gap-2">
          <Link to="/rider/wallet" className="flex items-center gap-1.5 rounded-full bg-brand px-3 py-2 text-xs font-black text-ink shadow-glow">
            <WalletIcon size={14} /> {formatRupees(user?.walletPaise ?? 0)}
          </Link>
          <AvatarMenu />
        </div>
      }
    >
      <div className="relative h-full w-full overflow-hidden bg-surface-sunken">
        <div className="absolute inset-0">
          <BaseMap
            center={mapCenter}
            zoom={15}
            bounds={mapBounds}
            onReady={(map) => {
              mapRef.current = map;
              setTimeout(() => map.invalidateSize?.({ pan: false }), 250);
            }}
          >
            <NearbyCaptains cells={nearby.cells} />
            <PinLayer pickup={pickup} drop={drop} draggable={false} />
          </BaseMap>
        </div>

        {/* Floating search + ride banner */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[450] space-y-2 md:left-4 md:right-auto md:w-[380px]">
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setEditing('drop');
              invalidate();
            }}
            className="pointer-events-auto flex w-full items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3.5 text-left shadow-float"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand">
              <Search size={16} className="text-ink" strokeWidth={2.6} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-ink-muted">Bike taxi</span>
              <span className="block truncate text-sm font-bold">{drop ? shortLabel(placeLabel(drop)) : 'Where are you going?'}</span>
            </span>
            <ChevronRight size={16} className="text-ink-muted" />
          </button>

          {activeRide ? (
            <Link
              to={`/rider/ride/${activeRide.id}`}
              className="pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-ink px-4 py-3 text-xs font-bold text-white shadow-float"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-ink">
                <Bike size={14} />
              </span>
              <span className="flex-1 truncate">
                Ride {activeRide.status.toLowerCase()} · {activeRide.captain?.name || 'finding captain'}
              </span>
              <Navigation size={14} className="text-brand" />
            </Link>
          ) : null}
        </div>

        {/* Map controls */}
        <div className="absolute right-3 top-[86px] z-[450] flex flex-col gap-2">
          <button
            type="button"
            onClick={() => locate()}
            disabled={locating}
            aria-label="Use my current location"
            className="icon-btn h-11 w-11 disabled:opacity-60"
          >
            <Crosshair size={18} className={locating ? 'animate-spin text-ink-muted' : 'text-ink'} />
          </button>
          <div className="flex flex-col overflow-hidden rounded-full border border-line bg-white shadow-float">
            <button
              type="button"
              className="flex h-10 w-11 items-center justify-center text-ink hover:bg-surface"
              aria-label="Zoom in"
              onClick={() => mapRef.current?.raw?.setZoom?.(mapRef.current.raw.getZoom() + 1)}
            >
              <Plus size={16} />
            </button>
            <span className="h-px w-full bg-line" />
            <button
              type="button"
              className="flex h-10 w-11 items-center justify-center text-ink hover:bg-surface"
              aria-label="Zoom out"
              onClick={() => mapRef.current?.raw?.setZoom?.(mapRef.current.raw.getZoom() - 1)}
            >
              <Minus size={16} />
            </button>
          </div>
        </div>

        <BottomSheet
          expanded={expanded}
          onToggle={(next) => {
            setExpanded(next);
            invalidate();
          }}
          peekHeight="44dvh"
          onResize={invalidate}
          footer={
            <Button block size="lg" onClick={seeEstimate} disabled={!drop} icon={Bike}>
              {drop ? 'See estimate' : 'Choose a destination'}
            </Button>
          }
        >
          <div className="space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <Badge tone="brand">
                  <Flame size={11} /> Sweet price
                </Badge>
                {nearby.freeCount > 0 ? (
                  <Badge tone="success" dot>
                    {nearby.freeCount} nearby
                  </Badge>
                ) : null}
              </div>
              <h2 className="mt-2 text-xl font-black tracking-tight">Where are you going?</h2>
              <p className="text-xs text-ink-muted">Bike taxis around Mathura — fares in ₹, metered in paise.</p>
            </div>

            <div className="rounded-2xl border border-line bg-white px-4 shadow-card">
              <div className="flex items-center gap-4">
                <div className="flex flex-col items-center self-stretch py-4">
                  <span className="h-2.5 w-2.5 rounded-full bg-success" />
                  <span className="my-1 w-px flex-1 border-l border-dashed border-line-strong" />
                  <span className="h-2.5 w-2.5 rounded-full bg-danger" />
                </div>
                <div className="min-w-0 flex-1 divide-y divide-line">
                  <LocationRow kind="pickup" value={pickup} placeholder="Set pickup" locating={locating} onLocate={() => locate()} onSearch={() => setEditing('pickup')} />
                  <LocationRow kind="drop" value={drop} placeholder="Where to?" onSearch={() => setEditing('drop')} onClear={clearDrop} />
                </div>
              </div>
            </div>

            {editing ? (
              <div className="animate-slide-up">
                <SearchBox
                  autoFocus
                  compact
                  placeholder={editing === 'pickup' ? 'Search a pickup point' : 'Search destination'}
                  onSelect={editing === 'pickup' ? choosePickup : chooseDrop}
                />
                <button type="button" onClick={() => setEditing(null)} className="mt-2 text-[11px] font-semibold text-ink-muted">
                  Cancel
                </button>
              </div>
            ) : null}

            {!editing ? (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-muted">
                  <Flame size={12} /> Popular in Mathura
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                  {POPULAR_PLACES.map((place) => (
                    <button
                      key={place.label}
                      type="button"
                      onClick={() => selectPopular(place)}
                      className="chip shrink-0 whitespace-nowrap"
                    >
                      <MapPin size={12} className="text-danger" />
                      {place.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {recent.length && !editing ? (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-ink-muted">
                  <Clock3 size={12} /> Recent places
                </p>
                <div className="flex flex-wrap gap-2">
                  {recent.map((place, i) => (
                    <button
                      key={`${place.lat}-${place.lng}-${i}`}
                      type="button"
                      onClick={() => chooseDrop(place)}
                      className="chip max-w-full"
                    >
                      <MapPin size={12} className="shrink-0 text-danger" />
                      <span className="max-w-[150px] truncate">{shortLabel(placeLabel(place))}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {!editing ? (
              <div className="grid grid-cols-3 gap-2">
                {[
                  { icon: HomeIcon, label: 'Home', to: '/rider/history' },
                  { icon: Bike, label: 'My rides', to: '/rider/history' },
                  { icon: WalletIcon, label: 'Wallet', to: '/rider/wallet' },
                ].map((q) => (
                  <Link
                    key={q.label}
                    to={q.to}
                    className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-white py-3 text-[11px] font-bold shadow-card transition hover:-translate-y-0.5 hover:shadow-float"
                  >
                    <q.icon size={17} strokeWidth={2.3} />
                    {q.label}
                  </Link>
                ))}
              </div>
            ) : null}

            <div className="flex items-center justify-between rounded-2xl bg-surface-sunken px-3.5 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Bike size={15} />
                {nearbyState.loading ? (
                  <span className="skeleton h-3.5 w-36" />
                ) : nearbyState.error ? (
                  <span className="text-ink-muted">Nearby captains unavailable</span>
                ) : (
                  <span>{nearby.freeCount} free captain{nearby.freeCount === 1 ? '' : 's'} nearby</span>
                )}
              </div>
              <button
                type="button"
                className="icon-btn h-8 w-8 border-0 shadow-none"
                aria-label="Refresh nearby captains"
                onClick={() => loadNearby(pickup || DEFAULT_CENTER)}
              >
                <RefreshCw size={13} className={nearbyState.loading ? 'animate-spin' : ''} />
              </button>
            </div>
            <p className="pb-1 text-center text-[10px] text-ink-muted">
              Dots are geohash6 cell counts — approximate areas, never exact captain positions.
            </p>
          </div>
        </BottomSheet>
      </div>
    </Layout>
  );
}
