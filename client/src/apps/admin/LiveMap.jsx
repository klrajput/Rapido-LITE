import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Marker, Polyline, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import {
  Activity,
  Bike,
  Clock,
  LocateFixed,
  MapPin,
  Radio,
  RefreshCw,
  Signal,
  WifiOff,
} from 'lucide-react';
import Skeleton from '../../components/Skeleton.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import api from '../../lib/api.js';
import { connectSocket } from '../../lib/socket.js';
import { formatRupees, formatDate } from '../../lib/money.js';

const DEMO_CENTER = { lat: 27.4924, lng: 77.6737 };
const STATUS_COLOR = { ONLINE: '#FFD400', ON_TRIP: '#2563EB', OFFLINE: '#9CA3AF' };
const FILTERS = [
  { key: 'ONLINE', label: 'Online' },
  { key: 'ON_TRIP', label: 'On trip' },
  { key: 'OFFLINE', label: 'Offline' },
];

const hasCoords = (c) => Number.isFinite(Number(c?.lat)) && Number.isFinite(Number(c?.lng));

function captainIcon(status, stale) {
  const color = STATUS_COLOR[status] || STATUS_COLOR.OFFLINE;
  return L.divIcon({
    className: '',
    html: `<div style="width:26px;height:26px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45);opacity:${
      stale ? 0.55 : 1
    };display:flex;align-items:center;justify-content:center">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M5.5 17.5 9 9h5l4 8"/><path d="M9 9h6"/></svg>
    </div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

function placeIcon(color) {
  return L.divIcon({
    className: '',
    html: `<div style="width:14px;height:14px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

const PICKUP_ICON = placeIcon('#16A34A');
const DROP_ICON = placeIcon('#DC2626');

function rideStatusBadge(status) {
  const tone =
    status === 'STARTED'
      ? 'bg-blue-100 text-blue-800'
      : status === 'ACCEPTED' || status === 'ARRIVED'
        ? 'bg-green-100 text-green-800'
        : 'bg-brand/30 text-ink';
  return <span className={`badge ${tone}`}>{String(status || '').replace('_', ' ')}</span>;
}

/** Admin live ops: map of captains coloured by status, status filters and the active rides list. */
export default function LiveMap() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pollError, setPollError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [filters, setFilters] = useState({ ONLINE: true, ON_TRIP: true, OFFLINE: true });
  const [map, setMap] = useState(null);
  const [fitToken, setFitToken] = useState(0);

  const dataRef = useRef(null);
  dataRef.current = data;
  const fittedRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const payload = await api.get('/admin/live');
      setData(payload);
      setLastUpdated(Date.now());
      setPollError(false);
      setError(null);
    } catch (err) {
      if (dataRef.current) setPollError(true);
      else setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Poll every 2 s (ADM-1) and keep the admin:live socket as a faster push when available.
  useEffect(() => {
    load();
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const socket = connectSocket();
    if (!socket) return undefined;
    setSocketConnected(Boolean(socket.connected));
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    const onLive = (payload) => {
      if (!payload) return;
      setData((current) => ({ ...current, ...payload }));
      setLastUpdated(Date.now());
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('admin:live', onLive);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('admin:live', onLive);
    };
  }, []);

  const captains = useMemo(() => data?.captains || [], [data]);
  const activeRides = useMemo(() => data?.activeRides || [], [data]);

  const counts = useMemo(
    () => ({
      online: captains.filter((c) => c.status === 'ONLINE').length,
      onTrip: captains.filter((c) => c.status === 'ON_TRIP').length,
      offline: captains.filter((c) => c.status === 'OFFLINE').length,
      pending: captains.filter((c) => !c.approved).length,
      stale: captains.filter((c) => c.stale).length,
    }),
    [captains]
  );

  const visibleCaptains = useMemo(() => captains.filter((c) => hasCoords(c) && filters[c.status] !== false), [captains, filters]);
  const fitPoints = useMemo(() => visibleCaptains.map((c) => [Number(c.lat), Number(c.lng)]), [visibleCaptains]);

  useEffect(() => {
    if (!map || fittedRef.current || !fitPoints.length) return;
    fittedRef.current = true;
    if (fitPoints.length === 1) map.setView(fitPoints[0], 14);
    else map.fitBounds(fitPoints, { padding: [30, 30], maxZoom: 15 });
  }, [map, fitPoints, fitToken]);

  const recenter = () => {
    fittedRef.current = false;
    setFitToken((n) => n + 1);
  };

  const rideCaptainName = (captainId) => captains.find((c) => String(c.id) === String(captainId))?.name;

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (error) return <ErrorState error={error} onRetry={load} title="Could not load live operations" />;

  return (
    <div className="space-y-3">
      <div className="card">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <Radio size={15} className="text-success" /> Live map
          </p>
          <div className="flex items-center gap-1.5">
            <span className={`badge ${socketConnected ? 'bg-green-100 text-green-800' : 'bg-neutral-100 text-neutral-600'}`}>
              <Signal size={11} /> {socketConnected ? 'Socket + poll' : 'Poll 2 s'}
            </span>
            <button type="button" onClick={load} aria-label="Refresh live data" className="rounded-full bg-neutral-100 p-1.5 text-ink">
              <RefreshCw size={14} />
            </button>
          </div>
        </div>
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-neutral-500">
          <Clock size={11} /> Updated {lastUpdated ? new Date(lastUpdated).toLocaleTimeString('en-IN') : '—'} · {visibleCaptains.length} of{' '}
          {captains.length} captains on map
        </p>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {FILTERS.map((f) => {
            const active = filters[f.key] !== false;
            const count = f.key === 'ONLINE' ? counts.online : f.key === 'ON_TRIP' ? counts.onTrip : counts.offline;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilters((prev) => ({ ...prev, [f.key]: !active }))}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  active ? 'border-ink bg-white text-ink' : 'border-neutral-200 bg-neutral-100 text-neutral-400'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-white shadow"
                  style={{ backgroundColor: STATUS_COLOR[f.key], opacity: active ? 1 : 0.35 }}
                />
                {f.label} {count}
              </button>
            );
          })}
        </div>

        <div className="relative mt-2 h-64 w-full overflow-hidden rounded-xl bg-neutral-200">
          <BaseMap center={DEMO_CENTER} zoom={12} onReady={setMap} className="h-full w-full">
            {activeRides.map((ride) => {
              const pickup = Array.isArray(ride.pickup) ? ride.pickup : null;
              const drop = Array.isArray(ride.drop) ? ride.drop : null;
              return (
                <Fragment key={ride.id}>
                  {pickup ? (
                    <Marker position={[Number(pickup[1]), Number(pickup[0])]} icon={PICKUP_ICON}>
                      <Tooltip direction="top" offset={[0, -8]}>
                        Pickup · {ride.riderName || 'Rider'}
                      </Tooltip>
                    </Marker>
                  ) : null}
                  {drop ? (
                    <Marker position={[Number(drop[1]), Number(drop[0])]} icon={DROP_ICON}>
                      <Tooltip direction="top" offset={[0, -8]}>
                        Drop · {ride.riderName || 'Rider'}
                      </Tooltip>
                    </Marker>
                  ) : null}
                  {pickup && drop ? (
                    <Polyline
                      positions={[
                        [Number(pickup[1]), Number(pickup[0])],
                        [Number(drop[1]), Number(drop[0])],
                      ]}
                      pathOptions={{ color: '#2563EB', weight: 2, opacity: 0.7, dashArray: '5 6' }}
                    />
                  ) : null}
                </Fragment>
              );
            })}
            {visibleCaptains.map((c) => (
              <Marker key={c.id} position={[Number(c.lat), Number(c.lng)]} icon={captainIcon(c.status, c.stale)}>
                <Tooltip direction="top" offset={[0, -12]}>
                  {c.name || 'Captain'} · {String(c.status || '').replace('_', ' ')}
                  {c.stale ? ' · stale' : ''}
                </Tooltip>
              </Marker>
            ))}
          </BaseMap>
          <button
            type="button"
            onClick={recenter}
            aria-label="Recenter map on captains"
            className="absolute bottom-2 right-2 z-[500] rounded-full bg-white p-2 text-ink shadow"
          >
            <LocateFixed size={16} />
          </button>
          {!captains.length ? (
            <div className="pointer-events-none absolute inset-x-3 top-3 rounded-xl bg-white/95 p-2 text-center text-[11px] text-neutral-600 shadow">
              No captains registered yet. Approve captains from the Approvals tab.
            </div>
          ) : null}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
          <span className="flex items-center gap-1">
            <Activity size={11} className="text-success" /> {counts.online} online
          </span>
          <span className="flex items-center gap-1">
            <Bike size={11} className="text-route" /> {counts.onTrip} on trip
          </span>
          <span className="flex items-center gap-1">
            <WifiOff size={11} /> {counts.offline} offline
          </span>
          {counts.stale ? <span className="font-semibold text-amber-700">{counts.stale} stale (&gt;30 s)</span> : null}
        </div>
        {pollError ? (
          <p className="mt-2 flex items-center gap-1 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900">
            <WifiOff size={12} /> Live poll failing — showing last known positions.
          </p>
        ) : null}
      </div>

      <div className="card">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <MapPin size={15} /> Active rides
          </p>
          <span className="badge bg-ink text-white">{activeRides.length}</span>
        </div>
        {activeRides.length === 0 ? (
          <div className="mt-3">
            <EmptyState icon={Bike} title="No active rides" description="Requested, accepted and started rides appear here in real time." />
          </div>
        ) : (
          <div className="mt-1 divide-y divide-neutral-100">
            {activeRides.map((ride) => (
              <div key={ride.id} className="flex items-center gap-2 py-2">
                <span className="rounded-full bg-blue-50 p-1.5 text-route">
                  <Bike size={13} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">
                    {ride.riderName || 'Rider'} · #{String(ride.id).slice(-6)}
                  </p>
                  <p className="truncate text-[10px] text-neutral-500">
                    {rideCaptainName(ride.captainId) ? `Captain ${rideCaptainName(ride.captainId)}` : 'Awaiting captain'}
                    {ride.createdAt ? ` · ${formatDate(ride.createdAt)}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-bold">{formatRupees(ride.farePaise || 0)}</p>
                  {rideStatusBadge(ride.status)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
