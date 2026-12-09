import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  Bike,
  Check,
  CheckCircle2,
  ChevronLeft,
  CircleDollarSign,
  Flag,
  KeyRound,
  MapPin,
  Navigation,
  Phone,
  Route,
  ShieldAlert,
  Signal,
  Star,
  UserRound,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Skeleton from '../../components/Skeleton.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import GlidingMarker from '../../map/GlidingMarker.jsx';
import PinLayer from '../../map/PinLayer.jsx';
import RoutePolyline from '../../map/RoutePolyline.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import AvatarMenu from '../../components/ui/AvatarMenu.jsx';
import api from '../../lib/api.js';
import { connectSocket, getSocket } from '../../lib/socket.js';
import { formatRupees } from '../../lib/money.js';
import { formatDistance, formatDuration, haversine } from '../../lib/geo.js';
import cn from '../../lib/cn.js';
import { CardHeading, RouteTimeline, SectionLabel } from './Parts.jsx';

const ACTIVE_STATUSES = ['ACCEPTED', 'ARRIVED', 'STARTED'];
const TERMINAL_STATUSES = ['COMPLETED', 'CANCELLED', 'NO_CAPTAIN'];
const MAX_OTP_ATTEMPTS = 5;
const DEFAULT_CENTER = { lat: 27.4924, lng: 77.6737 };

const STATUS_LABEL = {
  ACCEPTED: 'Heading to pickup',
  ARRIVED: 'At pickup',
  STARTED: 'On the way to drop',
  COMPLETED: 'Trip completed',
  CANCELLED: 'Ride cancelled',
  NO_CAPTAIN: 'No captain matched',
};

const pointOf = (place) => {
  const c = place?.point?.coordinates;
  if (!Array.isArray(c) || c.length !== 2) return null;
  return { lat: Number(c[1]), lng: Number(c[0]), address: place.address || '' };
};

function StatusBadge({ status }) {
  const tone =
    status === 'STARTED'
      ? 'info'
      : status === 'COMPLETED'
        ? 'success'
        : status === 'CANCELLED' || status === 'NO_CAPTAIN'
          ? 'danger'
          : 'brand';
  return <Badge tone={tone}>{String(status || 'STATUS').replace('_', ' ')}</Badge>;
}

const STEP_ORDER = { ACCEPTED: 0, ARRIVED: 1, STARTED: 2, COMPLETED: 3 };
const STEP_LABELS = ['Accepted', 'Arrived', 'Started', 'Completed'];

