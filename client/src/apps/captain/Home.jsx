import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  BadgeCheck,
  Bike,
  ChevronRight,
  Clock,
  LocateFixed,
  MapPin,
  Navigation,
  Power,
  Star,
  Wallet,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Skeleton from '../../components/Skeleton.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import GlidingMarker from '../../map/GlidingMarker.jsx';
import useAuth from '../../store/auth.js';
import useCaptain from '../../store/captain.js';
import { connectSocket, getSocket } from '../../lib/socket.js';
import { formatRupees } from '../../lib/money.js';
import { formatDistance } from '../../lib/geo.js';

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
  const size = 78;
  const stroke = 7;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const color = secs <= 5 ? '#DC2626' : secs <= 10 ? '#FFD400' : '#16A34A';
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-label={`${secs} seconds left`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#E5E7EB" strokeWidth={stroke} />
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
      <span className="absolute inset-0 flex items-center justify-center text-lg font-black tabular-nums">{secs}s</span>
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
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-ink/60 p-3 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-sheet">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="badge bg-brand text-ink">
              <Bike size={13} /> New ride offer
            </span>
            <p className="mt-2 truncate text-lg font-black">
              {formatRupees(ride.farePaise)}
              {Number(ride.surge) > 1 ? (
                <span className="badge ml-2 bg-amber-100 align-middle text-amber-800">
                  {Number(ride.surge).toFixed(2)}x surge
                </span>
              ) : null}
            </p>
            <p className="mt-0.5 text-xs text-neutral-500">
              {ride.riderName ? `Rider: ${ride.riderName}` : 'Rider nearby'} · Distance to pickup{' '}
              <span className="font-semibold text-ink">{formatDistance(Number(ride.distanceToPickupM) || 0)}</span>
            </p>
          </div>
          <CountdownRing expiresAt={offer.expiresAt} serverOffsetMs={serverOffsetMs} durationMs={durationMs} onExpire={onExpire} />
        </div>

        <div className="mt-4 space-y-3 rounded-2xl bg-neutral-50 p-3">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 rounded-full bg-success/10 p-1.5 text-success">
              <MapPin size={14} />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Pickup</p>
              <p className="truncate text-sm font-semibold">{ride.pickup?.address || 'Pickup point'}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <span className="mt-0.5 rounded-full bg-danger/10 p-1.5 text-danger">
              <Navigation size={14} />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Drop</p>
              <p className="truncate text-sm">{ride.drop?.address || 'Drop point'}</p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-[1fr_auto] items-end gap-3">
          <button type="button" className="btn-primary h-14 text-base" onClick={() => handle('accept')} disabled={Boolean(busy)}>
            {busy === 'accept' ? 'Accepting…' : 'Accept ride'}
          </button>
          <button type="button" className="btn-secondary px-3" onClick={() => handle('decline')} disabled={Boolean(busy)}>
            Decline
          </button>
        </div>
        <p className="mt-2 text-center text-[11px] text-neutral-500">Serve pickup within the offer window or it expires.</p>
      </div>
    </div>
  );
}

