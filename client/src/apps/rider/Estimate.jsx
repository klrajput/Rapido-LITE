import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Banknote,
  Loader2,
  RefreshCw,
  Route as RouteIcon,
  ShieldAlert,
  TriangleAlert,
  Wallet as WalletIcon,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import BottomSheet from '../../components/BottomSheet.jsx';
import FareBreakdown from '../../components/FareBreakdown.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import { Skeleton } from '../../components/Skeleton.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import PinLayer from '../../map/PinLayer.jsx';
import RoutePolyline from '../../map/RoutePolyline.jsx';
import { reverseGeocode } from '../../map/SearchBox.jsx';
import { formatDistance, formatDuration } from '../../lib/geo.js';
import { formatRupees } from '../../lib/money.js';
import useRide from '../../store/ride.js';
import useAuth from '../../store/auth.js';

const ROUTE_KEY = 'rapido_last_route';

const readRoute = (state) => {
  if (state?.pickup && state?.drop) return state;
  try {
    const raw = sessionStorage.getItem(ROUTE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.pickup && parsed?.drop ? parsed : null;
  } catch {
    return null;
  }
};

const toPoint = (place) => ({ lat: Number(place.lat), lng: Number(place.lng), address: place.address || place.label });

export default function Estimate() {
  const navigate = useNavigate();
  const location = useLocation();
  const getEstimate = useRide((s) => s.getEstimate);
  const bookRide = useRide((s) => s.bookRide);
  const user = useAuth((s) => s.user);

  const initial = useMemo(() => readRoute(location.state), [location.state]);
  const mapRef = useRef(null);
  const requestId = useRef(0);
  const [pickup, setPickup] = useState(initial ? toPoint(initial.pickup) : null);
  const [drop, setDrop] = useState(initial ? toPoint(initial.drop) : null);
  const [paymentMethod, setPaymentMethod] = useState('WALLET');
  const [estimate, setEstimate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [booking, setBooking] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);

  useEffect(() => {
    if (!initial) {
      toast.error('Choose a pickup and destination first');
      navigate('/rider', { replace: true });
    }
  }, [initial, navigate]);

  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!pickup || !drop) return;
      const id = ++requestId.current;
      if (quiet) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const data = await getEstimate({
          pickup: { lat: pickup.lat, lng: pickup.lng, address: pickup.address },
          drop: { lat: drop.lat, lng: drop.lng, address: drop.address },
          paymentMethod,
        });
        if (id !== requestId.current) return;
        setEstimate(data);
      } catch (err) {
        if (id !== requestId.current) return;
        setEstimate(null);
        setError(err);
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [pickup?.lat, pickup?.lng, pickup?.address, drop?.lat, drop?.lng, drop?.address, paymentMethod, getEstimate]
  );

  useEffect(() => {
    load({ quiet: Boolean(estimate) });
  }, [pickup?.lat, pickup?.lng, drop?.lat, drop?.lng, paymentMethod]);

  const onDragEnd = async (kind, latlng) => {
    setPinBusy(true);
    try {
      const place = await reverseGeocode(latlng.lat, latlng.lng);
      const next = { lat: latlng.lat, lng: latlng.lng, address: place.label };
      if (kind === 'pickup') setPickup(next);
      else setDrop(next);
      toast.success(`${kind === 'pickup' ? 'Pickup' : 'Drop'} pin moved`);
    } finally {
      setPinBusy(false);
    }
  };

  const book = async () => {
    if (!estimate?.estimateId) return toast.error('Estimate not ready — please retry');
    setBooking(true);
    try {
      const ride = await bookRide({ estimateId: estimate.estimateId, paymentMethod });
      if (!ride?.id) throw new Error('Booking response had no ride id');
      toast.success('Ride requested — finding a captain');
      navigate(`/rider/ride/${ride.id}`);
    } catch (err) {
      toast.error(err?.message || 'Could not book the ride');
    } finally {
      setBooking(false);
    }
  };

  const outOfArea = error?.code === 'OUT_OF_SERVICE_AREA';
  const routeGeometry = estimate?.route?.geometry;
  const distanceM = estimate?.route?.distanceM ?? estimate?.distanceM;
  const durationS = estimate?.route?.durationS ?? estimate?.durationS;
  const approximate = Boolean(estimate) && (estimate?.routingSource === 'HAVERSINE' || !routeGeometry);

  const bounds = useMemo(() => {
    if (!pickup || !drop) return null;
    return [
      [pickup.lat, pickup.lng],
      [drop.lat, drop.lng],
    ];
  }, [pickup, drop]);

  const center = pickup || drop || { lat: 27.4924, lng: 77.6737 };

  return (
    <Layout
      bare
      title="Confirm ride"
      subtitle={loading ? 'Calculating fare…' : 'Check your route and fare'}
      className="h-[100dvh] max-h-[100dvh] overflow-hidden"
      headerRight={
        <button
          type="button"
          onClick={() => navigate('/rider')}
          className="rounded-full p-2 hover:bg-neutral-100"
          aria-label="Back to home"
        >
          <ArrowLeft size={18} />
        </button>
      }
    >
      <div className="absolute inset-0">
        <BaseMap
          center={center}
          zoom={14}
          bounds={bounds}
          onReady={(map) => {
            mapRef.current = map;
          }}
        >
          <RoutePolyline geometry={routeGeometry} positions={pickup && drop ? [[pickup.lat, pickup.lng], [drop.lat, drop.lng]] : []} dashed={!routeGeometry} color={routeGeometry ? '#2563EB' : '#9CA3AF'} />
          <PinLayer pickup={pickup} drop={drop} onDragEnd={onDragEnd} />
        </BaseMap>
      </div>

      {refreshing ? (
        <div className="absolute inset-x-3 top-3 z-[450] flex items-center justify-center gap-2 rounded-full bg-ink/90 px-3 py-1.5 text-xs font-semibold text-white">
          <Loader2 size={13} className="animate-spin" /> Updating fare…
        </div>
      ) : null}

      <BottomSheet
        expanded
        onResize={() => mapRef.current?.invalidateSize({ pan: false })}
        footer={
          <button
            type="button"
            className="btn-primary w-full"
            onClick={book}
            disabled={booking || !estimate?.estimateId || outOfArea || loading}
          >
            {booking ? <Loader2 size={16} className="animate-spin" /> : null}
            {booking
              ? 'Requesting ride…'
              : estimate?.fare
                ? `Book for ${formatRupees(estimate.fare.total)}`
                : error
                  ? 'Retry estimate'
                  : 'Book ride'}
          </button>
        }
      >
        <div className="space-y-3">
          {pinBusy ? (
            <p className="flex items-center gap-1 text-[11px] text-neutral-500">
              <Loader2 size={11} className="animate-spin" /> Moving pin &amp; re-estimating…
            </p>
          ) : null}

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-success" />
              <span className="w-9 shrink-0 text-neutral-500">Pickup</span>
              <span className="truncate font-medium">{pickup?.address || 'Pickup'}</span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-danger" />
              <span className="w-9 shrink-0 text-neutral-500">Drop</span>
              <span className="truncate font-medium">{drop?.address || 'Destination'}</span>
            </div>
            <p className="pt-1 text-[10px] text-neutral-500">Drag the P / D pins to adjust and reverse-geocode.</p>
          </div>

          {approximate ? (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              <span>Approximate route — routing service is unavailable, distance and ETA use the straight-line fallback.</span>
            </div>
          ) : null}

          {loading && !estimate ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : error ? (
            outOfArea ? (
              <div className="card space-y-2 border border-red-200 text-center" role="alert">
                <ShieldAlert className="mx-auto text-danger" size={22} />
                <p className="text-sm font-semibold text-danger">Pickup outside service area</p>
                <p className="text-xs text-neutral-500">
                  {error.message || 'We currently serve the Mathura / GLA University area only.'}
                </p>
                <button type="button" className="btn-secondary mx-auto mt-1" onClick={() => navigate('/rider')}>
                  Change pickup
                </button>
              </div>
            ) : (
              <ErrorState
                error={error}
                title="Could not calculate the fare"
                onRetry={() => load()}
                action={
                  <button type="button" className="text-xs font-semibold text-route" onClick={() => navigate('/rider')}>
                    Change route
                  </button>
                }
              />
            )
          ) : estimate ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-neutral-100 p-2.5">
                  <p className="text-[10px] uppercase tracking-wide text-neutral-500">Distance</p>
                  <p className="text-sm font-bold">{formatDistance(distanceM || 0)}</p>
                </div>
                <div className="rounded-xl bg-neutral-100 p-2.5">
                  <p className="text-[10px] uppercase tracking-wide text-neutral-500">ETA</p>
                  <p className="flex items-center gap-1 text-sm font-bold">
                    <RouteIcon size={14} /> {formatDuration(durationS || 0)}
                  </p>
                </div>
              </div>

              <FareBreakdown
                fare={estimate.fare}
                distanceM={distanceM}
                durationS={durationS}
                paymentMethod={paymentMethod}
              />

              <div>
                <p className="label">Payment method</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'WALLET', label: 'Wallet', Icon: WalletIcon, hint: `Balance ${formatRupees(user?.walletPaise ?? 0)}` },
                    { id: 'CASH', label: 'Cash', Icon: Banknote, hint: 'Pay the captain' },
                  ].map(({ id, label, Icon, hint }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPaymentMethod(id)}
                      aria-pressed={paymentMethod === id}
                      className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2 text-xs font-semibold transition active:scale-[0.99] ${
                        paymentMethod === id ? 'border-ink bg-brand/20' : 'border-neutral-200 bg-white text-neutral-600'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-sm">
                        <Icon size={15} /> {label}
                      </span>
                      <span className="text-[10px] font-normal text-neutral-500">{hint}</span>
                    </button>
                  ))}
                </div>
              </div>

              <p className="flex items-center gap-1 text-[10px] text-neutral-500">
                <RefreshCw size={10} /> Estimate locks for 5 minutes. Server recomputes the final fare.
              </p>
            </>
          ) : null}
        </div>
      </BottomSheet>
    </Layout>
  );
}