/** Compact horizontal trip stepper (accepted -> arrived -> started -> completed). */
function RideStepper({ status }) {
  const current = STEP_ORDER[status] ?? 0;
  return (
    <div className="flex items-start" aria-label={`Trip step ${current + 1} of ${STEP_LABELS.length}`}>
      {STEP_LABELS.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <div key={label} className="flex min-w-0 flex-1 flex-col items-center">
            <div className="flex w-full items-center">
              <span className={cn('h-1 flex-1 rounded-full', i === 0 ? 'invisible' : done || active ? 'bg-brand' : 'bg-line')} />
              <span
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-black transition',
                  done
                    ? 'border-success bg-success text-white'
                    : active
                      ? 'border-brand bg-brand text-ink shadow-glow'
                      : 'border-line bg-white text-ink-muted'
                )}
              >
                {done ? <Check size={13} strokeWidth={3} /> : i + 1}
              </span>
              <span className={cn('h-1 flex-1 rounded-full', i === STEP_LABELS.length - 1 ? 'invisible' : done ? 'bg-brand' : 'bg-line')} />
            </div>
            <span className={cn('mt-1.5 truncate px-0.5 text-[9px] font-bold uppercase tracking-[0.06em]', active || done ? 'text-ink' : 'text-ink-muted')}>
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Four OTP boxes backed by one transparent, accessible numeric input. */
function OtpInput({ value = '', onChange, disabled = false }) {
  const inputRef = useRef(null);
  const digits = value.padEnd(4, ' ').slice(0, 4).split('');
  const activeIndex = Math.min(value.length, 3);
  return (
    <div className="relative">
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={4}
        disabled={disabled}
        aria-label="Ride OTP"
        className="absolute inset-0 z-10 h-full w-full cursor-text rounded-2xl bg-transparent text-transparent caret-transparent opacity-0 outline-none"
      />
      <div className="grid grid-cols-4 gap-2" onClick={() => inputRef.current?.focus()}>
        {digits.map((digit, i) => {
          const filled = Boolean(digit.trim());
          return (
            <div
              key={i}
              className={cn(
                'flex h-14 items-center justify-center rounded-2xl border-2 text-2xl font-black tabular-nums transition',
                filled ? 'border-ink bg-white text-ink shadow-card' : 'border-line bg-surface-sunken text-ink-muted',
                !filled && i === activeIndex && !disabled && 'border-brand bg-white shadow-glow',
                disabled && 'opacity-50'
              )}
            >
              {filled ? digit : <span className="text-line-strong">•</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="min-w-0 rounded-2xl bg-surface-sunken px-2 py-2 text-center">
      <p className="truncate text-[9px] font-bold uppercase tracking-[0.1em] text-ink-muted">{label}</p>
      <p className="mt-0.5 truncate text-sm font-black tracking-tight tabular-nums">{value}</p>
    </div>
  );
}

function MoneyRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-ink-muted">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  );
}

function FareSummary({ fare, paymentMethod }) {
  if (!fare) return null;
  const surge = Number(fare.surge || 1);
  const total = Number(fare.total || 0);
  return (
    <div className="card">
      <CardHeading
        icon={CircleDollarSign}
        title="Fare summary"
        action={surge > 1 ? <Badge tone="warning">Surge {surge.toFixed(2)}x</Badge> : null}
      />
      <div className="mt-3 space-y-1.5">
        <MoneyRow label="Base fare" value={formatRupees(fare.base || 0)} />
        <MoneyRow label="Distance" value={formatRupees(fare.distance || 0)} />
        <MoneyRow label="Time" value={formatRupees(fare.time || 0)} />
        <div className="flex items-center justify-between border-t border-line pt-2 text-sm font-black">
          <span>
            Total
            <span className="ml-1 text-[11px] font-medium text-ink-muted">({String(paymentMethod || 'WALLET').toLowerCase()})</span>
          </span>
          <span className="tabular-nums">{formatRupees(total)}</span>
        </div>
        <div className="flex items-center justify-between rounded-2xl bg-brand/20 px-3 py-2 text-[11px] font-bold text-ink">
          <span>Your 80% share</span>
          <span className="tabular-nums">{formatRupees(Math.round(total * 0.8))}</span>
        </div>
      </div>
    </div>
  );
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

  const navMetric = useMemo(() => {
    if (status === 'STARTED') {
      if (toDropM == null) return null;
      return { label: 'Remaining', distance: formatDistance(toDropM), eta: formatDuration((toDropM / 25) * 3.6) };
    }
    if (toPickupM == null) return null;
    return { label: 'To pickup', distance: formatDistance(toPickupM), eta: formatDuration((toPickupM / 25) * 3.6) };
  }, [status, toPickupM, toDropM]);

  const pickupAddress = pickup?.address || ride?.pickup?.address || 'Pickup point';
  const dropAddress = drop?.address || ride?.drop?.address || 'Drop point';
  const tripMeta =
    ride?.route?.distanceM || ride?.route?.durationS
      ? `${ride?.route?.distanceM ? `${(ride.route.distanceM / 1000).toFixed(1)} km` : ''}${
          ride?.route?.durationS ? ` · ${formatDuration(ride.route.durationS)}` : ''
        }`
      : '';

  return (
    <Layout
      title="Active trip"
      subtitle={ride ? `${STATUS_LABEL[status] || status} · ${formatRupees(ride.fare?.total || 0)}` : 'Loading ride…'}
      className="max-w-6xl px-0 pb-24 pt-0 md:px-4 md:pb-6 md:pt-4"
      headerRight={
        <div className="flex items-center gap-2">
          <Link
            to="/captain"
            className="flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-2 text-xs font-bold text-ink shadow-sm sm:px-3"
          >
            <ChevronLeft size={14} /> Home
          </Link>
          <AvatarMenu />
        </div>
      }
    >
      {resolving || loading ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-56 w-full rounded-3xl" />
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
            <Skeleton className="h-40 w-full rounded-2xl" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-16 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <div className="space-y-3 p-4">
          <ErrorState error={error} onRetry={loadRide} title="Could not load this ride" />
          <Link to="/captain" className="btn-secondary w-full">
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
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-start lg:p-4">
          {/* Live map */}
          <div className="relative h-[34dvh] min-h-[220px] w-full overflow-hidden bg-surface-sunken lg:sticky lg:top-24 lg:h-[calc(100dvh-8.5rem)] lg:min-h-[440px] lg:rounded-3xl lg:border lg:border-line lg:shadow-card">
            <BaseMap center={displayPosition || DEFAULT_CENTER} zoom={15} bounds={bounds} className="h-full w-full">
              {ride.route?.geometry ? <RoutePolyline geometry={ride.route.geometry} color="#0C0C0C" weight={5} /> : null}
              {pickup && status !== 'STARTED' && position ? (
                <RoutePolyline positions={[[position.lat, position.lng], [pickup.lat, pickup.lng]]} color="#FFD400" weight={6} />
              ) : null}
              <PinLayer pickup={pickup} drop={drop} draggable={false} />
              {displayPosition ? <GlidingMarker position={displayPosition} label="Your position" /> : null}
            </BaseMap>

            <div className="pointer-events-none absolute inset-x-3 top-3 z-[450] flex items-start justify-between gap-2">
              {ACTIVE_STATUSES.includes(status) ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-ink shadow-card backdrop-blur">
                    <Signal size={12} className={position ? 'text-success' : 'text-danger'} />
                    {position ? (status === 'STARTED' ? 'To drop' : 'To pickup') : 'Location off'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/85 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-white shadow-card backdrop-blur">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand" /> Live
                  </span>
                </>
              ) : null}
            </div>

            {navMetric && ACTIVE_STATUSES.includes(status) ? (
              <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[450] rounded-2xl border border-white/60 bg-white/95 p-3 shadow-float backdrop-blur">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <SectionLabel>{navMetric.label}</SectionLabel>
                    <p className="truncate text-lg font-black tracking-tight tabular-nums">{navMetric.distance}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <SectionLabel>ETA</SectionLabel>
                    <p className="truncate text-lg font-black tracking-tight tabular-nums">{navMetric.eta}</p>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* Action panel */}
          <div className="space-y-3 px-4 lg:space-y-4 lg:px-0">
            {pollError ? (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-brand-300 bg-brand-50 px-3 py-2 text-[11px] font-medium text-brand-800">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle size={13} /> Live updates paused — retrying.
                </span>
                <button type="button" className="font-bold underline" onClick={loadRide}>
                  Retry
                </button>
              </div>
            ) : null}

            {status === 'COMPLETED' ? (
              <section className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-float">
                <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-success/20 blur-3xl" />
                <div className="relative">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success text-white shadow-float">
                    <CheckCircle2 size={24} strokeWidth={2.4} />
                  </span>
                  <h2 className="mt-3 text-2xl font-black tracking-tight">Trip completed</h2>
                  <p className="mt-1 text-[11px] leading-snug text-white/55">Payment settled with the rider — your share is in your ledger.</p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <div className="rounded-2xl bg-white/10 p-3">
                      <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-white/50">Total fare</p>
                      <p className="mt-0.5 truncate text-base font-black tabular-nums">{formatRupees(receipt?.totalPaise ?? ride.fare?.total ?? 0)}</p>
                    </div>
                    <div className="rounded-2xl bg-brand p-3 text-ink">
                      <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-ink/60">You earned</p>
                      <p className="mt-0.5 truncate text-base font-black tabular-nums">{formatRupees(receipt?.captainPaise ?? 0)}</p>
                    </div>
                    <div className="rounded-2xl bg-white/10 p-3">
                      <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-white/50">Platform fee</p>
                      <p className="mt-0.5 truncate text-sm font-bold tabular-nums">{formatRupees(receipt?.platformPaise ?? 0)}</p>
                    </div>
                    <div className="rounded-2xl bg-white/10 p-3">
                      <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-white/50">Paid by</p>
                      <p className="mt-0.5 truncate text-sm font-bold capitalize">{String(receipt?.paymentMethod || ride.paymentMethod || 'WALLET').toLowerCase()}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Link to="/captain" className="btn-primary">
                      Home
                    </Link>
                    <Link to="/captain/earnings" className="btn bg-white/10 text-white hover:bg-white/15">
                      Earnings
                    </Link>
                  </div>
                </div>
              </section>
            ) : status === 'CANCELLED' || status === 'NO_CAPTAIN' ? (
              <section className="rounded-3xl border border-danger/25 bg-danger-soft p-5">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-danger shadow-card">
                  <AlertTriangle size={22} strokeWidth={2.3} />
                </span>
                <h2 className="mt-3 text-xl font-black tracking-tight text-ink">
                  {status === 'CANCELLED' ? 'Ride cancelled' : 'No captain could be matched'}
                </h2>
                {ride.cancelReason ? <p className="mt-1 text-xs font-medium text-ink-soft">{ride.cancelReason}</p> : null}
                <Link to="/captain" className="btn-primary mt-4 w-full">
                  Back to captain home
                </Link>
              </section>
            ) : (
              <>
                {/* Status + stepper */}
                <div className="card space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <SectionLabel>Current status</SectionLabel>
                      <p className="mt-1 truncate text-base font-black tracking-tight">{STATUS_LABEL[status] || status}</p>
                    </div>
                    <StatusBadge status={status} />
                  </div>
                  <RideStepper status={status} />
                </div>

                {/* Status-specific primary action */}
                {status === 'ACCEPTED' ? (
                  <div className="card space-y-3">
                    <CardHeading
                      icon={Navigation}
                      title="Navigate to pickup"
                      hint={pickupAddress}
                      action={<Badge tone="brand">{toPickupM != null ? formatDistance(toPickupM) : '—'}</Badge>}
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <MiniStat label="Distance" value={toPickupM != null ? formatDistance(toPickupM) : '—'} />
                      <MiniStat label="ETA" value={toPickupM != null ? formatDuration((toPickupM / 25) * 3.6) : '—'} />
                      <MiniStat label="Fare" value={formatRupees(ride.fare?.total || 0)} />
                    </div>
                    <Button
                      block
                      size="lg"
                      icon={Flag}
                      className="h-14 text-base"
                      onClick={markArrived}
                      loading={acting === 'arrived'}
                    >
                      {acting === 'arrived' ? 'Marking…' : "I've arrived at pickup"}
                    </Button>
                    <p className="flex items-start gap-1.5 text-[11px] leading-snug text-ink-muted">
                      <MapPin size={13} className="mt-0.5 shrink-0" /> Follow the yellow line to the pickup, then mark arrival so the rider can share the OTP.
                    </p>
                  </div>
                ) : null}

                {status === 'ARRIVED' ? (
                  <div className="card space-y-4">
                    <CardHeading
                      icon={KeyRound}
                      title="Start trip with rider OTP"
                      hint="Ask the rider for the 4-digit code from their app."
                      action={<Badge tone={locked ? 'danger' : 'brand'}>{locked ? 'Locked' : `${attemptsLeft}/${MAX_OTP_ATTEMPTS} left`}</Badge>}
                    />
                    <OtpInput value={otp} onChange={setOtp} disabled={locked} />
                    {locked ? (
                      <p className="flex items-start gap-1.5 rounded-2xl bg-danger-soft p-2.5 text-[11px] font-semibold text-danger">
                        <AlertTriangle size={13} className="mt-0.5 shrink-0" /> OTP locked after {MAX_OTP_ATTEMPTS} wrong attempts — ask support to unlock.
                      </p>
                    ) : null}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1" aria-hidden="true">
                        {Array.from({ length: MAX_OTP_ATTEMPTS }).map((_, i) => (
                          <span key={i} className={cn('h-1.5 w-4 rounded-full', i < attemptsLeft ? 'bg-brand' : 'bg-line')} />
                        ))}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                        {attemptsLeft} of {MAX_OTP_ATTEMPTS} attempts left
                      </span>
                    </div>
                    <Button
                      block
                      size="lg"
                      icon={Flag}
                      className="h-14 text-base"
                      onClick={startRide}
                      loading={acting === 'start'}
                      disabled={locked || otp.length !== 4}
                    >
                      {acting === 'start' ? 'Starting…' : 'Start ride'}
                    </Button>
                  </div>
                ) : null}

                {status === 'STARTED' ? (
                  <div className="card space-y-3">
                    <CardHeading
                      icon={Navigation}
                      title="Head to drop"
                      hint={dropAddress}
                      action={<Badge tone="brand">{toDropM != null ? formatDistance(toDropM) : 'On route'}</Badge>}
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <MiniStat label="Left" value={toDropM != null ? formatDistance(toDropM) : '—'} />
                      <MiniStat label="Trip" value={ride.route?.distanceM ? `${(ride.route.distanceM / 1000).toFixed(1)} km` : '—'} />
                      <MiniStat label="ETA" value={toDropM != null ? formatDuration((toDropM / 25) * 3.6) : formatDuration(ride.route?.durationS || 0)} />
                    </div>
                    <Button
                      block
                      size="lg"
                      icon={Flag}
                      className="h-14 text-base"
                      onClick={completeRide}
                      loading={acting === 'complete'}
                    >
                      {acting === 'complete' ? 'Completing…' : 'Complete ride at drop'}
                    </Button>
                    <p className="flex items-start gap-1.5 text-[11px] leading-snug text-ink-muted">
                      <ShieldAlert size={13} className="mt-0.5 shrink-0" /> Complete only after the rider reaches the drop — the fare is settled instantly.
                    </p>
                  </div>
                ) : null}

                {/* Trip route */}
                <div className="card space-y-3">
                  <CardHeading icon={Route} title="Trip route" hint={tripMeta || undefined} />
                  <RouteTimeline
                    pickup={pickupAddress}
                    drop={dropAddress}
                    pickupMeta={toPickupM != null && status !== 'STARTED' ? <p className="mt-0.5 text-[11px] text-ink-muted">{formatDistance(toPickupM)} away · direct line is approximate</p> : null}
                    dropMeta={status === 'STARTED' && toDropM != null ? <p className="mt-0.5 text-[11px] text-ink-muted">{formatDistance(toDropM)} left</p> : null}
                  />
                </div>

                <FareSummary fare={ride.fare} paymentMethod={ride.paymentMethod} />

                {/* Rider contact */}
                <div className="card flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand/20 text-ink">
                    <UserRound size={18} strokeWidth={2.3} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <SectionLabel>Rider</SectionLabel>
                    <p className="truncate text-sm font-bold">{ride.rider?.name || ride.riderName || 'Rider'}</p>
                    <p className="truncate text-[11px] font-medium capitalize text-ink-muted">
                      {String(ride.paymentMethod || 'WALLET').toLowerCase()} · {ride.id ? `#${String(ride.id).slice(-6)}` : 'trip'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="icon-btn h-10 w-10 shrink-0 bg-brand text-ink shadow-glow"
                    aria-label="Call rider"
                    onClick={() => toast('Rider calling is demo-only in Rapido-lite', { icon: '📞' })}
                  >
                    <Phone size={16} strokeWidth={2.4} />
                  </button>
                </div>

                {/* Cancellation rules */}
                <div className="card">
                  <CardHeading icon={ShieldAlert} title="Cancellation rules" hint="Keep your acceptance rate high." />
                  <ul className="mt-2.5 space-y-1.5 text-[11px] leading-snug text-ink-muted">
                    <li>• Wait at the pickup for at least 3 minutes before asking the rider to cancel.</li>
                    <li>• Cancelling after arrival can reduce your rating and slow down new offers.</li>
                    <li>• Never start a trip without the OTP — ask support if it is locked.</li>
                  </ul>
                </div>

                <div className="flex items-center justify-between gap-2 px-1 text-[10px] text-ink-muted">
                  <span className="flex items-center gap-1">
                    <Route size={11} /> Route drawn from server geometry
                  </span>
                  <span className="flex items-center gap-1">
                    <Star size={11} /> Captain support: demo only
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </Layout>
  );
}
