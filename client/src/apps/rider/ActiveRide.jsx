import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Circle } from 'react-leaflet';
import {
  Bike,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin,
  MessageCircle,
  Moon,
  Navigation,
  Phone,
  Radio,
  Share2,
  ShieldAlert,
  Siren,
  Star,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import BottomSheet from '../../components/BottomSheet.jsx';
import StarRating from '../../components/StarRating.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import GlidingMarker from '../../map/GlidingMarker.jsx';
import RoutePolyline from '../../map/RoutePolyline.jsx';
import PinLayer from '../../map/PinLayer.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { connectSocket, getSocket } from '../../lib/socket.js';
import api from '../../lib/api.js';
import { formatRupees, formatDate } from '../../lib/money.js';
import { formatDistance, formatDuration } from '../../lib/geo.js';
import cn from '../../lib/cn.js';
import useRide from '../../store/ride.js';
import {
  CaptainAvatar,
  EmptyNotice,
  ErrorNotice,
  FareRows,
  MapPill,
  Notice,
  PlaceTimeline,
  SectionLabel,
  StatusBadge,
  StatusStepper,
} from './components.jsx';

const ACTIVE = ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'];
const CAPTAIN_STATES = ['ACCEPTED', 'ARRIVED', 'STARTED'];
const ROUTE_KEY = 'rapido_last_route';
const SIGNAL_TIMEOUT_MS = 30000;
const CANCEL_FEE_WINDOW_MS = 120000;

const STATUS_TEXT = {
  REQUESTED: 'Finding a captain',
  ACCEPTED: 'Captain assigned',
  ARRIVED: 'Captain has arrived',
  STARTED: 'On the way to drop',
  COMPLETED: 'Ride completed',
  CANCELLED: 'Ride cancelled',
  NO_CAPTAIN: 'No captain found',
};

const ratedKey = (id) => `rapido:rated:${id}`;
const isRated = (id) => {
  try {
    return Boolean(id) && Boolean(localStorage.getItem(ratedKey(id)));
  } catch {
    return false;
  }
};
const markRated = (id, value) => {
  try {
    localStorage.setItem(ratedKey(id), value);
  } catch {
    /* ignore storage errors */
  }
};

const pointLatLng = (place) => {
  const coords = place?.point?.coordinates;
  if (Array.isArray(coords) && coords.length === 2) return { lat: coords[1], lng: coords[0] };
  if (place && Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lng))) {
    return { lat: Number(place.lat), lng: Number(place.lng) };
  }
  return null;
};

function SearchPulse({ center }) {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPhase((p) => (p + 1) % 3), 900);
    return () => clearInterval(t);
  }, []);
  if (!center) return null;
  return [1800, 3600, 5400].map((radius, i) => {
    const active = i === phase;
    return (
      <Circle
        key={radius}
        center={[center.lat, center.lng]}
        radius={active ? radius * 1.22 : radius}
        pathOptions={{
          color: '#FFD400',
          weight: active ? 2.5 : 1,
          opacity: active ? 0.85 : 0.2,
          fillColor: '#FFD400',
          fillOpacity: active ? 0.1 : 0.02,
          dashArray: '4 7',
        }}
      />
    );
  });
}

