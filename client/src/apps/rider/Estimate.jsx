import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Banknote,
  Bike,
  Clock3,
  Loader2,
  Move,
  Route as RouteIcon,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
  Wallet as WalletIcon,
  Zap,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import BottomSheet from '../../components/BottomSheet.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import PinLayer from '../../map/PinLayer.jsx';
import RoutePolyline from '../../map/RoutePolyline.jsx';
import { reverseGeocode } from '../../map/SearchBox.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import { formatDistance, formatDuration } from '../../lib/geo.js';
import { formatRupees } from '../../lib/money.js';
import useRide from '../../store/ride.js';
import useAuth from '../../store/auth.js';
import { ErrorNotice, FareRows, PlaceTimeline, SectionLabel } from './components.jsx';

const ROUTE_KEY = 'rapido_last_route';

const PAY_OPTIONS = [
  { value: 'WALLET', label: 'Wallet', icon: WalletIcon },
  { value: 'CASH', label: 'Cash', icon: Banknote },
];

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
  const [sheetExpanded, setSheetExpanded] = useState(true);

  useEffect(() => {
    if (!initial) {
      toast.error('Choose a pickup and destination first');
      navigate('/rider', { replace: true });
    }
  }, [initial, navigate]);

  const invalidate = useCallback(() => {
    setTimeout(() => mapRef.current?.invalidateSize?.({ pan: false }), 60);
  }, []);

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
  const surge = Number(estimate?.surge ?? estimate?.fare?.surge ?? 1);
  const walletBalance = user?.walletPaise ?? 0;
  const walletShort = Boolean(estimate?.fare) && walletBalance < estimate.fare.total;

  const bounds = useMemo(() => {
    if (!pickup || !drop) return null;
    return [
      [pickup.lat, pickup.lng],
      [drop.lat, drop.lng],
    ];
  }, [pickup, drop]);

  const center = pickup || drop || { lat: 27.4924, lng: 77.6737 };

  const onPrimary = () => {
    if (outOfArea) return navigate('/rider');
    if (estimate?.estimateId) return book();
    return load();
  };

  const primaryLabel = booking
    ? 'Requesting ride…'
    : estimate?.fare
      ? `Book bike taxi · ${formatRupees(estimate.fare.total)}`
      : outOfArea
        ? 'Change pickup'
        : error
          ? 'Retry estimate'
          : 'Book bike taxi';
  const primaryDisabled = booking || loading || (!estimate?.estimateId && !error);

  const footer = (
    <div className="space-y-1.5 pb-9 md:pb-0">
      <Button block size="lg" loading={booking} onClick={onPrimary} disabled={primaryDisabled}>
        {primaryLabel}
      </Button>
      <p className="text-center text-[10px] font-medium text-ink-muted">
        Fare locked for 5 minutes · the server recomputes the final fare
      </p>
    </div>
  );

  return (
    <Layout bare back="/rider" title="Confirm ride" subtitle={loading ? 'Calculating your fare…' : 'Review route, fare and payment'}>
      <div className="relative h-full w-full overflow-hidden bg-surface-sunken">
        <div className="absolute inset-0">
          <BaseMap
            center={center}
            zoom={14}
            bounds={bounds}
            onReady={(map) => {
              mapRef.current = map;
            }}
          >
            <RoutePolyline
              geometry={routeGeometry}
              positions={pickup && drop ? [[pickup.lat, pickup.lng], [drop.lat, drop.lng]] : []}
              dashed={!routeGeometry}
              color={routeGeometry ? '#2563EB' : '#9CA3AF'}
            />
            <PinLayer pickup={pickup} drop={drop} onDragEnd={onDragEnd} />
          </BaseMap>
        </div>

        {/* Floating route summary + live re-estimate chips */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[450] flex flex-col items-start gap-2 md:w-[380px]">
          {estimate?.fare ? (
            <div className="pointer-events-auto flex w-full items-center gap-2.5 rounded-2xl border border-line bg-white/95 px-3.5 py-2.5 shadow-float backdrop-blur">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-ink">
                <RouteIcon size={15} strokeWidth={2.6} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-ink-muted">Your route</p>
                <p className="truncate text-xs font-bold">
                  {formatDistance(distanceM || 0)} · {formatDuration(durationS || 0)}
                  {surge > 1 ? ` · ${surge.toFixed(2)}× surge` : ''}
                </p>
              </div>
              <p className="shrink-0 text-base font-black tracking-tight">{formatRupees(estimate.fare.total)}</p>
            </div>
          ) : null}
          {refreshing || pinBusy ? (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[11px] font-bold text-white shadow-float">
              <Loader2 size={11} className="animate-spin text-brand" />
              {pinBusy ? 'Moving pin & re-estimating…' : 'Updating fare…'}
            </div>
          ) : null}
        </div>

        <BottomSheet
          expanded={sheetExpanded}
          onToggle={(next) => {
            setSheetExpanded(next);
            invalidate();
          }}
          onResize={invalidate}
          peekHeight="44dvh"
          footer={footer}
        >
          <div className="space-y-3 pb-1">
            {loading && !estimate ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2">
                    <span className="skeleton block h-2.5 w-20" />
                    <span className="skeleton block h-8 w-32" />
                    <span className="skeleton block h-2.5 w-36" />
                  </div>
                  <span className="skeleton h-6 w-24 rounded-full" />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="skeleton block h-[62px] rounded-2xl" />
                  ))}
                </div>
                <span className="skeleton block h-[84px] rounded-2xl" />
                <span className="skeleton block h-44 rounded-2xl" />
              </div>
            ) : error ? (
              outOfArea ? (
                <div className="rounded-3xl border border-danger/20 bg-danger-soft/60 p-5 text-center" role="alert">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-danger shadow-card">
                    <ShieldAlert size={22} strokeWidth={2.3} />
                  </span>
                  <p className="mt-2 text-sm font-black tracking-tight">Pickup outside service area</p>
                  <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-ink-muted">
                    {error.message || 'We currently serve the Mathura / GLA University area only.'}
                  </p>
                  <Button variant="secondary" className="mt-3" onClick={() => navigate('/rider')}>
                    Change pickup
                  </Button>
                </div>
              ) : (
                <ErrorNotice
                  error={error}
                  title="Could not calculate the fare"
                  onRetry={() => load()}
                  action={
                    <button type="button" className="text-xs font-bold text-route" onClick={() => navigate('/rider')}>
                      Change route
                    </button>
                  }
                />
              )
            ) : estimate ? (
              <>
                {/* Headline fare */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-muted">
                      <Bike size={12} strokeWidth={2.6} /> Bike taxi
                    </p>
                    <p className="mt-1 text-3xl font-black leading-none tracking-tight">{formatRupees(estimate.fare?.total)}</p>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      {surge > 1 ? `Surge ${surge.toFixed(2)}× applied right now` : 'Sweet price · no hidden charges'}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge tone="brand">
                      <Zap size={11} /> Locked 5 min
                    </Badge>
                    {approximate ? (
                      <Badge tone="warning">Approx route</Badge>
                    ) : estimate?.routingSource ? (
                      <Badge tone="soft">{estimate.routingSource}</Badge>
                    ) : null}
                  </div>
                </div>

                {/* Distance / ETA / payment glance */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Distance', value: formatDistance(distanceM || 0), Icon: RouteIcon },
                    { label: 'ETA', value: formatDuration(durationS || 0), Icon: Clock3 },
                    {
                      label: 'Pay via',
                      value: paymentMethod === 'WALLET' ? 'Wallet' : 'Cash',
                      Icon: paymentMethod === 'WALLET' ? WalletIcon : Banknote,
                    },
                  ].map(({ label, value, Icon }) => (
                    <div key={label} className="rounded-2xl bg-surface-sunken px-2.5 py-2.5">
                      <p className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.12em] text-ink-muted">
                        <Icon size={10} strokeWidth={2.6} /> {label}
                      </p>
                      <p className="mt-0.5 truncate text-[13px] font-black tracking-tight">{value}</p>
                    </div>
                  ))}
                </div>

                {/* Route */}
                <div>
                  <SectionLabel
                    icon={Move}
                    right={<span className="text-[10px] font-semibold text-ink-muted">Drag pins to adjust</span>}
                  >
                    Your route
                  </SectionLabel>
                  <PlaceTimeline className="mt-2" pickup={pickup?.address} drop={drop?.address} />
                </div>

                {approximate ? (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-brand-300 bg-brand-50 p-3 text-[11px] leading-snug text-brand-800">
                    <TriangleAlert size={15} className="mt-0.5 shrink-0" strokeWidth={2.4} />
                    <span>
                      Approximate route — the routing service is unavailable, so distance and ETA use the straight-line
                      fallback.
                    </span>
                  </div>
                ) : null}

                <FareRows fare={estimate.fare} paymentMethod={paymentMethod} />

                {/* Payment */}
                <div>
                  <SectionLabel icon={WalletIcon}>Pay with</SectionLabel>
                  <Segmented className="mt-2" options={PAY_OPTIONS} value={paymentMethod} onChange={setPaymentMethod} />
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-muted">
                    {paymentMethod === 'WALLET' ? (
                      <>
                        <WalletIcon size={11} />
                        Wallet balance {formatRupees(walletBalance)}
                        {walletShort ? ` · short by ${formatRupees(estimate.fare.total - walletBalance)}` : ''}
                      </>
                    ) : (
                      <>
                        <Banknote size={11} /> Pay the captain directly in cash after the ride.
                      </>
                    )}
                  </p>
                  {paymentMethod === 'WALLET' && walletShort ? (
                    <p className="mt-1 text-[10px] leading-snug text-brand-700">
                      A short wallet is flagged as cash due after the trip — top up in the Wallet tab to avoid it.
                    </p>
                  ) : null}
                </div>

                <div className="flex items-start gap-2 rounded-2xl border border-dashed border-line-strong bg-surface px-3 py-2.5 text-[10px] leading-snug text-ink-muted">
                  <Sparkles size={13} className="mt-0.5 shrink-0 text-brand-600" strokeWidth={2.4} />
                  <span>
                    Every ride is metered in paise and capped by admin surge settings. Your estimate locks for 5 minutes;
                    the server recomputes the final fare.
                  </span>
                </div>
              </>
            ) : null}
          </div>
        </BottomSheet>
      </div>
    </Layout>
  );
}
