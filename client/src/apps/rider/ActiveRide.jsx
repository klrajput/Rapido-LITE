import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Circle } from 'react-leaflet';
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin,
  Moon,
  Phone,
  Radio,
  Share2,
  ShieldAlert,
  Star,
  Siren,
  UserRound,
  XCircle,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import BottomSheet from '../../components/BottomSheet.jsx';
import StatusTimeline from '../../components/StatusTimeline.jsx';
import FareBreakdown from '../../components/FareBreakdown.jsx';
import RatingDialog from '../../components/RatingDialog.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import Modal from '../../components/Modal.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import { SkeletonPage } from '../../components/Skeleton.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import GlidingMarker from '../../map/GlidingMarker.jsx';
import RoutePolyline from '../../map/RoutePolyline.jsx';
import PinLayer from '../../map/PinLayer.jsx';
import { connectSocket, getSocket } from '../../lib/socket.js';
import api from '../../lib/api.js';
import { formatRupees, formatDate } from '../../lib/money.js';
import { formatDistance, formatDuration } from '../../lib/geo.js';
import useRide from '../../store/ride.js';

const ACTIVE = ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'];
const CAPTAIN_STATES = ['ACCEPTED', 'ARRIVED', 'STARTED'];
const CANCEL_STATES = ['REQUESTED', 'ACCEPTED'];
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
          } else {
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
    return () => {
      socket.off('ride:update', onUpdate);
      socket.off('ride:location', onLocation);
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

  const mapInstance = () => mapRef.current?.invalidateSize({ pan: false });

  if (loading && !ride) {
    return (
      <Layout bare title="Your ride" className="h-[100dvh] max-h-[100dvh] overflow-hidden">
        <SkeletonPage cards={2} map />
      </Layout>
    );
  }

  if (!ride) {
    return (
      <Layout title="Your ride" subtitle="Ride tracking" headerRight={<BackHome navigate={navigate} />}>
        <div className="p-4">
          {error ? (
            <ErrorState error={error} onRetry={() => window.location.reload()} />
          ) : notFound ? (
            <ErrorState
              error={{ code: 'NOT_FOUND', message: 'That ride could not be found.' }}
              onRetry={() => navigate('/rider')}
              title="Ride not found"
            />
          ) : (
            <EmptyState
              title="No active ride"
              description="Book a bike taxi and track your captain live here."
              icon={Bike}
              action={
                <button type="button" className="btn-primary" onClick={() => navigate('/rider')}>
                  Book a ride
                </button>
              }
            />
          )}
        </div>
      </Layout>
    );
  }

  const showCaptainCard = Boolean(captain) && CAPTAIN_STATES.includes(status);

  const footer = (() => {
    if (status === 'REQUESTED') {
      return (
        <button type="button" className="btn-secondary w-full" onClick={() => setCancelOpen(true)}>
          <XCircle size={16} /> Cancel search
        </button>
      );
    }
    if (status === 'ACCEPTED') {
      return (
        <button type="button" className="btn-secondary w-full" onClick={() => setCancelOpen(true)}>
          <XCircle size={16} /> Cancel ride{cancelFeeApplies ? ' (₹20 fee)' : ''}
        </button>
      );
    }
    if (status === 'ARRIVED' || status === 'STARTED') {
      return (
        <button type="button" className="btn-primary w-full" onClick={doShare} disabled={shareLoading}>
          {shareLoading ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />} Share live trip
        </button>
      );
    }
    if (status === 'NO_CAPTAIN') {
      return (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-secondary" onClick={() => navigate('/rider')}>
            Home
          </button>
          <button type="button" className="btn-primary" onClick={bookAgain}>
            Try again
          </button>
        </div>
      );
    }
    if (status === 'CANCELLED') {
      return (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-secondary" onClick={() => navigate('/rider/history')}>
            History
          </button>
          <button type="button" className="btn-primary" onClick={() => navigate('/rider')}>
            Book again
          </button>
        </div>
      );
    }
    return (
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary" onClick={() => navigate('/rider/history')}>
          View history
        </button>
        <button type="button" className="btn-primary" onClick={() => navigate('/rider')}>
          Done
        </button>
      </div>
    );
  })();

  return (
    <Layout
      bare
      title="Your ride"
      subtitle={STATUS_TEXT[status] || 'Tracking'}
      className="h-[100dvh] max-h-[100dvh] overflow-hidden"
      headerRight={
        <button type="button" onClick={() => navigate('/rider')} className="rounded-full p-2 hover:bg-neutral-100" aria-label="Back home">
          <ArrowLeft size={18} />
        </button>
      }
    >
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

      <div className="pointer-events-none absolute inset-x-3 top-3 z-[450] space-y-2">
        {signalLost ? (
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 shadow">
            <Radio size={14} className="shrink-0 animate-pulse" />
            Captain location signal lost — last update over 30 s ago.
          </div>
        ) : null}
        {error && ride ? (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="pointer-events-auto flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-danger shadow"
          >
            <ShieldAlert size={14} /> Connection issue — tap to refresh
          </button>
        ) : null}
        {status === 'ARRIVED' ? (
          <div className="pointer-events-auto rounded-xl bg-success px-3 py-2 text-center text-xs font-bold text-white shadow">
            Your captain has arrived at the pickup point
          </div>
        ) : null}
      </div>

      <BottomSheet
        expanded={expanded}
        onToggle={(next) => {
          setExpanded(next);
          setTimeout(mapInstance, 400);
        }}
        onResize={mapInstance}
        footer={footer}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-base font-bold leading-tight">{STATUS_TEXT[status] || status}</p>
              <p className="text-[11px] text-neutral-500">
                Ride #{String(ride.id || '').slice(-6)} · {formatDate(ride.createdAt)}
              </p>
            </div>
            <span
              className={`badge ${
                status === 'COMPLETED'
                  ? 'bg-green-100 text-success'
                  : status === 'CANCELLED' || status === 'NO_CAPTAIN'
                    ? 'bg-red-100 text-danger'
                    : 'bg-brand/30 text-ink'
              }`}
            >
              {status}
            </span>
          </div>

          {status === 'REQUESTED' ? (
            <div className="rounded-xl bg-brand/15 p-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Loader2 size={15} className="animate-spin" /> Searching for a nearby captain…
              </p>
              <p className="mt-1 text-[11px] text-neutral-600">
                Offers go out nearest-first (2 / 4 / 6 km). Up to 3 minutes, then you can retry.
              </p>
            </div>
          ) : null}

          {status === 'NO_CAPTAIN' ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-danger">
                <XCircle size={15} /> No captain accepted in time
              </p>
              <p className="mt-1 text-[11px] text-neutral-600">
                We tried all radii and no captain was available. Retry to search again.
              </p>
              <button type="button" className="btn-secondary mt-2 w-full" onClick={bookAgain}>
                Retry booking
              </button>
            </div>
          ) : null}

          {status === 'CANCELLED' ? (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <XCircle size={15} className="text-danger" /> Ride cancelled
              </p>
              <p className="mt-1 text-[11px] text-neutral-600">
                {ride.cancelReason || 'Cancelled'} {ride.cancelledBy ? `· by ${String(ride.cancelledBy).toLowerCase()}` : ''}
              </p>
              {ride.cancelFeePaise ? (
                <p className="mt-1 text-xs font-bold text-danger">Cancellation fee {formatRupees(ride.cancelFeePaise)}</p>
              ) : null}
            </div>
          ) : null}

          {showCaptainCard ? (
            <div className="card space-y-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand text-ink">
                  <UserRound size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{captain?.name || 'Captain'}</p>
                  <p className="truncate text-[11px] text-neutral-500">
                    {captain?.vehicle?.model || 'Bike'} · {captain?.vehicle?.colour || ''}{' '}
                    <span className="font-semibold text-ink">{captain?.vehicle?.number || ''}</span>
                  </p>
                  <p className="flex items-center gap-1 text-[11px]">
                    <Star size={11} className="fill-brand text-brand" />
                    {Number(captain?.rating?.avg || 0).toFixed(1)}
                    <span className="text-neutral-400">({captain?.rating?.count || 0} rides)</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toast('Mock call: dialling your captain…')}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-success text-white active:scale-95"
                  aria-label="Call captain (mock)"
                >
                  <Phone size={17} />
                </button>
              </div>
              {status === 'ACCEPTED' || status === 'ARRIVED' ? (
                <div className="rounded-xl bg-ink p-3 text-center">
                  <p className="text-[10px] uppercase tracking-widest text-brand">Share this OTP with your captain</p>
                  <div className="mt-1 flex justify-center gap-2" aria-label={`OTP ${ride.otp || ''}`}>
                    {String(ride.otp || '••••')
                      .split('')
                      .map((digit, i) => (
                        <span
                          key={`${digit}-${i}`}
                          className="w-10 rounded-lg bg-white/10 py-1 text-2xl font-black tracking-widest text-white"
                        >
                          {digit}
                        </span>
                      ))}
                  </div>
                  <p className="mt-1 text-[10px] text-neutral-400">Never share this OTP before boarding.</p>
                </div>
              ) : null}
            </div>
          ) : null}

          {status === 'STARTED' ? (
            <div className="card space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 font-semibold">
                  <Bike size={14} /> On the way
                </span>
                <span className="text-neutral-500">ETA {formatDuration(durationS || 0)}</span>
              </div>
              <div className="flex items-center gap-2 rounded-lg bg-neutral-50 p-2 text-[11px]">
                <MapPin size={13} className="shrink-0 text-danger" />
                <span className="truncate">{ride.drop?.address || 'Destination'}</span>
              </div>
              {captainPos ? (
                <p className="flex items-center gap-1 text-[10px] text-neutral-500">
                  <Radio size={10} className="text-success" /> Live captain location ·{' '}
                  {lastLocationAt ? `${Math.max(0, Math.round((now - lastLocationAt) / 1000))}s ago` : 'updating'}
                </p>
              ) : null}
            </div>
          ) : null}

          {status !== 'CANCELLED' && status !== 'NO_CAPTAIN' ? (
            <>
              <div className="flex items-center gap-2 text-[11px] text-neutral-500">
                <span className="flex h-2.5 w-2.5 rounded-full bg-success" />
                <span className="w-9 shrink-0">Pickup</span>
                <span className="truncate font-medium text-ink">{ride.pickup?.address || 'Pickup'}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-neutral-500">
                <span className="flex h-2.5 w-2.5 rounded-full bg-danger" />
                <span className="w-9 shrink-0">Drop</span>
                <span className="truncate font-medium text-ink">{ride.drop?.address || 'Destination'}</span>
              </div>
              {distanceM ? (
                <p className="text-[11px] text-neutral-500">
                  {formatDistance(distanceM)} trip{durationS ? ` · ~${formatDuration(durationS)}` : ''}
                </p>
              ) : null}
            </>
          ) : null}

          {status === 'COMPLETED' ? (
            <div className="space-y-3">
              <div className="card space-y-2 border border-green-200">
                <p className="flex items-center gap-2 text-sm font-bold text-success">
                  <CheckCircle2 size={16} /> Ride completed
                </p>
                <p className="text-[11px] text-neutral-500">
                  {ride.completedAt ? formatDate(ride.completedAt) : ''} · {String(ride.paymentMethod || '').toLowerCase()} payment
                </p>
                {Number(ride.actualDistanceM || 0) > 0 ? (
                  <p className="text-[11px] text-neutral-500">Travelled {formatDistance(ride.actualDistanceM)}</p>
                ) : null}
              </div>
              <FareBreakdown
                fare={ride.fare}
                distanceM={ride.actualDistanceM || distanceM}
                durationS={durationS}
                paymentMethod={ride.paymentMethod}
                receipt={ride.receipt}
                title="Receipt"
              />
              <div className="card flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold">{rated ? 'Thanks for rating' : 'Rate your captain'}</p>
                  <p className="text-[11px] text-neutral-500">{rated ? 'One rating per ride.' : 'Your feedback keeps rides safe.'}</p>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setRatingOpen(true)}
                  disabled={rated}
                >
                  <Star size={15} /> {rated ? 'Rated' : 'Rate'}
                </button>
              </div>
            </div>
          ) : null}

          {isActive ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={doShare}
                disabled={shareLoading || status === 'REQUESTED'}
              >
                {shareLoading ? <Loader2 size={15} className="animate-spin" /> : <Share2 size={15} />} Share trip
              </button>
              <button type="button" className="btn-danger" onClick={() => setSosOpen(true)} disabled={sosBusy}>
                <Siren size={15} /> SOS
              </button>
            </div>
          ) : null}

          <div className="card space-y-2">
            <StatusTimeline ride={ride} />
          </div>

          {status === 'COMPLETED' || status === 'CANCELLED' ? (
            <p className="flex items-center gap-1 text-[10px] text-neutral-400">
              <Moon size={10} /> Ride history is saved to your account.
            </p>
          ) : null}
        </div>
      </BottomSheet>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this ride?"
        message={
          status === 'REQUESTED'
            ? 'No captain is assigned yet. Cancelling now is free.'
            : cancelFeeApplies
              ? 'Your captain already accepted more than 2 minutes ago — a ₹20 cancellation fee may apply.'
              : 'A captain has accepted. Cancel within 2 minutes of acceptance to avoid the ₹20 fee.'
        }
        confirmLabel={cancelling ? 'Cancelling…' : 'Yes, cancel'}
        cancelLabel="Keep ride"
        loading={cancelling}
        onConfirm={doCancel}
        onClose={() => setCancelOpen(false)}
      />

      <ConfirmDialog
        open={sosOpen}
        title="Send SOS?"
        message="This alerts support and shares your live location with them. Use only in an emergency."
        confirmLabel={sosBusy ? 'Sending…' : 'Send SOS'}
        cancelLabel="Close"
        loading={sosBusy}
        onConfirm={doSos}
        onClose={() => setSosOpen(false)}
      />

      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Share live trip"
        subtitle="Anyone with this link can follow the captain's position until the ride ends."
        footer={
          <button type="button" className="btn-primary w-full" onClick={copyShare}>
            <Copy size={16} /> Copy link
          </button>
        }
      >
        <input id="share-url-input" readOnly value={shareData?.url || ''} className="input text-xs" />
        {shareData?.expiresAt ? (
          <p className="mt-2 text-[10px] text-neutral-500">Link expires {formatDate(shareData.expiresAt)}.</p>
        ) : null}
      </Modal>

      <RatingDialog
        open={ratingOpen}
        captainName={captain?.name}
        submitting={ratingBusy}
        onSubmit={submitRating}
        onClose={skipRating}
      />
    </Layout>
  );
}

function BackHome({ navigate }) {
  return (
    <button type="button" onClick={() => navigate('/rider')} className="rounded-full p-2 hover:bg-neutral-100" aria-label="Back home">
      <ArrowLeft size={18} />
    </button>
  );
}
