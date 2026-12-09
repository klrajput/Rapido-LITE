import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Marker, Polyline, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import {
  Activity,
  Bike,
  ChevronRight,
  Clock3,
  LocateFixed,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Signal,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import Skeleton from '../../components/Skeleton.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import Badge from '../../components/ui/Badge.jsx';
import BaseMap from '../../map/BaseMap.jsx';
import api from '../../lib/api.js';
import { connectSocket } from '../../lib/socket.js';
import { formatRupees } from '../../lib/money.js';
import cn from '../../lib/cn.js';

const DEMO_CENTER = { lat: 27.4924, lng: 77.6737 };
const STATUS_COLOR = { ONLINE: '#FFD400', ON_TRIP: '#2563EB', OFFLINE: '#9CA3AF' };
const STATUS_LABEL = { ONLINE: 'Online', ON_TRIP: 'On trip', OFFLINE: 'Offline' };
const STATUS_TONE = { ONLINE: 'brand', ON_TRIP: 'info', OFFLINE: 'soft' };
const FILTERS = [
  { key: 'ONLINE', label: 'Online' },
  { key: 'ON_TRIP', label: 'On trip' },
  { key: 'OFFLINE', label: 'Offline' },
];
const RIDE_TONE = { REQUESTED: 'warning', ACCEPTED: 'success', ARRIVED: 'success', STARTED: 'info' };
const SPARK = [34, 58, 46, 78, 54, 96, 68];

const hasCoords = (c) => Number.isFinite(Number(c?.lat)) && Number.isFinite(Number(c?.lng));
const statusColor = (status) => STATUS_COLOR[status] || STATUS_COLOR.OFFLINE;
const statusLabel = (status) => STATUS_LABEL[status] || String(status || 'Offline').replace('_', ' ');

function timeAgo(ts) {
  if (!ts) return '—';
  const seconds = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 1000));
  if (seconds < 15) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.round(minutes / 60)}h ago`;
}

function initialsOf(name) {
  return String(name || 'C')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function captainIcon(status, stale, selected) {
  const color = statusColor(status);
  const size = selected ? 34 : 26;
  const ring = selected ? '0 0 0 3px #0C0C0C, ' : '';
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:${selected ? 3 : 2}px solid #fff;box-shadow:${ring}0 2px 8px rgba(0,0,0,.45);opacity:${
      stale ? 0.55 : 1
    };display:flex;align-items:center;justify-content:center">
      <svg width="${Math.round(size * 0.5)}" height="${Math.round(size * 0.5)}" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M5.5 17.5 9 9h5l4 8"/><path d="M9 9h6"/></svg>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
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

function SparkBars({ seed = 0, tone = 'bg-brand' }) {
  return (
    <div className="mt-2 flex h-4 items-end gap-1" aria-hidden="true">
      {SPARK.map((_, i) => {
        const height = SPARK[(i + seed) % SPARK.length];
        return (
          <span
            key={i}
            className={cn('w-1 rounded-full', tone)}
            style={{ height: `${height}%`, opacity: 0.25 + (i / 7) * 0.75 }}
          />
        );
      })}
    </div>
  );
}

function MiniStat({ icon: Icon, label, value, tone = 'bg-brand', seed = 0 }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-white p-3 shadow-card">
      <div className="flex items-center justify-between gap-1.5">
        <p className="truncate text-[10px] font-bold uppercase tracking-[0.08em] text-ink-muted">{label}</p>
        <Icon size={13} className="shrink-0 text-ink-muted" />
      </div>
      <p className="mt-1 text-xl font-black leading-none tracking-tight">{value}</p>
      <SparkBars seed={seed} tone={tone} />
    </div>
  );
}

function RideStatus({ status }) {
  return (
    <Badge tone={RIDE_TONE[status] || 'soft'} className="mt-0.5 text-[9px]">
      {String(status || '').replace('_', ' ')}
    </Badge>
  );
}

/** Admin live ops: map of captains coloured by status, status filters and the active rides list. */
export default function LiveMap({ onOpenApprovals }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pollError, setPollError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [filters, setFilters] = useState({ ONLINE: true, ON_TRIP: true, OFFLINE: true });
  const [selectedId, setSelectedId] = useState(null);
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

  const filterCounts = { ONLINE: counts.online, ON_TRIP: counts.onTrip, OFFLINE: counts.offline };

  const visibleCaptains = useMemo(
    () => captains.filter((c) => hasCoords(c) && filters[c.status] !== false),
    [captains, filters]
  );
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

  const selectedCaptain = useMemo(
    () => captains.find((c) => String(c.id) === String(selectedId)) || null,
    [captains, selectedId]
  );
  const pendingCaptains = useMemo(() => captains.filter((c) => !c.approved), [captains]);

  const captainIcons = useMemo(() => {
    const icons = {};
    Object.keys(STATUS_COLOR).forEach((status) => {
      [false, true].forEach((selected) => {
        [false, true].forEach((stale) => {
          icons[`${status}|${selected}|${stale}`] = captainIcon(status, stale, selected);
        });
      });
    });
    return icons;
  }, []);

  if (loading) {
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <div className="rounded-3xl border border-line bg-white p-4 shadow-card">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mt-3 h-9 w-full" />
          <Skeleton className="mt-3 h-[260px] w-full sm:h-[340px] lg:h-[520px]" />
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[86px] w-full" />
            ))}
          </div>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[68px] w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (error) return <ErrorState error={error} onRetry={load} title="Could not load live operations" />;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
      {/* ------------------------------------------------------------ map panel */}
      <section className="overflow-hidden rounded-3xl border border-line bg-white shadow-card lg:sticky lg:top-[76px]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 pt-3.5">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-muted">Live fleet</p>
            <h2 className="flex items-center gap-1.5 text-lg font-black tracking-tight">
              Fleet map
              <span className="rounded-full bg-ink px-1.5 py-0.5 text-[10px] font-black leading-4 text-brand">
                {visibleCaptains.length}
              </span>
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'badge shrink-0',
                socketConnected ? 'bg-success-soft text-success' : 'bg-surface-sunken text-ink-muted'
              )}
            >
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                {socketConnected ? (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-70" />
                ) : null}
                <span
                  className={cn('relative inline-flex h-1.5 w-1.5 rounded-full', socketConnected ? 'bg-success' : 'bg-ink-muted')}
                />
              </span>
              {socketConnected ? 'Socket + poll' : 'Poll 2s'}
            </span>
            <button
              type="button"
              onClick={load}
              aria-label="Refresh live data"
              className="icon-btn h-9 w-9"
            >
              <RefreshCw size={15} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
          {FILTERS.map((f) => {
            const active = filters[f.key] !== false;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilters((prev) => ({ ...prev, [f.key]: !active }))}
                className={cn(
                  'inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition',
                  active
                    ? 'border-ink bg-white text-ink shadow-card'
                    : 'border-line bg-surface text-ink-muted opacity-70 hover:opacity-100'
                )}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: statusColor(f.key), opacity: active ? 1 : 0.4 }}
                />
                {f.label}
                <span
                  className={cn(
                    'rounded-full px-1.5 text-[10px] font-black',
                    active ? 'bg-surface text-ink' : 'bg-white text-ink-muted'
                  )}
                >
                  {filterCounts[f.key]}
                </span>
              </button>
            );
          })}
          <span className="ml-auto flex items-center gap-1 text-[10px] font-semibold text-ink-muted">
            <Signal size={11} /> {visibleCaptains.length} of {captains.length} on map
          </span>
        </div>

        <div className="relative h-[260px] w-full sm:h-[340px] lg:h-[520px] xl:h-[560px]">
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
            {visibleCaptains.map((c) => {
              const selected = String(c.id) === String(selectedId);
              const statusKey = STATUS_COLOR[c.status] ? c.status : 'OFFLINE';
              const iconKey = `${statusKey}|${selected}|${Boolean(c.stale)}`;
              return (
                <Marker
                  key={c.id}
                  position={[Number(c.lat), Number(c.lng)]}
                  icon={captainIcons[iconKey] || captainIcons[`OFFLINE|false|false`]}
                  zIndexOffset={selected ? 1000 : 0}
                  eventHandlers={{ click: () => setSelectedId(String(c.id)) }}
                >
                  <Tooltip direction="top" offset={[0, -12]}>
                    {c.name || 'Captain'} · {statusLabel(c.status)}
                    {c.stale ? ' · stale' : ''}
                  </Tooltip>
                </Marker>
              );
            })}
          </BaseMap>

          {/* recenter */}
          <button
            type="button"
            onClick={recenter}
            aria-label="Recenter map on captains"
            className="absolute right-2 top-2 z-[450] rounded-full border border-line bg-white p-2 text-ink shadow-float"
          >
            <LocateFixed size={16} />
          </button>

          {/* legend — desktop overlay, the filter chips double as legend on phones */}
          <div className="pointer-events-none absolute bottom-2 left-2 z-[450] hidden flex-wrap gap-1.5 sm:flex">
            {FILTERS.map((f) => (
              <span
                key={f.key}
                className="flex items-center gap-1.5 rounded-full border border-line bg-white/95 px-2 py-1 text-[10px] font-bold text-ink shadow-card backdrop-blur"
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: statusColor(f.key) }} />
                {f.label}
              </span>
            ))}
          </div>

          {/* nothing registered yet */}
          {!captains.length ? (
            <div className="absolute left-2 top-2 z-[460] max-w-[230px] rounded-xl border border-brand-200 bg-white/95 p-2.5 text-[11px] shadow-float backdrop-blur">
              <p className="font-bold">No captains registered yet</p>
              <p className="mt-0.5 text-ink-muted">Approve captains and their live position shows up here.</p>
              {onOpenApprovals ? (
                <button
                  type="button"
                  onClick={onOpenApprovals}
                  className="mt-1.5 flex items-center gap-1 text-[11px] font-black text-ink underline decoration-brand decoration-2 underline-offset-2"
                >
                  Review approvals <ChevronRight size={12} />
                </button>
              ) : null}
            </div>
          ) : null}

          {/* click-to-select captain card */}
          {selectedCaptain ? (
            <div className="absolute inset-x-2 bottom-2 z-[460] flex items-center gap-2.5 rounded-2xl border border-line bg-white/95 p-2.5 shadow-float backdrop-blur sm:inset-x-auto sm:right-2 sm:w-[300px]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-black text-ink">
                {initialsOf(selectedCaptain.name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-black leading-tight">{selectedCaptain.name || 'Captain'}</p>
                <p className="truncate text-[10px] text-ink-muted">
                  {selectedCaptain.vehicle?.number || 'No vehicle'} · seen {timeAgo(selectedCaptain.lastSeenAt)}
                  {selectedCaptain.stale ? ' · stale' : ''}
                </p>
              </div>
              <Badge tone={STATUS_TONE[selectedCaptain.status] || 'soft'}>{statusLabel(selectedCaptain.status)}</Badge>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Clear selected captain"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface"
              >
                <X size={14} />
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-4 py-2.5 text-[11px] text-ink-muted">
          <span className="flex items-center gap-1">
            <Clock3 size={12} /> Updated {lastUpdated ? new Date(lastUpdated).toLocaleTimeString('en-IN') : '—'}
          </span>
          <span className="flex items-center gap-1">
            <MapPin size={12} /> {activeRides.length} active ride{activeRides.length === 1 ? '' : 's'}
          </span>
          {counts.stale ? (
            <span className="flex items-center gap-1 font-bold text-amber-700">
              <WifiOff size={12} /> {counts.stale} stale (&gt;30s)
            </span>
          ) : null}
        </div>

        {pollError ? (
          <p className="flex items-center gap-1.5 bg-amber-50 px-4 py-2 text-[11px] font-medium text-amber-900">
            <WifiOff size={12} /> Live poll failing — showing last known positions.
          </p>
        ) : null}
      </section>

      {/* ------------------------------------------------------- right column */}
      <aside className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <MiniStat icon={Users} label="Online" value={counts.online} tone="bg-brand" seed={0} />
          <MiniStat icon={Bike} label="On trip" value={counts.onTrip} tone="bg-route" seed={1} />
          <MiniStat icon={WifiOff} label="Offline" value={counts.offline} tone="bg-line-strong" seed={2} />
          <MiniStat icon={Activity} label="Active rides" value={activeRides.length} tone="bg-ink" seed={3} />
        </div>

        <section className="overflow-hidden rounded-3xl border border-line bg-white shadow-card">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="flex items-center gap-1.5 text-sm font-black tracking-tight">
              <MapPin size={15} className="text-danger" /> Active rides
            </p>
            <Badge tone="dark">{activeRides.length}</Badge>
          </div>
          {activeRides.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
              <span className="rounded-full bg-surface p-2.5">
                <Bike size={18} className="text-ink-muted" />
              </span>
              <p className="text-sm font-bold">No active rides</p>
              <p className="max-w-[230px] text-[11px] text-ink-muted">
                Requested, accepted and started rides appear here in real time.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-line lg:max-h-[320px] lg:overflow-y-auto lg:scrollbar-none">
              {activeRides.map((ride) => {
                const captainName = rideCaptainName(ride.captainId);
                const selected = ride.captainId && String(ride.captainId) === String(selectedId);
                return (
                  <button
                    key={ride.id}
                    type="button"
                    onClick={() => (ride.captainId ? setSelectedId(String(ride.captainId)) : undefined)}
                    className={cn(
                      'flex w-full items-center gap-2.5 px-4 py-2.5 text-left transition hover:bg-surface',
                      selected && 'bg-surface'
                    )}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/25 text-ink">
                      <Bike size={14} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold">{ride.riderName || 'Rider'}</span>
                        <span className="shrink-0 text-[10px] font-semibold text-ink-muted">#{String(ride.id).slice(-6)}</span>
                      </span>
                      <span className="block truncate text-[10px] text-ink-muted">
                        {captainName ? `Captain ${captainName}` : 'Awaiting captain'} · {timeAgo(ride.createdAt)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-xs font-black">{formatRupees(ride.farePaise || 0)}</span>
                      <RideStatus status={ride.status} />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {pendingCaptains.length ? (
          <button
            type="button"
            onClick={() => onOpenApprovals?.()}
            className="flex w-full items-center gap-3 rounded-3xl border border-brand-200 bg-brand-50 p-4 text-left shadow-card transition hover:border-brand-300 hover:bg-brand-100/70"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-ink shadow-glow">
              <ShieldCheck size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-black">
                {pendingCaptains.length} captain{pendingCaptains.length === 1 ? '' : 's'} waiting for approval
              </span>
              <span className="block truncate text-[10px] text-ink-muted">
                {pendingCaptains
                  .map((c) => c.name || 'Captain')
                  .slice(0, 3)
                  .join(' · ')}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[10px] font-black uppercase tracking-wide text-ink">
              Review <ChevronRight size={13} />
            </span>
          </button>
        ) : null}
      </aside>
    </div>
  );
}
