import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Bike,
  Clock3,
  Crosshair,
  History as HistoryIcon,
  MapPin,
  Navigation,
  RefreshCw,
  Wallet as WalletIcon,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import BottomSheet from '../../components/BottomSheet.jsx';
import SearchBox from '../../map/SearchBox.jsx';
import { reverseGeocode } from '../../map/SearchBox.jsx';
import BaseMap, { DEFAULT_CENTER } from '../../map/BaseMap.jsx';
import NearbyCaptains from '../../map/NearbyCaptains.jsx';
import PinLayer from '../../map/PinLayer.jsx';
import api from '../../lib/api.js';
import { formatRupees } from '../../lib/money.js';
import useAuth from '../../store/auth.js';
import useRide from '../../store/ride.js';
import { Skeleton } from '../../components/Skeleton.jsx';

const RECENT_KEY = 'rapido_recent_places';
const ROUTE_KEY = 'rapido_last_route';
const ACTIVE_STATUSES = ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'];

const readRecent = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
};

const placeLabel = (place) => place?.address || place?.label || 'Pinned location';

export default function Home() {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const fetchActive = useRide((s) => s.fetchActive);

  const mapRef = useRef(null);
  const mountedRef = useRef(true);
  const [expanded, setExpanded] = useState(true);
  const [pickup, setPickup] = useState(null);
  const [drop, setDrop] = useState(null);
  const [recent, setRecent] = useState(readRecent);
  const [nearby, setNearby] = useState({ cells: [], freeCount: 0 });
  const [nearbyState, setNearbyState] = useState({ loading: true, error: null });
  const [activeRide, setActiveRide] = useState(null);
  const [locating, setLocating] = useState(false);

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

  // Pickup auto-geolocates once on mount; nearby dots then refresh every 15 s.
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
    saveRecent(next);
    toast.success('Destination set');
  };

  const choosePickup = (place) => {
    const next = { lat: Number(place.lat), lng: Number(place.lng), address: place.label || place.address };
    setPickup(next);
    toast.success('Pickup updated');
  };

  const clearDrop = () => {
    setDrop(null);
    sessionStorage.removeItem(ROUTE_KEY);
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
  const mapBounds = useMemo(() => {
    if (pickup && drop) {
      return [
        [pickup.lat, pickup.lng],
        [drop.lat, drop.lng],
      ];
    }
    return null;
  }, [pickup, drop]);

  return (
    <Layout
      bare
      title="Rapido-lite"
      subtitle={user?.name ? `Hi ${user.name} · bike taxi in Mathura` : 'Bike taxi · Mathura'}
      className="h-[100dvh] max-h-[100dvh] overflow-hidden"
      headerRight={
        <div className="flex shrink-0 items-center gap-1">
          <Link to="/rider/history" className="rounded-full p-2 hover:bg-neutral-100" aria-label="Ride history">
            <HistoryIcon size={18} />
          </Link>
          <Link to="/rider/wallet" className="flex items-center gap-1 rounded-full bg-brand/20 px-2.5 py-1.5 text-xs font-bold">
            <WalletIcon size={14} />
            {formatRupees(user?.walletPaise ?? 0)}
          </Link>
        </div>
      }
    >
      <div className="absolute inset-0">
        <BaseMap
          center={mapCenter}
          zoom={15}
          bounds={mapBounds}
          onReady={(map) => {
            mapRef.current = map;
          }}
        >
          <NearbyCaptains cells={nearby.cells} />
          <PinLayer pickup={pickup} drop={drop} draggable={false} />
        </BaseMap>
      </div>

      <div className="pointer-events-none absolute inset-x-3 top-3 z-[450] space-y-2">
        <div className="pointer-events-auto rounded-2xl bg-white/95 p-2 shadow-lg backdrop-blur">
          <SearchBox placeholder="Where to?" onSelect={chooseDrop} />
        </div>
        {drop ? (
          <div className="pointer-events-auto mx-auto flex w-fit max-w-full items-center gap-2 rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white shadow">
            <MapPin size={13} className="shrink-0 text-brand" />
            <span className="max-w-[220px] truncate">{placeLabel(drop)}</span>
            <button type="button" onClick={clearDrop} className="text-brand" aria-label="Clear destination">
              ✕
            </button>
          </div>
        ) : null}
        {activeRide ? (
          <Link
            to={`/rider/ride/${activeRide.id}`}
            className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-brand bg-brand/95 px-3 py-2 text-xs font-bold shadow"
          >
            <Bike size={15} />
            <span className="flex-1 truncate">Ride {activeRide.status.toLowerCase()} — tap to track</span>
            <Navigation size={14} />
          </Link>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => locate()}
        disabled={locating}
        aria-label="Use my current location"
        className={`absolute right-3 z-[450] flex h-11 w-11 items-center justify-center rounded-full border border-neutral-200 bg-white shadow-lg transition active:scale-95 disabled:opacity-60 ${
          expanded ? 'bottom-[calc(72dvh+12px)]' : 'bottom-[calc(34dvh+12px)]'
        }`}
      >
        <Crosshair size={19} className={locating ? 'animate-spin text-neutral-400' : 'text-ink'} />
      </button>

      <BottomSheet
        expanded={expanded}
        onToggle={(next) => {
          setExpanded(next);
          setTimeout(() => mapRef.current?.invalidateSize({ pan: false }), 400);
        }}
        onResize={() => mapRef.current?.invalidateSize({ pan: false })}
        footer={
          <button type="button" className="btn-primary w-full" onClick={seeEstimate} disabled={!drop}>
            {drop ? `See estimate · ${placeLabel(drop).slice(0, 22)}` : 'Choose a destination'}
          </button>
        }
      >
        <div className="space-y-3">
          <div>
            <p className="text-lg font-bold leading-tight">Where are you going?</p>
            <p className="text-xs text-neutral-500">Pickup auto-locates. Drag pins on the map to fine-tune.</p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-success" />
              <span className="label mb-0">Pickup</span>
              <button
                type="button"
                className="ml-auto flex items-center gap-1 text-[11px] font-semibold text-route"
                onClick={() => locate()}
                disabled={locating}
              >
                <Crosshair size={12} /> {locating ? 'Locating…' : 'Locate me'}
              </button>
            </div>
            <p className="truncate rounded-xl bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
              {pickup ? placeLabel(pickup) : locating ? 'Finding your location…' : 'Pickup not set'}
            </p>
            <SearchBox placeholder="Or search a different pickup" onSelect={choosePickup} compact />
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-danger" />
              <span className="label mb-0">Drop</span>
            </div>
            {drop ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2">
                <span className="truncate text-xs text-neutral-700">{placeLabel(drop)}</span>
                <button type="button" onClick={clearDrop} className="shrink-0 text-[11px] font-semibold text-danger">
                  Change
                </button>
              </div>
            ) : (
              <SearchBox placeholder="Where to?" onSelect={chooseDrop} compact />
            )}
          </div>

          <div className="rounded-xl bg-neutral-50 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Bike size={14} className="text-ink" />
              {nearbyState.loading ? (
                <Skeleton className="h-3.5 w-36" />
              ) : nearbyState.error ? (
                <span className="text-neutral-500">Nearby captains unavailable</span>
              ) : (
                <span>
                  {nearby.freeCount} free captain{nearby.freeCount === 1 ? '' : 's'} nearby
                </span>
              )}
              <button
                type="button"
                className="ml-auto rounded-full p-1 text-neutral-500 hover:bg-white"
                aria-label="Refresh nearby captains"
                onClick={() => loadNearby(pickup || DEFAULT_CENTER)}
              >
                <RefreshCw size={12} />
              </button>
            </div>
            <p className="mt-1 text-[10px] leading-snug text-neutral-500">
              Dots are geohash6 cell counts — approximate areas, never exact captain positions.
            </p>
            {nearbyState.error ? (
              <button
                type="button"
                className="mt-1 text-[11px] font-semibold text-route"
                onClick={() => loadNearby(pickup || DEFAULT_CENTER)}
              >
                Retry nearby
              </button>
            ) : null}
          </div>

          <div>
            <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-neutral-500">
              <Clock3 size={12} /> Recent places
            </p>
            {recent.length ? (
              <div className="flex flex-wrap gap-2">
                {recent.map((place, i) => (
                  <button
                    key={`${place.lat}-${place.lng}-${i}`}
                    type="button"
                    onClick={() => chooseDrop(place)}
                    className="flex max-w-full items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1.5 text-[11px] active:scale-95"
                  >
                    <MapPin size={11} className="shrink-0 text-danger" />
                    <span className="max-w-[170px] truncate">{placeLabel(place)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-neutral-500">
                No recent places yet — search a destination and it will show up here.
              </p>
            )}
          </div>
        </div>
      </BottomSheet>
    </Layout>
  );
}
