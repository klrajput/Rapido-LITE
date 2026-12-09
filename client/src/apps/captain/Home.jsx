import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  BadgeCheck,
  Bike,
  Check,
  ChevronRight,
  Clock,
  Crosshair,
  Flame,
  LocateFixed,
  MapPin,
  Navigation,
  ShieldCheck,
  Sparkles,
  Star,
  Wallet,
  Zap,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Skeleton from '../../components/Skeleton.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import GlidingMarker from '../../map/GlidingMarker.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import AvatarMenu from '../../components/ui/AvatarMenu.jsx';
import useAuth from '../../store/auth.js';
import useCaptain from '../../store/captain.js';
import { connectSocket, getSocket } from '../../lib/socket.js';
import { formatRupees } from '../../lib/money.js';
import { formatDistance } from '../../lib/geo.js';
import cn from '../../lib/cn.js';
import {
  CaptainStatusPill,
  CardHeading,
  OnlineSwitch,
  RouteTimeline,
  SectionLabel,
  Stars,
  WeekBars,
} from './Parts.jsx';

const DEMO_LOCATION = { lat: 27.4924, lng: 77.6737 };
const DEFAULT_OFFER_MS = 15000;

function getBrowserPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not available on this device'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 5000 }
    );
  });
}

/** Countdown ring driven by the server clock: remaining = expiresAt - (Date.now() + offset). */
function CountdownRing({ expiresAt, serverOffsetMs = 0, durationMs = DEFAULT_OFFER_MS, onExpire }) {
  const endMs = Date.parse(expiresAt) || Date.now();
  const total = Math.max(1000, Number(durationMs) || DEFAULT_OFFER_MS);
  const [remaining, setRemaining] = useState(() => Math.max(0, endMs - (Date.now() + serverOffsetMs)));
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;
  const firedRef = useRef(false);

  useEffect(() => {
    firedRef.current = false;
    const tick = () => {
      const ms = Math.max(0, endMs - (Date.now() + serverOffsetMs));
      setRemaining(ms);
      if (ms <= 0 && !firedRef.current) {
        firedRef.current = true;
        expireRef.current?.();
      }
    };
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [endMs, serverOffsetMs]);

  const secs = Math.ceil(remaining / 1000);
  const pct = Math.max(0, Math.min(1, remaining / total));
  const size = 94;
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const color = secs <= 5 ? '#F87171' : secs <= 10 ? '#FFB020' : '#FFD400';
  return (
    <div
      className={cn('relative shrink-0', secs <= 5 && 'animate-pulse')}
      style={{ width: size, height: size }}
      aria-label={`${secs} seconds left to accept`}
      role="timer"
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - pct)}
          style={{ transition: 'stroke-dashoffset 120ms linear, stroke 200ms linear' }}
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-xl font-black tabular-nums text-white">{secs}</span>
        <span className="mt-0.5 text-[8px] font-bold uppercase tracking-[0.14em] text-white/50">sec</span>
      </span>
    </div>
  );
}

