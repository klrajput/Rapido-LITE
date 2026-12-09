import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  ChevronLeft,
  CircleDollarSign,
  Flag,
  KeyRound,
  MapPin,
  Navigation,
  Route,
  Signal,
  Star,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Skeleton from '../../components/Skeleton.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import StatusTimeline from '../../components/StatusTimeline.jsx';
import FareBreakdown from '../../components/FareBreakdown.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import GlidingMarker from '../../map/GlidingMarker.jsx';
import PinLayer from '../../map/PinLayer.jsx';
import RoutePolyline from '../../map/RoutePolyline.jsx';
import api from '../../lib/api.js';
import { connectSocket, getSocket } from '../../lib/socket.js';
import { formatRupees } from '../../lib/money.js';
import { formatDistance, formatDuration, haversine } from '../../lib/geo.js';

const ACTIVE_STATUSES = ['ACCEPTED', 'ARRIVED', 'STARTED'];
const TERMINAL_STATUSES = ['COMPLETED', 'CANCELLED', 'NO_CAPTAIN'];
const MAX_OTP_ATTEMPTS = 5;
const DEFAULT_CENTER = { lat: 27.4924, lng: 77.6737 };

const pointOf = (place) => {
  const c = place?.point?.coordinates;
  if (!Array.isArray(c) || c.length !== 2) return null;
  return { lat: Number(c[1]), lng: Number(c[0]), address: place.address || '' };
};

function StatusBadge({ status }) {
  const tone =
    status === 'STARTED'
      ? 'bg-blue-100 text-blue-800'
      : status === 'ARRIVED'
        ? 'bg-green-100 text-green-800'
        : status === 'COMPLETED'
          ? 'bg-green-100 text-green-800'
          : status === 'CANCELLED' || status === 'NO_CAPTAIN'
            ? 'bg-red-100 text-red-800'
            : 'bg-brand/20 text-ink';
  return <span className={`badge ${tone}`}>{status?.replace('_', ' ')}</span>;
}