function OnlineSwitch({ online, disabled, busy, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={online}
      aria-label="Toggle online status"
      disabled={disabled || busy}
      onClick={onToggle}
      className={`relative inline-flex h-9 w-16 shrink-0 items-center rounded-full transition ${
        online ? 'bg-success' : 'bg-neutral-300'
      } disabled:opacity-50`}
    >
      <span
        className={`absolute flex h-7 w-7 items-center justify-center rounded-full bg-white text-[11px] shadow transition-all ${
          online ? 'left-8 text-success' : 'left-1 text-neutral-500'
        }`}
      >
        {busy ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Power size={14} />}
      </span>
    </button>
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

  return (
    <Layout
      title="Captain"
      subtitle={user?.name || 'Rapido-lite captain'}
      headerRight={
        <Link to="/captain/earnings" className="btn-secondary min-h-[36px] px-3 text-xs">
          <Wallet size={15} /> Earnings
        </Link>
      }
    >
      <div className="mx-auto w-full max-w-md space-y-3 p-4 pb-24">
        {profileLoading ? (
          <div className="card space-y-3">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : profileError ? (
          <ErrorState error={profileError} onRetry={loadProfile} title="Could not load your profile" />
        ) : noProfile ? (
          <EmptyState
            icon={Bike}
            title="Complete your onboarding"
            description="Add your bike details and licence document so an admin can approve you."
            action={
              <Link to="/captain/onboarding" className="btn-primary mt-1">
                Start onboarding <ChevronRight size={16} />
              </Link>
            }
          />
        ) : (
          <>
            {!approved ? (
              <div className="card border border-amber-300 bg-amber-50">
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                  <Clock size={16} /> Waiting for admin approval
                </p>
                <p className="mt-1 text-xs text-amber-800">
                  Your documents are submitted. You can go online and receive offers once an admin approves your account.
                </p>
                <Link to="/captain/onboarding" className="btn-secondary mt-3 w-full border-amber-300 bg-white text-xs">
                  View onboarding status <ChevronRight size={14} />
                </Link>
              </div>
            ) : null}

            <div className="card">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-base font-bold">
                    {onTrip ? 'On a trip' : online ? 'You are online' : 'You are offline'}
                    <span
                      className={`badge ${
                        onTrip ? 'bg-blue-100 text-blue-800' : online ? 'bg-green-100 text-green-800' : 'bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      {status.replace('_', ' ')}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-neutral-500">
                    {onTrip
                      ? 'Finish the active ride to receive new offers.'
                      : online
                        ? 'Your live location is shared and offers can arrive any moment.'
                        : approved
                          ? 'Go online to start receiving ride offers.'
                          : 'Approval pending — toggle unlocks after admin review.'}
                  </p>
                </div>
                <OnlineSwitch online={online} disabled={!approved || onTrip} busy={toggling} onToggle={toggleOnline} />
              </div>
              {approved && !onTrip && !online && !position ? (
                <button type="button" className="btn-secondary mt-3 w-full text-xs" onClick={useDemoLocation}>
                  <LocateFixed size={14} /> Enable location / use demo position
                </button>
              ) : null}
              {routeToRide ? (
                <Link to={`/captain/ride/${routeToRide}`} className="btn-primary mt-3 w-full text-sm">
                  <Bike size={16} /> Open active ride <ChevronRight size={16} />
                </Link>
              ) : null}
            </div>

            <div className="card">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Today&apos;s earnings</p>
                <Link to="/captain/earnings" className="inline-flex items-center gap-1 text-xs font-semibold text-ink">
                  View all <ChevronRight size={14} />
                </Link>
              </div>
              {earningsLoading ? (
                <div className="mt-2 space-y-2">
                  <Skeleton className="h-8 w-32" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              ) : earningsError ? (
                <div className="mt-2">
                  <p className="flex items-center gap-1.5 text-xs text-neutral-500">
                    <AlertTriangle size={14} className="text-danger" /> Earnings unavailable right now.
                  </p>
                  <button type="button" className="btn-secondary mt-2 min-h-[36px] px-3 text-xs" onClick={loadEarnings}>
                    Retry
                  </button>
                </div>
              ) : (
                <div className="mt-2 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-2xl font-black">{formatRupees(earnings?.todayPaise || 0)}</p>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      This week {formatRupees(earnings?.weekPaise || 0)} · {earnings?.perRide?.length || 0} rides
                    </p>
                  </div>
                  {earnings?.rating ? (
                    <span className="badge bg-brand/20 text-ink">
                      <Star size={13} className="fill-brand" /> {Number(earnings.rating.avg).toFixed(1)} ({earnings.rating.count})
                    </span>
                  ) : null}
                </div>
              )}
            </div>

            <div className="card p-0">
              <div className="flex items-center justify-between px-4 pt-3">
                <p className="text-sm font-semibold">Your live position</p>
                <span className="badge bg-neutral-100 text-neutral-600">
                  {position ? 'Live' : geoError ? 'Location off' : 'Locating…'}
                </span>
              </div>
              <div className="mt-2 h-44 w-full overflow-hidden rounded-b-2xl">
                <BaseMap center={mapCenter} zoom={15} className="h-full w-full">
                  {displayPosition ? <GlidingMarker position={displayPosition} label="Your position" /> : null}
                </BaseMap>
              </div>
              <div className="flex items-center justify-between gap-2 px-4 py-2 text-[11px] text-neutral-500">
                <span className="flex items-center gap-1">
                  {geoError ? <AlertTriangle size={12} className="text-danger" /> : <BadgeCheck size={12} className="text-success" />}
                  {geoError ? 'Allow location for accurate pickups.' : 'Location updated from your device.'}
                </span>
                {!position ? (
                  <button type="button" className="font-semibold text-ink" onClick={useDemoLocation}>
                    Use demo
                  </button>
                ) : (
                  <Link to="/captain/earnings" className="inline-flex items-center gap-1 font-semibold text-ink">
                    <Star size={12} /> Stats
                  </Link>
                )}
              </div>
            </div>

            <div className="card flex items-center gap-3">
              <span className="rounded-full bg-brand/20 p-2 text-ink">
                <Navigation size={16} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">Vehicle {profile?.vehicle?.number || '—'}</p>
                <p className="truncate text-[11px] text-neutral-500">
                  {profile?.stats
                    ? `${profile.stats.totalRides || 0} rides · cancel rate ${(Number(profile.stats.cancelRate || 0) * 100).toFixed(0)}%`
                    : 'Awaiting stats'}
                </p>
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