function RideSkeleton() {
  return (
    <div className="relative h-full w-full overflow-hidden bg-surface-sunken">
      <div className="absolute inset-0 skeleton rounded-none" />
      <div className="absolute inset-x-0 bottom-0 rounded-t-[28px] border border-line bg-white p-4 pb-7 shadow-sheet md:inset-x-auto md:bottom-4 md:right-4 md:w-[420px] md:rounded-3xl">
        <div className="space-y-3">
          <div className="space-y-2">
            <span className="skeleton block h-2.5 w-24" />
            <span className="skeleton block h-6 w-2/3" />
            <span className="skeleton block h-2.5 w-1/3" />
          </div>
          <div className="flex gap-1.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className="skeleton h-6 flex-1 rounded-full" />
            ))}
          </div>
          <span className="skeleton block h-[78px] rounded-2xl" />
          <span className="skeleton block h-20 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export default function ActiveRide() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fetchRide = useRide((s) => s.fetchRide);
  const fetchActive = useRide((s) => s.fetchActive);
  const cancelRide = useRide((s) => s.cancelRide);
  const rateRide = useRide((s) => s.rateRide);
  const shareRide = useRide((s) => s.shareRide);

  const mapRef = useRef(null);
  const rideIdRef = useRef(id || null);
  const locationBaselineRef = useRef(null);
  const autoRatedRef = useRef(false);
  const lastToastedStatusRef = useRef(null);

  const [rideId, setRideId] = useState(id || null);
  const [ride, setRide] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [captainPos, setCaptainPos] = useState(null);
  const [lastLocationAt, setLastLocationAt] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [expanded, setExpanded] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [sosBusy, setSosBusy] = useState(false);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareData, setShareData] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [rated, setRated] = useState(false);
  const [ratingStars, setRatingStars] = useState(0);
  const [ratingComment, setRatingComment] = useState('');

  useEffect(() => {
    rideIdRef.current = rideId;
  }, [rideId]);

  // Reset live-tracking state when the routed ride changes.
  useEffect(() => {
    setCaptainPos(null);
    setLastLocationAt(null);
    locationBaselineRef.current = null;
    lastToastedStatusRef.current = null;
    autoRatedRef.current = false;
  }, [id]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!ratingOpen) return;
    setRatingStars(0);
    setRatingComment('');
  }, [ratingOpen]);

  // Initial load: /rides/:id when routed from booking, otherwise /rides/active.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        if (id) {
          const data = await fetchRide(id);
          if (cancelled) return;
          setRide(data);
          setRideId(data?.id || id);
          rideIdRef.current = data?.id || id;
        } else {
          const active = await fetchActive();
          if (cancelled) return;
          if (active && ACTIVE.includes(active.status)) {
            setRide(active);
            setRideId(active.id);
            rideIdRef.current = active.id;
          }
        }
      } catch (err) {
        if (cancelled) return;
        if (err?.code === 'NOT_FOUND') setNotFound(true);
        else setError(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, fetchRide, fetchActive]);

  const status = ride?.status;
  const isActive = status ? ACTIVE.includes(status) : false;

  // Poll every 2.5 s while the ride is live; the interval tears down on terminal states.
  useEffect(() => {
    if (!rideId || !(isActive || loading)) return undefined;
    let cancelled = false;
    const tick = async () => {
      try {
        const data = await fetchRide(rideId);
        if (!cancelled && data) {
          setRide(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError((prev) => prev || err);
      }
    };
    const timer = setInterval(tick, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [rideId, isActive, loading, fetchRide]);

  // Realtime: ride:update (status/OTP/captain) and ride:location (throttled by server to 2 s).
  useEffect(() => {
    const socket = getSocket() || connectSocket();
    if (!socket) return undefined;
    const onUpdate = (payload = {}) => {
      const incomingId = payload.rideId || payload.id || payload.ride?.id;
      if (rideIdRef.current && incomingId && String(incomingId) !== String(rideIdRef.current)) return;
      setRide((prev) => {
        const next = payload.ride || { status: payload.status };
        const merged = { ...(prev || {}), ...next };
        if (payload.status) merged.status = payload.status;
        if (payload.otp) merged.otp = payload.otp;
        if (payload.captain && !merged.captain) merged.captain = payload.captain;
        return merged;
      });
      if (payload.status && lastToastedStatusRef.current !== payload.status) {
        lastToastedStatusRef.current = payload.status;
        toast(`Ride update: ${STATUS_TEXT[payload.status] || payload.status}`);
      }
    };
    const onLocation = (payload = {}) => {
      if (rideIdRef.current && payload.rideId && String(payload.rideId) !== String(rideIdRef.current)) return;
      if (!Number.isFinite(Number(payload.lat)) || !Number.isFinite(Number(payload.lng))) return;
      setCaptainPos({ lat: Number(payload.lat), lng: Number(payload.lng), heading: payload.heading });
      setLastLocationAt(Date.now());
    };
    socket.on('ride:update', onUpdate);
    socket.on('ride:location', onLocation);
    if (rideId) socket.emit('ride:subscribe', { rideId });
    return () => {
      socket.off('ride:update', onUpdate);
      socket.off('ride:location', onLocation);
      if (rideId) socket.emit('ride:unsubscribe', { rideId });
    };
  }, [rideId]);

  // Location-loss baseline: start counting once a captain is assigned.
  useEffect(() => {
    if (status && CAPTAIN_STATES.includes(status)) {
      if (!locationBaselineRef.current) locationBaselineRef.current = Date.now();
    } else {
      locationBaselineRef.current = null;
    }
  }, [status]);

  // Terminal ride: one final fetch so the receipt/split is present after a socket-only transition.
  useEffect(() => {
    if (status !== 'COMPLETED' || ride?.receipt || !rideId) return undefined;
    let cancelled = false;
    fetchRide(rideId)
      .then((data) => {
        if (!cancelled && data) setRide(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status, ride?.receipt, rideId, fetchRide]);

  // Auto-open the rating dialog once per completed ride.
  useEffect(() => {
    if (status !== 'COMPLETED' || !rideId || autoRatedRef.current) return;
    autoRatedRef.current = true;
    setRated(isRated(rideId));
    if (!isRated(rideId)) setRatingOpen(true);
  }, [status, rideId]);

  const lastSeen = lastLocationAt || locationBaselineRef.current;
  const signalLost = Boolean(status && CAPTAIN_STATES.includes(status) && lastSeen && now - lastSeen > SIGNAL_TIMEOUT_MS);

  const pickupPoint = pointLatLng(ride?.pickup);
  const dropPoint = pointLatLng(ride?.drop);
  const mapCenter = captainPos || pickupPoint || { lat: 27.4924, lng: 77.6737 };
  // Fit pickup+drop; only include the live captain while they are approaching (stable map once started).
  const bounds = useMemo(() => {
    const approaching = status === 'ACCEPTED' || status === 'ARRIVED';
    const pts = [pickupPoint, dropPoint, approaching ? captainPos : null].filter(Boolean).map((p) => [p.lat, p.lng]);
    return pts.length >= 2 ? pts : null;
  }, [pickupPoint?.lat, pickupPoint?.lng, dropPoint?.lat, dropPoint?.lng, captainPos?.lat, captainPos?.lng, status]);

  const captain = ride?.captain;
  const distanceM = ride?.route?.distanceM ?? ride?.distanceM;
  const durationS = ride?.route?.durationS ?? ride?.durationS;
  const cancelFeeApplies = useMemo(() => {
    if (!ride?.acceptedAt) return false;
    return now - new Date(ride.acceptedAt).getTime() > CANCEL_FEE_WINDOW_MS;
  }, [ride?.acceptedAt, now]);

  const doCancel = useCallback(async () => {
    if (!rideId) return;
    setCancelling(true);
    try {
      await cancelRide(rideId, 'Rider cancelled from app');
      setRide((prev) => ({ ...(prev || {}), status: 'CANCELLED', cancelledBy: 'RIDER' }));
      toast.success('Ride cancelled');
      setCancelOpen(false);
    } catch (err) {
      toast.error(err?.message || 'Could not cancel the ride');
    } finally {
      setCancelling(false);
    }
  }, [rideId, cancelRide]);

  const doShare = useCallback(async () => {
    if (!rideId) return;
    setShareLoading(true);
    try {
      const data = await shareRide(rideId);
      setShareData(data);
      setShareOpen(true);
    } catch (err) {
      toast.error(err?.message || 'Could not create the share link');
    } finally {
      setShareLoading(false);
    }
  }, [rideId, shareRide]);

  const copyShare = async () => {
    const url = shareData?.url;
    if (!url) return;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      else {
        const input = document.getElementById('share-url-input');
        input?.select();
        document.execCommand('copy');
      }
      toast.success('Link copied');
    } catch {
      toast.error('Copy failed — long-press the link to copy');
    }
  };

  const doSos = async () => {
    if (!rideId) return;
    setSosBusy(true);
    try {
      await api.post(`/rides/${rideId}/sos`);
      toast.success('SOS sent — support has your live location');
      setSosOpen(false);
    } catch (err) {
      toast.error(err?.message || 'SOS could not be sent');
    } finally {
      setSosBusy(false);
    }
  };

  const submitRating = async ({ stars, comment }) => {
    if (!rideId) return;
    setRatingBusy(true);
    try {
      await rateRide(rideId, stars, comment);
      markRated(rideId, 'rated');
      setRated(true);
      setRatingOpen(false);
      toast.success('Thanks for rating your captain');
    } catch (err) {
      if (err?.code === 'RATING_EXISTS' || /already/i.test(err?.message || '')) {
        markRated(rideId, 'rated');
        setRated(true);
        setRatingOpen(false);
        toast('You already rated this ride');
      } else {
        toast.error(err?.message || 'Rating failed');
      }
    } finally {
      setRatingBusy(false);
    }
  };

  const skipRating = () => {
    if (rideId) markRated(rideId, 'skipped');
    setRatingOpen(false);
  };

  const bookAgain = () => {
    const pickup = pickupPoint ? { ...pickupPoint, address: ride?.pickup?.address } : null;
    const drop = dropPoint ? { ...dropPoint, address: ride?.drop?.address } : null;
    if (!pickup || !drop) return navigate('/rider');
    const payload = { pickup, drop };
    sessionStorage.setItem(ROUTE_KEY, JSON.stringify(payload));
    navigate('/rider/estimate', { state: payload });
  };

  const mapInstance = () => mapRef.current?.invalidateSize?.({ pan: false });

  if (loading && !ride) {
    return (
      <Layout bare back="/rider" title="Your ride" subtitle="Connecting to your captain">
        <RideSkeleton />
      </Layout>
    );
  }

  if (!ride) {
    return (
      <Layout title="Your ride" subtitle="Live tracking" back="/rider">
        {error ? (
          <ErrorNotice error={error} title="Could not load your ride" onRetry={() => window.location.reload()} />
        ) : notFound ? (
          <ErrorNotice
            error={{ code: 'NOT_FOUND', message: 'That ride could not be found.' }}
            title="Ride not found"
            onRetry={() => navigate('/rider')}
          />
        ) : (
          <EmptyNotice
            icon={Bike}
            title="No active ride"
            description="Book a bike taxi and track your captain live here."
            action={<Button onClick={() => navigate('/rider')}>Book a ride</Button>}
          />
        )}
      </Layout>
    );
  }

  const showCaptainCard = Boolean(captain) && CAPTAIN_STATES.includes(status);

  const footer = (() => {
    if (status === 'REQUESTED') {
      return (
        <Button variant="secondary" block onClick={() => setCancelOpen(true)} icon={XCircle}>
          Cancel search
        </Button>
      );
    }
    if (status === 'ACCEPTED') {
      return (
        <Button variant="secondary" block onClick={() => setCancelOpen(true)} icon={XCircle}>
          Cancel ride{cancelFeeApplies ? ' · ₹20 fee' : ''}
        </Button>
      );
    }
    if (status === 'ARRIVED' || status === 'STARTED') {
      return (
        <Button block onClick={doShare} loading={shareLoading} icon={Share2}>
          Share live trip
        </Button>
      );
    }
    if (status === 'NO_CAPTAIN') {
      return (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => navigate('/rider')}>
            Home
          </Button>
          <Button onClick={bookAgain}>Try again</Button>
        </div>
      );
    }
    if (status === 'CANCELLED') {
      return (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => navigate('/rider/history')}>
            History
          </Button>
          <Button onClick={() => navigate('/rider')}>Book again</Button>
        </div>
      );
    }
    return (
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => navigate('/rider/history')}>
          View history
        </Button>
        <Button onClick={() => navigate('/rider')}>Done</Button>
      </div>
    );
  })();

  const etaText =
    status === 'STARTED'
      ? `ETA ${formatDuration(durationS || 0)}${distanceM ? ` · ${formatDistance(distanceM)}` : ''}`
      : status === 'ACCEPTED'
        ? 'Captain arriving'
        : status === 'ARRIVED'
          ? 'Captain at pickup'
          : status === 'COMPLETED'
            ? 'Trip completed'
            : 'Finding captain';

  return (
    <Layout
      bare
      back="/rider"
      title="Your ride"
      subtitle={`${STATUS_TEXT[status] || 'Tracking'} · #${String(ride.id || '').slice(-6)}`}
    >
      <div className="relative h-full w-full overflow-hidden bg-surface-sunken">
        <div className="absolute inset-0">
          <BaseMap
            center={mapCenter}
            zoom={15}
            bounds={bounds}
            onReady={(map) => {
              mapRef.current = map;
            }}
          >
            {status !== 'COMPLETED' && status !== 'CANCELLED' ? (
              <RoutePolyline
                geometry={ride.route?.geometry}
                positions={pickupPoint && dropPoint ? [[pickupPoint.lat, pickupPoint.lng], [dropPoint.lat, dropPoint.lng]] : []}
                color={status === 'STARTED' ? '#2563EB' : '#6B7280'}
                dashed={status !== 'STARTED'}
                weight={5}
              />
            ) : null}
            {status === 'REQUESTED' ? <SearchPulse center={pickupPoint} /> : null}
            <PinLayer pickup={pickupPoint} drop={dropPoint} draggable={false} />
            {captainPos && status !== 'COMPLETED' && status !== 'CANCELLED' ? (
              <GlidingMarker
                position={captainPos}
                heading={captainPos.heading}
                durationMs={2500}
                color="#FFD400"
                label="Captain location"
              />
            ) : null}
          </BaseMap>
        </div>

        {/* Floating map overlays */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[450] flex flex-col items-start gap-2 md:right-[456px]">
          {status !== 'CANCELLED' && status !== 'NO_CAPTAIN' ? (
            <MapPill icon={Navigation} tone="dark">
              {etaText}
            </MapPill>
          ) : null}
          {signalLost ? (
            <Notice tone="warning" icon={Radio} className="w-full md:max-w-sm" title="Captain location signal lost">
              Last update was over 30 s ago — we&apos;re reconnecting.
            </Notice>
          ) : null}
          {error && ride ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="pointer-events-auto flex w-full items-start gap-2.5 rounded-2xl border border-danger/25 bg-white/95 p-3 text-left text-[11px] font-semibold text-danger shadow-float md:max-w-sm"
            >
              <ShieldAlert size={15} className="mt-0.5 shrink-0" /> Connection issue — tap to refresh.
            </button>
          ) : null}
          {status === 'ARRIVED' ? (
            <Notice tone="success" icon={CheckCircle2} className="w-full md:max-w-sm" title="Your captain has arrived">
              They&apos;re waiting at the pickup point.
            </Notice>
          ) : null}
        </div>

        <BottomSheet
          expanded={expanded}
          onToggle={(next) => {
            setExpanded(next);
            setTimeout(mapInstance, 400);
          }}
          onResize={mapInstance}
          peekHeight="34dvh"
          footer={<div className="pb-9 md:pb-0">{footer}</div>}
        >
          <div className="space-y-3.5 pb-1">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-ink-muted">
                  Ride #{String(ride.id || '').slice(-6)}
                </p>
                <h2 className="mt-0.5 text-xl font-black leading-tight tracking-tight">{STATUS_TEXT[status] || status}</h2>
                <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                  {formatDate(ride.createdAt)}
                  {captain?.name && showCaptainCard ? ` · ${captain.name}` : ''}
                </p>
              </div>
              <StatusBadge status={status} />
            </div>

            {status !== 'CANCELLED' && status !== 'NO_CAPTAIN' ? (
              <div className="rounded-2xl border border-line bg-white px-2.5 py-3 shadow-card">
                <StatusStepper status={status} />
              </div>
            ) : null}

            {/* Searching */}
            {status === 'REQUESTED' ? (
              <div className="overflow-hidden rounded-3xl border border-brand-300 bg-brand-50 p-4">
                <div className="flex items-center gap-3">
                  <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-ink">
                    <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand/60" />
                    <Loader2 size={20} className="relative animate-spin" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-black tracking-tight">Finding your captain…</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                      Offers go out nearest-first (2 / 4 / 6 km). Up to 3 minutes, then you can retry.
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-white p-3 shadow-card">
                  <span className="skeleton h-11 w-11 shrink-0 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <span className="skeleton block h-3 w-2/5" />
                    <span className="skeleton block h-2.5 w-3/5" />
                  </div>
                  <span className="skeleton h-9 w-9 shrink-0 rounded-full" />
                </div>
              </div>
            ) : null}

            {/* Captain card + OTP */}
            {showCaptainCard ? (
              <div className="animate-slide-up rounded-3xl border border-line bg-white p-4 shadow-card">
                <div className="flex items-center gap-3">
                  <CaptainAvatar name={captain?.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black tracking-tight">{captain?.name || 'Captain'}</p>
                    <p className="truncate text-[11px] text-ink-muted">
                      {captain?.vehicle?.model || 'Bike'}
                      {captain?.vehicle?.colour ? ` · ${captain.vehicle.colour}` : ''}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-ink px-1.5 py-0.5 text-[10px] font-black tracking-wider text-brand">
                        {captain?.vehicle?.number || '—'}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] font-bold">
                        <Star size={11} className="fill-brand text-brand" />
                        {Number(captain?.rating?.avg || 0).toFixed(1)}
                        <span className="font-semibold text-ink-muted">({captain?.rating?.count || 0})</span>
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => toast('Mock call: dialling your captain…')}
                      aria-label="Call captain (mock)"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-success text-white shadow-sm transition active:scale-95"
                    >
                      <Phone size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => toast('Mock message: your captain will reply here…')}
                      aria-label="Message captain (mock)"
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-ink transition active:scale-95 hover:bg-surface"
                    >
                      <MessageCircle size={16} />
                    </button>
                  </div>
                </div>

                {status === 'ACCEPTED' || status === 'ARRIVED' ? (
                  <div className="mt-3 rounded-2xl bg-ink p-3.5 text-center">
                    <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-brand">Boarding OTP</p>
                    <div className="mt-2 flex justify-center gap-1.5" aria-label={`OTP ${ride.otp || ''}`}>
                      {String(ride.otp || '••••')
                        .split('')
                        .map((digit, i) => (
                          <span
                            key={`${digit}-${i}`}
                            className="flex h-11 w-10 items-center justify-center rounded-xl bg-brand text-2xl font-black tracking-widest text-ink"
                          >
                            {digit}
                          </span>
                        ))}
                    </div>
                    <p className="mt-2 text-[10px] font-medium text-white/60">Share only after boarding — never before.</p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* STARTED trip card */}
            {status === 'STARTED' ? (
              <div className="rounded-2xl border border-line bg-white p-3.5 shadow-card">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted">
                    <Bike size={12} strokeWidth={2.6} /> On the way
                  </p>
                  <span className="badge bg-blue-50 text-route">ETA {formatDuration(durationS || 0)}</span>
                </div>
                <div className="mt-2 flex items-center gap-2 rounded-xl bg-surface px-3 py-2.5">
                  <MapPin size={13} className="shrink-0 text-danger" strokeWidth={2.6} />
                  <span className="truncate text-xs font-semibold">{ride.drop?.address || 'Destination'}</span>
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                  <Radio size={11} className={captainPos ? 'text-success' : 'text-ink-muted'} />
                  {captainPos
                    ? `Live captain location · ${lastLocationAt ? `${Math.max(0, Math.round((now - lastLocationAt) / 1000))}s ago` : 'updating'}`
                    : 'Waiting for the captain’s location…'}
                </p>
              </div>
            ) : null}

            {/* NO_CAPTAIN */}
            {status === 'NO_CAPTAIN' ? (
              <div className="rounded-3xl border border-danger/20 bg-danger-soft/60 p-4 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-danger shadow-card">
                  <XCircle size={22} strokeWidth={2.3} />
                </span>
                <p className="mt-2 text-sm font-black tracking-tight">No captain accepted in time</p>
                <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-ink-muted">
                  We tried all radii and no captain was available. Retry to search again.
                </p>
                <Button variant="secondary" className="mt-3" onClick={bookAgain}>
                  Retry booking
                </Button>
              </div>
            ) : null}

            {/* CANCELLED */}
            {status === 'CANCELLED' ? (
              <div className="rounded-3xl border border-line bg-surface p-4">
                <p className="flex items-center gap-2 text-sm font-black tracking-tight">
                  <XCircle size={16} className="text-danger" /> Ride cancelled
                </p>
                <p className="mt-1 text-[11px] leading-snug text-ink-muted">
                  {ride.cancelReason || 'Cancelled'}
                  {ride.cancelledBy ? ` · by ${String(ride.cancelledBy).toLowerCase()}` : ''}
                </p>
                {ride.cancelFeePaise ? (
                  <p className="mt-1.5 text-xs font-black text-danger">Cancellation fee {formatRupees(ride.cancelFeePaise)}</p>
                ) : null}
                {ride.cancelledAt ? <p className="mt-0.5 text-[10px] text-ink-muted">{formatDate(ride.cancelledAt)}</p> : null}
              </div>
            ) : null}

            {/* COMPLETED receipt */}
            {status === 'COMPLETED' ? (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-float">
                  <div className="pointer-events-none absolute -right-14 -top-16 h-44 w-44 rounded-full bg-success/30 blur-2xl" />
                  <div className="relative flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/60">
                        <CheckCircle2 size={12} /> Ride completed
                      </p>
                      <p className="mt-1.5 text-3xl font-black leading-none tracking-tight">
                        {formatRupees(ride.receipt?.totalPaise ?? ride.fare?.total)}
                      </p>
                      <p className="mt-1.5 text-[11px] text-white/60">
                        {ride.completedAt ? formatDate(ride.completedAt) : ''} · {String(ride.paymentMethod || 'cash').toLowerCase()} payment
                      </p>
                    </div>
                    <StatusBadge status="COMPLETED" />
                  </div>
                  <div className="relative mt-3 flex flex-wrap gap-1.5 text-[11px] text-white/70">
                    {distanceM ? (
                      <span className="rounded-full bg-white/10 px-2.5 py-1">{formatDistance(ride.actualDistanceM || distanceM)} trip</span>
                    ) : null}
                    {captain?.name ? <span className="max-w-[140px] truncate rounded-full bg-white/10 px-2.5 py-1">with {captain.name}</span> : null}
                    {Number(ride.cashDuePaise || 0) > 0 ? (
                      <span className="rounded-full bg-brand px-2.5 py-1 font-bold text-ink">
                        Cash due {formatRupees(ride.cashDuePaise)}
                      </span>
                    ) : null}
                  </div>
                </div>

                <FareRows
                  title="Receipt"
                  fare={ride.fare}
                  paymentMethod={ride.paymentMethod}
                  receipt={ride.receipt}
                />

                <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white p-4 shadow-card">
                  <div className="min-w-0">
                    <p className="text-sm font-black tracking-tight">{rated ? 'Thanks for rating' : 'Rate your captain'}</p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {rated ? 'One rating per ride.' : 'Your feedback keeps rides safe.'}
                    </p>
                  </div>
                  <Button variant="secondary" onClick={() => setRatingOpen(true)} disabled={rated} icon={Star}>
                    {rated ? 'Rated' : 'Rate'}
                  </Button>
                </div>
              </div>
            ) : null}

            {/* Trip route */}
            {status !== 'CANCELLED' && status !== 'NO_CAPTAIN' ? (
              <div className="space-y-2">
                <SectionLabel icon={MapPin}>Trip route</SectionLabel>
                <PlaceTimeline compact pickup={ride.pickup?.address} drop={ride.drop?.address} />
                {status !== 'COMPLETED' ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                    {distanceM ? <span className="rounded-full bg-surface-sunken px-2.5 py-1">{formatDistance(distanceM)} trip</span> : null}
                    {durationS ? <span className="rounded-full bg-surface-sunken px-2.5 py-1">~{formatDuration(durationS)}</span> : null}
                    <span className="rounded-full bg-surface-sunken px-2.5 py-1 uppercase">
                      {String(ride.paymentMethod || 'cash').toLowerCase()}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Live actions */}
            {isActive ? (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={doShare} loading={shareLoading} disabled={status === 'REQUESTED'} icon={Share2}>
                  Share trip
                </Button>
                <Button variant="danger" onClick={() => setSosOpen(true)} disabled={sosBusy} icon={Siren}>
                  SOS
                </Button>
              </div>
            ) : null}

            {status === 'COMPLETED' || status === 'CANCELLED' ? (
              <p className="flex items-center justify-center gap-1.5 text-[10px] text-ink-muted">
                <Moon size={10} /> Ride history is saved to your account.
              </p>
            ) : null}
          </div>
        </BottomSheet>

        {/* Cancel dialog */}
        <Modal
          open={cancelOpen}
          onClose={() => !cancelling && setCancelOpen(false)}
          title="Cancel this ride?"
          description={
            status === 'REQUESTED'
              ? 'No captain is assigned yet, so cancelling is free.'
              : 'Your captain may already be on the way to you.'
          }
          footer={
            <>
              <Button variant="secondary" className="flex-1" onClick={() => setCancelOpen(false)} disabled={cancelling}>
                Keep ride
              </Button>
              <Button variant="danger" className="flex-1" onClick={doCancel} loading={cancelling}>
                Yes, cancel
              </Button>
            </>
          }
        >
          <div
            className={cn(
              'flex items-start gap-2.5 rounded-2xl border p-3 text-[11px] leading-snug',
              cancelFeeApplies ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-success/25 bg-success-soft text-success'
            )}
          >
            <TriangleAlert size={15} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-bold">
                {cancelFeeApplies
                  ? 'A ₹20 cancellation fee may apply'
                  : status === 'REQUESTED'
                    ? 'Free cancellation'
                    : 'Cancel within 2 minutes to avoid the fee'}
              </p>
              <p className="mt-0.5 opacity-90">
                {cancelFeeApplies
                  ? 'Your captain accepted more than 2 minutes ago.'
                  : status === 'REQUESTED'
                    ? 'No captain is assigned yet.'
                    : 'A captain has accepted — cancelling within 2 minutes of acceptance is free.'}
              </p>
            </div>
          </div>
        </Modal>

        {/* SOS dialog */}
        <Modal
          open={sosOpen}
          onClose={() => !sosBusy && setSosOpen(false)}
          title="Send SOS?"
          description="This alerts support and shares your live location with them. Use only in an emergency."
          footer={
            <>
              <Button variant="secondary" className="flex-1" onClick={() => setSosOpen(false)} disabled={sosBusy}>
                Close
              </Button>
              <Button variant="danger" className="flex-1" onClick={doSos} loading={sosBusy}>
                Send SOS
              </Button>
            </>
          }
        >
          <div className="flex items-start gap-2.5 rounded-2xl border border-danger/25 bg-danger-soft p-3 text-[11px] leading-snug text-danger">
            <Siren size={15} className="mt-0.5 shrink-0" />
            <span>Support will see your ride, captain and last known location.</span>
          </div>
        </Modal>

        {/* Share dialog */}
        <Modal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          title="Share live trip"
          description="Anyone with this link can follow the captain's position until the ride ends."
          footer={
            <Button block onClick={copyShare} icon={Copy}>
              Copy link
            </Button>
          }
        >
          <input id="share-url-input" readOnly value={shareData?.url || ''} className="input text-xs" />
          {shareData?.expiresAt ? (
            <p className="mt-2 text-[10px] text-ink-muted">Link expires {formatDate(shareData.expiresAt)}.</p>
          ) : null}
        </Modal>

        {/* Rating dialog (one per ride) */}
        <Modal
          open={ratingOpen}
          onClose={skipRating}
          title="Rate your captain"
          description={captain?.name ? `How was your ride with ${captain.name}?` : 'How was your ride?'}
          footer={
            <>
              <Button variant="secondary" className="flex-1" onClick={skipRating} disabled={ratingBusy}>
                Skip
              </Button>
              <Button
                className="flex-1"
                onClick={() => submitRating({ stars: ratingStars, comment: ratingComment.trim() })}
                disabled={!ratingStars}
                loading={ratingBusy}
              >
                Submit rating
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface p-4">
              <StarRating value={ratingStars} onChange={setRatingStars} size={32} />
            </div>
            <div>
              <label className="label" htmlFor="rating-comment">
                Comment (optional)
              </label>
              <textarea
                id="rating-comment"
                className="input min-h-[84px] resize-none"
                maxLength={280}
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                placeholder="Smooth ride, polite captain…"
              />
              <p className="mt-1 text-right text-[10px] font-medium text-ink-muted">{ratingComment.length}/280</p>
            </div>
          </div>
        </Modal>
      </div>
    </Layout>
  );
}