/** Captain active ride: poll + socket sync, map route, arrived / OTP start / complete, fare summary. */
export default function ActiveRide() {
  const { id: routeId } = useParams();
  const navigate = useNavigate();

  const [rideId, setRideId] = useState(routeId || null);
  const [resolving, setResolving] = useState(!routeId);
  const [noActive, setNoActive] = useState(false);
  const [ride, setRide] = useState(null);
  const [loading, setLoading] = useState(Boolean(routeId));
  const [error, setError] = useState(null);
  const [pollError, setPollError] = useState(null);
  const [position, setPosition] = useState(null);
  const [otp, setOtp] = useState('');
  const [invalidAttempts, setInvalidAttempts] = useState(0);
  const [otpLocked, setOtpLocked] = useState(false);
  const [acting, setActing] = useState(null);

  const rideRef = useRef(null);
  rideRef.current = ride;
  const positionRef = useRef(null);

  const loadRide = useCallback(async () => {
    if (!rideId) return;
    try {
      const data = await api.get(`/rides/${rideId}`);
      if (data) {
        setRide(data);
        setError(null);
        setPollError(null);
      }
    } catch (err) {
      if (rideRef.current) setPollError(err);
      else setError(err);
    } finally {
      setLoading(false);
    }
  }, [rideId]);

  // Resolve /captain/ride (no id) via the captain's active ride.
  useEffect(() => {
    if (routeId) {
      setRideId(routeId);
      setResolving(false);
      return undefined;
    }
    let cancelled = false;
    setResolving(true);
    (async () => {
      try {
        const active = await api.get('/rides/active');
        if (cancelled) return;
        if (active?.id) {
          setRideId(active.id);
          navigate(`/captain/ride/${active.id}`, { replace: true });
        } else {
          setNoActive(true);
        }
      } catch (err) {
        if (cancelled) return;
        if (err?.code === 'NOT_FOUND' || err?.code === 'UNAUTHENTICATED') setNoActive(true);
        else setError(err);
      } finally {
        if (!cancelled) setResolving(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [routeId, navigate]);

  // Poll every 2.5 s until the ride reaches a terminal status.
  useEffect(() => {
    if (!rideId) return undefined;
    if (ride?.status && TERMINAL_STATUSES.includes(ride.status)) return undefined;
    let cancelled = false;
    const tick = async () => {
      try {
        const data = await api.get(`/rides/${rideId}`);
        if (cancelled || !data) return;
        setRide(data);
        setLoading(false);
        setError(null);
        setPollError(null);
      } catch (err) {
        if (cancelled) return;
        setLoading(false);
        if (rideRef.current) setPollError(err);
        else setError(err);
      }
    };
    tick();
    const timer = setInterval(tick, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [rideId, ride?.status]);

  // Realtime ride:update for this ride.
  useEffect(() => {
    if (!rideId) return undefined;
    const socket = connectSocket();
    if (!socket) return undefined;
    const onUpdate = (payload) => {
      if (!payload) return;
      const payloadId = String(payload.rideId || payload.ride?.id || '');
      if (payloadId && payloadId !== String(rideId)) return;
      if (payload.ride) setRide(payload.ride);
      else if (payload.status) setRide((current) => (current ? { ...current, status: payload.status } : current));
      if (payload.status === 'COMPLETED') toast.success('Ride completed');
      else if (payload.status === 'CANCELLED') toast('Ride was cancelled', { icon: '⚠️' });
      else if (payload.status === 'STARTED') toast.success('Ride started');
    };
    socket.on('ride:update', onUpdate);
    return () => socket.off('ride:update', onUpdate);
  }, [rideId]);

  // Own live position + location emits while the ride is active (rider sees the marker glide).
  useEffect(() => {
    if (!navigator.geolocation) return undefined;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        positionRef.current = next;
        setPosition(next);
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 12000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  useEffect(() => {
    if (!ACTIVE_STATUSES.includes(ride?.status)) return undefined;
    const socket = getSocket() || connectSocket();
    if (!socket) return undefined;
    const send = () => {
      const p = positionRef.current;
      if (!p) return;
      socket.emit('captain:location', { lat: p.lat, lng: p.lng, heading: 0, ts: Date.now() });
    };
    send();
    const timer = setInterval(send, 4000);
    return () => clearInterval(timer);
  }, [ride?.status]);

  const pickup = useMemo(() => pointOf(ride?.pickup), [ride?.pickup]);
  const drop = useMemo(() => pointOf(ride?.drop), [ride?.drop]);
  const displayPosition = position || pickup;

  const bounds = useMemo(() => {
    const points = [];
    if (position) points.push([position.lat, position.lng]);
    if (pickup) points.push([pickup.lat, pickup.lng]);
    if (drop) points.push([drop.lat, drop.lng]);
    return points.length >= 2 ? points : null;
  }, [position?.lat, position?.lng, pickup?.lat, pickup?.lng, drop?.lat, drop?.lng]);

  const toPickupM = position && pickup ? haversine(position, pickup) : null;
  const toDropM = position && drop ? haversine(position, drop) : null;

  const markArrived = async () => {
    if (acting) return;
    setActing('arrived');
    try {
      const data = await api.post(`/rides/${rideId}/arrived`);
      if (data?.id) setRide(data);
      else loadRide();
      toast.success('Marked as arrived — ask the rider for the OTP');
    } catch (err) {
      toast.error(err?.message || 'Could not mark arrival');
      if (err?.code === 'RIDE_CONFLICT') loadRide();
    } finally {
      setActing(null);
    }
  };

  const startRide = async () => {
    if (acting) return;
    if (!/^\d{4}$/.test(otp.trim())) {
      toast.error('Enter the 4-digit OTP from the rider');
      return;
    }
    setActing('start');
    try {
      const data = await api.post(`/rides/${rideId}/start`, { otp: otp.trim() });
      if (data?.id) setRide(data);
      else loadRide();
      setOtp('');
      toast.success('Ride started');
    } catch (err) {
      const code = err?.code;
      if (code === 'INVALID_OTP') {
        setInvalidAttempts((n) => n + 1);
        setOtp('');
        toast.error(err?.message || 'Invalid OTP');
      } else if (code === 'OTP_LOCKED') {
        setOtpLocked(true);
        toast.error(err?.message || 'OTP locked after too many attempts');
      } else {
        toast.error(err?.message || 'Could not start the ride');
        if (code === 'RIDE_CONFLICT') loadRide();
      }
    } finally {
      setActing(null);
    }
  };

  const completeRide = async () => {
    if (acting) return;
    setActing('complete');
    try {
      const data = await api.post(`/rides/${rideId}/complete`);
      if (data?.id) setRide(data);
      else loadRide();
      toast.success('Ride completed');
    } catch (err) {
      toast.error(err?.message || 'Could not complete the ride');
      if (err?.code === 'RIDE_CONFLICT') loadRide();
    } finally {
      setActing(null);
    }
  };

  const serverAttempts = Number(ride?.otpAttempts) || 0;
  const attemptsLeft = Math.max(0, MAX_OTP_ATTEMPTS - Math.max(serverAttempts, invalidAttempts));
  const locked = otpLocked || attemptsLeft === 0;
  const receipt = ride?.receipt || null;
  const status = ride?.status;

  return (
    <Layout
      title="Active ride"
      subtitle={ride ? `${String(status || 'ACCEPTED').replace('_', ' ')} · ${formatRupees(ride.fare?.total || 0)}` : 'Loading ride…'}
      headerRight={
        <Link to="/captain" className="btn-secondary min-h-[36px] px-3 text-xs">
          <ChevronLeft size={14} /> Home
        </Link>
      }
    >
      <div className="mx-auto w-full max-w-md">
        {resolving || loading ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-56 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : error ? (
          <div className="p-4">
            <ErrorState error={error} onRetry={loadRide} title="Could not load this ride" />
            <Link to="/captain" className="btn-secondary mt-3 w-full">
              Back to home
            </Link>
          </div>
        ) : noActive ? (
          <div className="p-4">
            <EmptyState
              icon={Bike}
              title="No active ride"
              description="Accept an offer from the captain home to start a trip. New offers appear when you are online."
              action={
                <Link to="/captain" className="btn-primary mt-1">
                  Back to captain home
                </Link>
              }
            />
          </div>
        ) : ride ? (
          <>
            <div className="relative h-[38dvh] min-h-[220px] w-full overflow-hidden bg-neutral-200">
              <BaseMap center={displayPosition || DEFAULT_CENTER} zoom={15} bounds={bounds} className="h-full w-full">
                {ride.route?.geometry ? <RoutePolyline geometry={ride.route.geometry} color="#2563EB" /> : null}
                {pickup && status !== 'STARTED' && position ? (
                  <RoutePolyline positions={[[position.lat, position.lng], [pickup.lat, pickup.lng]]} color="#16A34A" weight={4} />
                ) : null}
                <PinLayer pickup={pickup} drop={drop} draggable={false} />
                {displayPosition ? <GlidingMarker position={displayPosition} label="Your position" /> : null}
              </BaseMap>
              <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1 rounded-full bg-white/90 px-2 py-1 text-[10px] font-semibold shadow">
                <Signal size={11} className="text-success" />
                {position ? (status === 'STARTED' ? 'To drop' : 'To pickup') : 'Location off'}
              </div>
            </div>

            <div className="space-y-3 p-4 pb-24">
              {pollError ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 p-2 text-[11px] text-amber-900">
                  <span className="flex items-center gap-1">
                    <AlertTriangle size={13} /> Live updates paused — retrying.
                  </span>
                  <button type="button" className="font-semibold underline" onClick={loadRide}>
                    Retry
                  </button>
                </div>
              ) : null}

              {status === 'COMPLETED' ? (
                <div className="card border border-green-200 bg-green-50">
                  <p className="flex items-center gap-2 text-base font-bold text-green-900">
                    <CheckCircle2 size={20} /> Ride completed
                  </p>
                  <p className="mt-1 text-xs text-green-800">Payment settled with the rider. Your earnings are added to your ledger.</p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-white p-2">
                      <p className="text-[10px] uppercase tracking-wide text-neutral-500">Total fare</p>
                      <p className="font-bold">{formatRupees(receipt?.totalPaise ?? ride.fare?.total ?? 0)}</p>
                    </div>
                    <div className="rounded-xl bg-white p-2">
                      <p className="text-[10px] uppercase tracking-wide text-neutral-500">You earned</p>
                      <p className="font-bold text-success">{formatRupees(receipt?.captainPaise ?? 0)}</p>
                    </div>
                    <div className="rounded-xl bg-white p-2">
                      <p className="text-[10px] uppercase tracking-wide text-neutral-500">Platform fee</p>
                      <p className="font-bold">{formatRupees(receipt?.platformPaise ?? 0)}</p>
                    </div>
                    <div className="rounded-xl bg-white p-2">
                      <p className="text-[10px] uppercase tracking-wide text-neutral-500">Paid by</p>
                      <p className="font-bold">{(receipt?.paymentMethod || ride.paymentMethod || 'WALLET').toLowerCase()}</p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Link to="/captain" className="btn-primary text-xs">
                      Home
                    </Link>
                    <Link to="/captain/earnings" className="btn-secondary text-xs">
                      Earnings
                    </Link>
                  </div>
                </div>
              ) : status === 'CANCELLED' || status === 'NO_CAPTAIN' ? (
                <div className="card border border-red-200 bg-red-50">
                  <p className="flex items-center gap-2 text-sm font-bold text-red-900">
                    <AlertTriangle size={18} /> {status === 'CANCELLED' ? 'Ride cancelled' : 'No captain could be matched'}
                  </p>
                  {ride.cancelReason ? <p className="mt-1 text-xs text-red-800">{ride.cancelReason}</p> : null}
                  <Link to="/captain" className="btn-primary mt-3 w-full text-xs">
                    Back to captain home
                  </Link>
                </div>
              ) : (
                <>
                  <div className="card">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold">Current status</p>
                      <StatusBadge status={status} />
                    </div>
                    <div className="mt-2">
                      <StatusTimeline ride={ride} />
                    </div>
                  </div>

                  <div className="card space-y-3">
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 rounded-full bg-success/10 p-1.5 text-success">
                        <MapPin size={15} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Pickup</p>
                        <p className="truncate text-sm font-semibold">{pickup?.address || ride.pickup?.address || 'Pickup point'}</p>
                        {toPickupM != null ? (
                          <p className="text-[11px] text-neutral-500">
                            {formatDistance(toPickupM)} away · {formatDuration((toPickupM / 25) * 3.6)}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 rounded-full bg-danger/10 p-1.5 text-danger">
                        <Navigation size={15} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Drop</p>
                        <p className="truncate text-sm font-semibold">{drop?.address || ride.drop?.address || 'Drop point'}</p>
                        <p className="text-[11px] text-neutral-500">
                          {ride.route?.distanceM ? `${(ride.route.distanceM / 1000).toFixed(1)} km` : ''}
                          {ride.route?.durationS ? ` · ${formatDuration(ride.route.durationS)}` : ''}
                          {status === 'STARTED' && toDropM != null ? ` · ${formatDistance(toDropM)} left (direct)` : ''}
                        </p>
                      </div>
                    </div>
                    {status !== 'STARTED' ? (
                      <p className="rounded-lg bg-neutral-50 p-2 text-[11px] text-neutral-500">
                        Green line is a direct approximation to the pickup; the blue line is the planned trip route.
                      </p>
                    ) : null}
                  </div>

                  {status === 'ACCEPTED' ? (
                    <button type="button" className="btn-primary h-14 w-full text-base" onClick={markArrived} disabled={acting === 'arrived'}>
                      <Flag size={18} /> {acting === 'arrived' ? 'Marking…' : "I've arrived at pickup"}
                    </button>
                  ) : null}

                  {status === 'ARRIVED' ? (
                    <div className="card space-y-3">
                      <p className="flex items-center gap-2 text-sm font-bold">
                        <KeyRound size={16} /> Rider OTP
                      </p>
                      <p className="text-xs text-neutral-500">
                        Ask the rider for the 4-digit code, then start the trip. {locked ? '' : `${attemptsLeft} of ${MAX_OTP_ATTEMPTS} attempts left.`}
                      </p>
                      {locked ? (
                        <p className="flex items-center gap-1.5 rounded-xl bg-red-50 p-2 text-xs font-semibold text-danger">
                          <AlertTriangle size={14} /> OTP locked after {MAX_OTP_ATTEMPTS} wrong attempts — ask support to unlock.
                        </p>
                      ) : null}
                      <input
                        className="input text-center text-2xl font-black tracking-[0.6em]"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={4}
                        placeholder="0000"
                        value={otp}
                        disabled={locked}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        aria-label="Ride OTP"
                      />
                      <button
                        type="button"
                        className="btn-primary h-12 w-full"
                        onClick={startRide}
                        disabled={acting === 'start' || locked || otp.length !== 4}
                      >
                        {acting === 'start' ? 'Starting…' : 'Start ride'}
                      </button>
                    </div>
                  ) : null}

                  {status === 'STARTED' ? (
                    <button type="button" className="btn-primary h-14 w-full text-base" onClick={completeRide} disabled={acting === 'complete'}>
                      <Flag size={18} /> {acting === 'complete' ? 'Completing…' : 'Complete ride at drop'}
                    </button>
                  ) : null}

                  <FareBreakdown
                    fare={ride.fare}
                    distanceM={ride.route?.distanceM}
                    durationS={ride.route?.durationS}
                    paymentMethod={ride.paymentMethod}
                  />

                  <div className="card flex items-center gap-2 text-xs">
                    <span className="rounded-full bg-neutral-100 p-2">
                      <CircleDollarSign size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        Rider: {ride.rider?.name || ride.riderName || 'Rider'} · {(ride.paymentMethod || 'WALLET').toLowerCase()}
                      </p>
                      <p className="truncate text-[11px] text-neutral-500">
                        {ride.route?.distanceM ? `${(ride.route.distanceM / 1000).toFixed(1)} km trip` : 'Trip'} · {ride.id ? `#${String(ride.id).slice(-6)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-neutral-500">
                    <span className="flex items-center gap-1">
                      <Route size={12} /> Route drawn from server geometry
                    </span>
                    <span className="flex items-center gap-1">
                      <Star size={12} /> Captain support: demo only
                    </span>
                  </div>
                </>
              )}
            </div>
          </>
        ) : null}
      </div>
    </Layout>
  );
}