function OfferCard({ offer, serverOffsetMs, durationMs, onAccept, onDecline, onExpire }) {
  const [busy, setBusy] = useState(null);
  const ride = offer?.ride || {};
  if (!offer) return null;

  const handle = (kind) => {
    if (busy) return;
    setBusy(kind);
    if (kind === 'accept') {
      // Stay locked until offer:result clears the card — avoids a double accept emit.
      onAccept(offer);
    } else {
      onDecline(offer);
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-ink/70 backdrop-blur-sm sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="New ride offer"
    >
      <div className="flex max-h-[100dvh] w-full animate-slide-up flex-col overflow-hidden bg-white shadow-float sm:max-w-md sm:rounded-[30px] sm:border sm:border-line">
        {/* Offer header: fare + countdown on ink, brand accents */}
        <div className="relative shrink-0 overflow-hidden bg-ink px-5 pb-5 pt-6 text-white">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-brand/25 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-16 h-48 w-48 rounded-full bg-brand/10 blur-3xl" />
          <div className="relative flex items-start justify-between gap-4">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-ink">
                <Bike size={12} strokeWidth={2.8} /> New ride offer
              </span>
              <p className="mt-3 flex items-baseline gap-2">
                <span className="truncate text-[34px] font-black leading-none tracking-tight tabular-nums">
                  {formatRupees(ride.farePaise)}
                </span>
                {Number(ride.surge) > 1 ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-brand">
                    <Flame size={10} /> {Number(ride.surge).toFixed(2)}x
                  </span>
                ) : null}
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-white/55">Estimated fare · paid in app</p>
            </div>
            <CountdownRing expiresAt={offer.expiresAt} serverOffsetMs={serverOffsetMs} durationMs={durationMs} onExpire={onExpire} />
          </div>
          <div className="relative mt-4 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90">
              <MapPin size={11} className="text-brand" />
              {formatDistance(Number(ride.distanceToPickupM) || 0)} to pickup
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90">
              <Star size={11} className="fill-brand text-brand" />
              {ride.riderName || 'Rider nearby'}
            </span>
          </div>
        </div>

        {/* Route body */}
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-none px-5 py-4">
          <RouteTimeline
            pickup={ride.pickup?.address}
            drop={ride.drop?.address}
            pickupMeta={
              <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                {formatDistance(Number(ride.distanceToPickupM) || 0)} from your current position
              </p>
            }
          />
          <div className="mt-4 flex items-start gap-2 rounded-2xl bg-surface-sunken px-3.5 py-3">
            <Clock size={13} className="mt-0.5 shrink-0 text-ink-muted" />
            <p className="text-[11px] leading-snug text-ink-muted">
              Serve pickup inside the offer window — otherwise the request moves to the next captain.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="shrink-0 border-t border-line bg-white px-5 pb-5 pt-4 safe-bottom">
          <Button block size="lg" icon={Check} className="h-14 text-base" onClick={() => handle('accept')} disabled={Boolean(busy)}>
            {busy === 'accept' ? 'Accepting…' : 'Accept ride'}
          </Button>
          <Button block variant="ghost" className="mt-2 h-11 text-ink-muted" onClick={() => handle('decline')} disabled={Boolean(busy)}>
            Decline
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Captain home: approval gate, online toggle, today's earnings, live position and full-screen offer card. */
export default function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { profile, fetchMe, fetchEarnings, setStatus } = useCaptain();

  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState(null);
  const [noProfile, setNoProfile] = useState(false);
  const [earnings, setEarnings] = useState(null);
  const [earningsLoading, setEarningsLoading] = useState(true);
  const [earningsError, setEarningsError] = useState(null);
  const [toggling, setToggling] = useState(false);
  const [position, setPosition] = useState(null);
  const [geoError, setGeoError] = useState(null);
  const [demoPosition, setDemoPosition] = useState(null);
  const [offer, setOffer] = useState(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [offerDurationMs, setOfferDurationMs] = useState(DEFAULT_OFFER_MS);
  const [assignedRideId, setAssignedRideId] = useState(null);

  const positionRef = useRef(null);
  const captainIdRef = useRef(null);
  const socketRef = useRef(null);
  const acceptTimeoutRef = useRef(null);
  const navigateRef = useRef('');
  const offerRef = useRef(null);
  offerRef.current = offer;

  const loadProfile = useCallback(async () => {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const me = await fetchMe();
      setNoProfile(false);
      if (me?.id) {
        captainIdRef.current = me.id;
      }
      if (me?.currentRideId) setAssignedRideId(String(me.currentRideId));
    } catch (err) {
      if (err?.code === 'NOT_FOUND' || err?.code === 'FORBIDDEN') setNoProfile(true);
      else setProfileError(err);
    } finally {
      setProfileLoading(false);
    }
  }, [fetchMe]);

  const loadEarnings = useCallback(async () => {
    setEarningsLoading(true);
    setEarningsError(null);
    try {
      const data = await fetchEarnings();
      setEarnings(data);
    } catch (err) {
      setEarningsError(err);
    } finally {
      setEarningsLoading(false);
    }
  }, [fetchEarnings]);

  useEffect(() => {
    loadProfile();
    loadEarnings();
  }, [loadProfile, loadEarnings]);

  // Own position: watchPosition keeps the map marker and the emitted location fresh.
  useEffect(() => {
    if (!navigator.geolocation) {
      setGeoError(new Error('Geolocation unavailable'));
      return undefined;
    }
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        positionRef.current = next;
        setPosition(next);
        setGeoError(null);
      },
      (err) => setGeoError(err),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  const clearOffer = useCallback(() => {
    if (acceptTimeoutRef.current) {
      clearTimeout(acceptTimeoutRef.current);
      acceptTimeoutRef.current = null;
    }
    setOffer(null);
  }, []);

  // Location pipeline: captain:location every 4 s while ONLINE (server rate-limits at 1/s).
  useEffect(() => {
    const status = profile?.status;
    if (status !== 'ONLINE') return undefined;
    const socket = socketRef.current || getSocket() || connectSocket();
    if (!socket) return undefined;
    const send = () => {
      const p = positionRef.current;
      if (!p) return;
      socket.emit('captain:location', { lat: p.lat, lng: p.lng, heading: 0, ts: Date.now() });
    };
    send();
    const timer = setInterval(send, 4000);
    return () => clearInterval(timer);
  }, [profile?.status]);

  useEffect(() => {
    const socket = connectSocket();
    if (!socket) {
      toast.error('Realtime connection unavailable');
      return undefined;
    }
    socketRef.current = socket;

    const onReady = (payload) => {
      if (payload?.captainId) {
        captainIdRef.current = payload.captainId;
      }
    };

    const onOffer = (payload) => {
      if (!payload?.rideId) return;
      const serverTime = Date.parse(payload.serverTime);
      const offset = Number.isFinite(serverTime) ? serverTime - Date.now() : 0;
      const expires = Date.parse(payload.expiresAt);
      setServerOffsetMs(offset);
      setOfferDurationMs(Number.isFinite(expires) && Number.isFinite(serverTime) ? Math.max(1000, expires - serverTime) : DEFAULT_OFFER_MS);
      setOffer(payload);
      toast('New ride offer!', { icon: '🔔', id: `offer-${payload.offerId || payload.rideId}` });
    };

    const onResult = (res) => {
      if (!res) return;
      if (res.ok) {
        if (res.data?.declined) {
          toast('Offer declined');
          clearOffer();
          return;
        }
        const rideId = res.data?.rideId || offerRef.current?.rideId;
        if (rideId) {
          toast.success('Offer accepted');
          clearOffer();
          navigateRef.current = String(rideId);
          navigate(`/captain/ride/${rideId}`);
        }
      } else {
        toast.error(res.error?.message || 'Offer could not be accepted');
        clearOffer();
      }
    };

    const onRideUpdate = (payload) => {
      if (!payload?.rideId) return;
      const rideId = String(payload.rideId);
      const rideCaptainId = payload.captainId || payload.ride?.captainId || payload.captain?.id;
      const mine = rideCaptainId ? String(rideCaptainId) === String(captainIdRef.current) : true;
      if (!mine) return;
      const status = payload.status;
      if (['ACCEPTED', 'ARRIVED', 'STARTED'].includes(status)) {
        setAssignedRideId(rideId);
        if (status === 'ACCEPTED' && navigateRef.current !== rideId && !offerRef.current) {
          navigateRef.current = rideId;
          toast.success('You have a ride assigned');
          navigate(`/captain/ride/${rideId}`);
        }
      }
      if (['COMPLETED', 'CANCELLED', 'NO_CAPTAIN'].includes(status) && offerRef.current?.rideId !== rideId) {
        setAssignedRideId((current) => (current === rideId ? null : current));
      }
    };

    socket.on('socket:ready', onReady);
    socket.on('offer:new', onOffer);
    socket.on('offer:result', onResult);
    socket.on('ride:update', onRideUpdate);
    return () => {
      socket.off('socket:ready', onReady);
      socket.off('offer:new', onOffer);
      socket.off('offer:result', onResult);
      socket.off('ride:update', onRideUpdate);
    };
  }, [navigate, clearOffer]);

  useEffect(
    () => () => {
      if (acceptTimeoutRef.current) clearTimeout(acceptTimeoutRef.current);
    },
    []
  );

  const acceptOffer = (incoming) => {
    const socket = socketRef.current || getSocket();
    if (!socket) {
      toast.error('Realtime connection unavailable — try again');
      clearOffer();
      return;
    }
    socket.emit('offer:accept', { rideId: incoming.rideId, offerId: incoming.offerId });
    if (acceptTimeoutRef.current) clearTimeout(acceptTimeoutRef.current);
    acceptTimeoutRef.current = setTimeout(() => {
      toast.error('No response from server — offer dismissed');
      clearOffer();
    }, 10000);
  };

  const declineOffer = (incoming) => {
    const socket = socketRef.current || getSocket();
    if (socket) socket.emit('offer:decline', { rideId: incoming.rideId, offerId: incoming.offerId });
    toast('Offer declined');
    clearOffer();
  };

  const expireOffer = () => {
    toast('Offer expired', { icon: '⏳' });
    clearOffer();
  };

  const approved = profile?.approved === true;
  const status = profile?.status || 'OFFLINE';
  const online = status === 'ONLINE';
  const onTrip = status === 'ON_TRIP';
  const displayPosition = position || demoPosition;
  const mapCenter = useMemo(
    () => displayPosition || DEMO_LOCATION,
    [displayPosition?.lat, displayPosition?.lng]
  );
  const routeToRide = assignedRideId || profile?.currentRideId;
  const ratingAvg = Number(earnings?.rating?.avg || 0);
  const ratingCount = Number(earnings?.rating?.count || 0);
  const cancelPct = Math.round(Number(profile?.stats?.cancelRate || 0) * 100);
  const totalRides = Number(profile?.stats?.totalRides || 0);
  const firstName = user?.name ? user.name.split(' ')[0] : '';

  const toggleOnline = async () => {
    if (toggling) return;
    if (!approved) {
      toast.error('Waiting for admin approval before going online');
      return;
    }
    const next = online ? 'OFFLINE' : 'ONLINE';
    setToggling(true);
    try {
      await setStatus(next);
      toast.success(next === 'ONLINE' ? 'You are online — offers will arrive here' : 'You are offline');
    } catch (err) {
      toast.error(err?.message || 'Could not update status');
      if (err?.code === 'FORBIDDEN') loadProfile();
    } finally {
      setToggling(false);
    }
  };

  const useDemoLocation = async () => {
    try {
      const p = await getBrowserPosition();
      positionRef.current = p;
      setPosition(p);
      setGeoError(null);
      toast.success('Location acquired');
    } catch {
      positionRef.current = DEMO_LOCATION;
      setDemoPosition(DEMO_LOCATION);
      toast('Using demo location near Mathura', { icon: '📍' });
    }
  };

  const subtitle = !approved ? 'Approval pending' : onTrip ? 'On a trip · Mathura' : online ? 'Online · Mathura' : 'Offline · Mathura';

  return (
    <Layout
      title={firstName ? `Hi ${firstName}` : 'Captain home'}
      subtitle={subtitle}
      className="max-w-6xl"
      headerRight={
        <div className="flex items-center gap-2">
          <Link
            to="/captain/earnings"
            className="flex items-center gap-1.5 rounded-full bg-brand px-3 py-2 text-xs font-black text-ink shadow-glow"
          >
            <Wallet size={14} strokeWidth={2.5} />
            <span className="tabular-nums">{earningsLoading ? '···' : formatRupees(earnings?.todayPaise || 0)}</span>
          </Link>
          <AvatarMenu />
        </div>
      }
    >
      <div className="space-y-4">
        {profileLoading ? (
          <>
            <Skeleton className="h-60 w-full rounded-3xl" />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
              <div className="space-y-4">
                <Skeleton className="h-36 w-full rounded-2xl" />
                <Skeleton className="h-28 w-full rounded-2xl" />
              </div>
              <Skeleton className="h-72 w-full rounded-3xl" />
            </div>
          </>
        ) : profileError ? (
          <ErrorState error={profileError} onRetry={loadProfile} title="Could not load your profile" />
        ) : noProfile ? (
          <div className="mx-auto w-full max-w-xl space-y-4 py-2">
            <section className="relative overflow-hidden rounded-3xl bg-brand p-6 text-ink shadow-glow">
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/30 blur-2xl" />
              <div className="relative">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-ink text-brand shadow-float">
                  <Bike size={28} strokeWidth={2.2} />
                </span>
                <h2 className="mt-4 text-2xl font-black tracking-tight">Finish your captain onboarding</h2>
                <p className="mt-1.5 max-w-sm text-sm font-medium leading-snug text-ink/70">
                  Add your bike details and licence document so an admin can approve you for ride offers.
                </p>
                <Link to="/captain/onboarding" className="btn-dark mt-5 block w-full text-base">
                  Start onboarding <ChevronRight size={16} />
                </Link>
              </div>
            </section>
            <div className="card">
              <CardHeading icon={Sparkles} title="Three quick steps" hint="Takes about two minutes." />
              <ol className="mt-3 space-y-2.5">
                {['Add vehicle number, model and colour', 'Upload a licence PDF or photo', 'Wait for admin approval'].map((step, i) => (
                  <li key={step} className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] font-black text-ink">{i + 1}</span>
                    <span className="text-xs font-semibold text-ink-soft">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : (
          <>
            {!approved ? (
              <div className="rounded-2xl border border-brand-300 bg-brand-50 p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-ink">
                    <Clock size={16} strokeWidth={2.5} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black tracking-tight text-ink">Approval in progress</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                      Documents submitted — an admin is verifying your bike and licence. Going online unlocks right after.
                    </p>
                  </div>
                </div>
                <Link to="/captain/onboarding" className="btn-secondary mt-3 w-full text-xs">
                  View onboarding status <ChevronRight size={14} />
                </Link>
              </div>
            ) : null}

            {routeToRide ? (
              <Link to={`/captain/ride/${routeToRide}`} className="flex items-center gap-3 rounded-2xl bg-ink px-4 py-3.5 text-white shadow-float">
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-ink">
                  <Bike size={18} strokeWidth={2.4} />
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-success ring-2 ring-ink" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Active ride</span>
                  <span className="block truncate text-sm font-bold">Trip in progress — tap to continue</span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-brand" />
              </Link>
            ) : null}

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start">
              {/* Left column: presence + earnings hero, vehicle summary */}
              <div className="space-y-4">
                <section className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-float">
                  <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-brand/20 blur-3xl" />
                  <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-16 h-52 w-52 rounded-full bg-brand/10 blur-3xl" />
                  <div className="relative">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <SectionLabel className="text-white/50">Captain dashboard</SectionLabel>
                        <div className="mt-2">
                          <CaptainStatusPill status={status} approved={approved} dark />
                        </div>
                      </div>
                      <OnlineSwitch online={online || onTrip} busy={toggling} disabled={!approved || onTrip} onToggle={toggleOnline} />
                    </div>

                    <div className="mt-5 flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/50">Today</p>
                        <p className="mt-1 truncate text-[40px] font-black leading-none tracking-tight tabular-nums">
                          {formatRupees(earnings?.todayPaise || 0)}
                        </p>
                        <p className="mt-2 text-[11px] font-medium text-white/55">
                          This week <span className="font-bold text-white">{formatRupees(earnings?.weekPaise || 0)}</span>
                          <span className="mx-1 text-white/25">·</span>
                          {earnings?.perRide?.length || 0} rides
                        </p>
                      </div>
                      {ratingCount > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white">
                          <Star size={11} className="fill-brand text-brand" />
                          {ratingAvg.toFixed(1)}
                        </span>
                      ) : null}
                    </div>

                    {earningsLoading ? (
                      <div className="mt-4 flex h-14 items-end gap-1.5" aria-hidden="true">
                        {[45, 70, 35, 90, 55, 80, 30].map((h, i) => (
                          <span key={i} className="flex h-full flex-1 items-end rounded-full bg-white/5">
                            <span className="w-full animate-pulse rounded-full bg-white/10" style={{ height: `${h}%` }} />
                          </span>
                        ))}
                      </div>
                    ) : earningsError ? (
                      <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl bg-white/10 px-3 py-2">
                        <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/70">
                          <AlertTriangle size={12} /> Earnings unavailable
                        </span>
                        <button type="button" className="text-[11px] font-bold text-brand" onClick={loadEarnings}>
                          Retry
                        </button>
                      </div>
                    ) : (
                      <div className="mt-4 flex items-end justify-between gap-4">
                        <WeekBars days={earnings?.days || []} className="w-full max-w-[220px]" />
                        <Link to="/captain/earnings" className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-bold text-brand">
                          Earnings <ChevronRight size={13} />
                        </Link>
                      </div>
                    )}

                    <p className="mt-3 text-[11px] leading-snug text-white/50">
                      {onTrip
                        ? 'Finish the active trip to receive new offers.'
                        : online
                          ? 'Location is being shared — offers can arrive any moment.'
                          : approved
                            ? 'Go online to start receiving ride offers around Mathura.'
                            : 'Your switch unlocks after an admin approves your documents.'}
                    </p>
                  </div>
                </section>

                {approved && !onTrip && !position ? (
                  <Button block variant="secondary" onClick={useDemoLocation} icon={LocateFixed} className="justify-center">
                    Enable location / use demo position
                  </Button>
                ) : null}

                <div className="card">
                  <CardHeading
                    icon={Bike}
                    title="Your vehicle"
                    hint={[profile?.vehicle?.model, profile?.vehicle?.colour].filter(Boolean).join(' · ') || 'Add your bike details'}
                    action={
                      approved ? (
                        <Badge tone="success">
                          <BadgeCheck size={11} /> Verified
                        </Badge>
                      ) : (
                        <Badge tone="warning">
                          <Clock size={11} /> Pending
                        </Badge>
                      )
                    }
                  />
                  <div className="mt-3 flex items-center gap-3 rounded-2xl bg-surface-sunken px-3.5 py-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand text-ink shadow-glow">
                      <Bike size={20} strokeWidth={2.4} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-black tracking-tight">{profile?.vehicle?.number || '—'}</p>
                      <p className="truncate text-[11px] font-medium text-ink-muted">Bike taxi · Mathura</p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 divide-x divide-line rounded-2xl border border-line py-2.5 text-center">
                    <div className="min-w-0 px-1">
                      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-muted">Rides</p>
                      <p className="mt-0.5 truncate text-sm font-black tabular-nums">{totalRides}</p>
                    </div>
                    <div className="min-w-0 px-1">
                      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-muted">Rating</p>
                      <p className="mt-0.5 truncate text-sm font-black tabular-nums">{ratingCount ? ratingAvg.toFixed(1) : '—'}</p>
                    </div>
                    <div className="min-w-0 px-1">
                      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-muted">Cancel</p>
                      <p className="mt-0.5 truncate text-sm font-black tabular-nums">{cancelPct}%</p>
                    </div>
                  </div>
                  {ratingCount > 0 ? (
                    <div className="mt-3 flex items-center gap-2">
                      <Stars avg={ratingAvg} size={12} />
                      <span className="text-[11px] font-medium text-ink-muted">{ratingCount} rider ratings</span>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Right column: live map + tips */}
              <div className="space-y-4">
                <div className="card overflow-hidden p-0">
                  <div className="flex items-start justify-between gap-2 px-4 pb-3 pt-4">
                    <div className="min-w-0">
                      <SectionLabel icon={Crosshair}>Your position</SectionLabel>
                      <p className="mt-1 truncate text-sm font-black tracking-tight">
                        {position ? 'Live GPS tracking' : demoPosition ? 'Demo position · Mathura' : geoError ? 'Location unavailable' : 'Locating your bike…'}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-ink-muted">
                        {displayPosition
                          ? `${displayPosition.lat.toFixed(4)}, ${displayPosition.lng.toFixed(4)}`
                          : 'Allow location so nearby riders can find you.'}
                      </p>
                    </div>
                    <Badge tone={displayPosition ? 'success' : geoError ? 'danger' : 'soft'} dot>
                      {displayPosition ? 'Live' : geoError ? 'Off' : 'Locating'}
                    </Badge>
                  </div>
                  <div className="relative h-52 w-full overflow-hidden bg-surface-sunken sm:h-60">
                    <BaseMap center={mapCenter} zoom={15} className="h-full w-full">
                      {displayPosition ? <GlidingMarker position={displayPosition} label="Your position" /> : null}
                    </BaseMap>
                    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-ink/30 to-transparent" />
                    <div className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-ink shadow-card backdrop-blur">
                      <span className={cn('h-1.5 w-1.5 rounded-full', displayPosition ? 'bg-success' : 'bg-danger')} />
                      {displayPosition ? 'GPS active' : 'Enable GPS'}
                    </div>
                    <button
                      type="button"
                      onClick={useDemoLocation}
                      aria-label="Use my current location"
                      className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white/95 text-ink shadow-float backdrop-blur transition hover:bg-white active:scale-95"
                    >
                      <LocateFixed size={17} strokeWidth={2.4} className={position ? 'text-ink' : 'text-ink-muted'} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                      {position ? (
                        <>
                          <BadgeCheck size={12} className="shrink-0 text-success" />
                          <span className="truncate">Location updated from your device</span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle size={12} className="shrink-0 text-danger" />
                          <span className="truncate">Allow location for accurate pickups</span>
                        </>
                      )}
                    </span>
                    <button type="button" onClick={useDemoLocation} className="shrink-0 text-[11px] font-bold text-ink">
                      {position ? 'Refresh' : 'Use demo'}
                    </button>
                  </div>
                </div>

                <div className="card">
                  <CardHeading icon={Sparkles} title="Captain tips" hint="Small habits, more rides." />
                  <ul className="mt-3 space-y-3">
                    {[
                      { icon: Zap, title: 'Accept within 15 seconds', body: 'Offers move to the next captain when the countdown ring runs out.' },
                      { icon: Navigation, title: 'Keep location on', body: 'Live GPS puts you in nearby dispatch and matches you faster.' },
                      { icon: ShieldCheck, title: 'Start trips with the OTP', body: 'Never start a trip before the rider shares the 4-digit code.' },
                    ].map((tip) => (
                      <li key={tip.title} className="flex gap-2.5">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand/20 text-ink">
                          <tip.icon size={13} strokeWidth={2.5} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ink">{tip.title}</p>
                          <p className="text-[11px] leading-snug text-ink-muted">{tip.body}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {offer ? (
        <OfferCard
          offer={offer}
          serverOffsetMs={serverOffsetMs}
          durationMs={offerDurationMs}
          onAccept={acceptOffer}
          onDecline={declineOffer}
          onExpire={expireOffer}
        />
      ) : null}
    </Layout>
  );
}
