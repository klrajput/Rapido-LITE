import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { z } from 'zod';
import {
  CheckCircle2,
  Gauge,
  IndianRupee,
  Percent,
  RefreshCw,
  Save,
  Settings,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import Skeleton from '../../components/Skeleton.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import api from '../../lib/api.js';
import cn from '../../lib/cn.js';

const MONEY_FIELDS = [
  { key: 'baseFare', label: 'Base fare', hint: 'Flat pickup charge added to every ride' },
  { key: 'perKm', label: 'Per km', hint: 'Distance charge for each kilometre' },
  { key: 'perMin', label: 'Per minute', hint: 'Time charge for each minute' },
  { key: 'minFare', label: 'Minimum fare', hint: 'Floor price for any ride' },
  { key: 'cancelFee', label: 'Rider cancellation fee', hint: 'Paid to captain if rider cancels after 2 min' },
];

const OTHER_FIELDS = [
  { key: 'captainSharePct', label: 'Captain share', suffix: '%', step: '1', hint: 'Percentage of the fare paid to the captain' },
  { key: 'surgeCap', label: 'Surge cap', suffix: 'x', step: '0.25', hint: 'Maximum surge multiplier the algorithm may charge' },
  { key: 'serviceRadiusM', label: 'Service radius', suffix: 'm', step: '500', hint: 'Pickups outside this radius are refused' },
];

const formSchema = z.object({
  baseFare: z.number().min(0, 'Minimum ₹0').max(10000, 'Maximum ₹10000'),
  perKm: z.number().min(0, 'Minimum ₹0').max(10000, 'Maximum ₹10000'),
  perMin: z.number().min(0, 'Minimum ₹0').max(10000, 'Maximum ₹10000'),
  minFare: z.number().min(0, 'Minimum ₹0').max(10000, 'Maximum ₹10000'),
  cancelFee: z.number().min(0, 'Minimum ₹0').max(10000, 'Maximum ₹10000'),
  captainSharePct: z.number().int('Whole percent only').min(0, 'Minimum 0%').max(100, 'Maximum 100%'),
  surgeCap: z.number().min(1, 'Surge cap is at least 1x').max(10, 'Surge cap is at most 10x'),
  serviceRadiusM: z.number().int('Whole metres only').min(500, 'Minimum 500 m').max(200000, 'Maximum 200000 m'),
});

/** Server settings are integer paise; the form edits rupees as strings. */
const toForm = (data) => ({
  baseFare: String((Number(data?.baseFare) || 0) / 100),
  perKm: String((Number(data?.perKm) || 0) / 100),
  perMin: String((Number(data?.perMin) || 0) / 100),
  minFare: String((Number(data?.minFare) || 0) / 100),
  cancelFee: String((Number(data?.cancelFee) || 0) / 100),
  captainSharePct: String(Number(data?.captainSharePct) ?? 80),
  surgeCap: String(Number(data?.surgeCap) || 2),
  serviceRadiusM: String(Number(data?.serviceRadiusM) || 25000),
});

const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const paiseOf = (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) : 0);

function SettingField({ id, label, hint, value, onChange, error, prefix, suffix, step = '0.5', min = '0', className = '' }) {
  return (
    <div className={cn('min-w-0', className)}>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        {prefix ? (
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-ink-muted">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          className={cn('input', prefix && 'pl-9', suffix && 'pr-10', error && 'input-error')}
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={value ?? ''}
          onChange={onChange}
          aria-invalid={Boolean(error)}
        />
        {suffix ? (
          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-ink-muted">
            {suffix}
          </span>
        ) : null}
      </div>
      {error ? (
        <p className="mt-1.5 text-xs font-medium text-danger">{error}</p>
      ) : (
        <p className="mt-1.5 text-[11px] leading-snug text-ink-muted">
          {prefix ? (
            <>
              <span className="font-black text-ink">{paiseOf(value).toLocaleString('en-IN')} paise</span> · {hint}
            </>
          ) : (
            hint
          )}
        </p>
      )}
    </div>
  );
}

function PreviewRow({ label, value, muted = false }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={cn('truncate', muted ? 'text-white/40' : 'text-white/60')}>{label}</span>
      <span className={cn('shrink-0 font-bold', muted ? 'text-white/50' : 'text-white')}>{value}</span>
    </div>
  );
}

/** Admin pricing, commission and surge settings. Money is edited in rupees, saved as integer paise. */
export default function SettingsForm() {
  const [settings, setSettings] = useState(null);
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);

  const fill = useCallback((data) => {
    setSettings(data);
    setValues(toForm(data));
    setErrors({});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.get('/admin/settings');
      fill(data);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, [fill]);

  useEffect(() => {
    load();
  }, [load]);

  const setValue = (key) => (e) => {
    const value = e.target.value;
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    const numbers = {};
    [...MONEY_FIELDS, ...OTHER_FIELDS].forEach((f) => {
      numbers[f.key] = values[f.key] === '' || values[f.key] === undefined ? NaN : Number(values[f.key]);
    });
    const parsed = formSchema.safeParse(numbers);
    if (!parsed.success) {
      const flat = {};
      Object.entries(parsed.error.flatten().fieldErrors).forEach(([key, messages]) => {
        flat[key] = messages?.[0];
      });
      setErrors(flat);
      toast.error('Fix the highlighted settings');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        baseFare: Math.round(parsed.data.baseFare * 100),
        perKm: Math.round(parsed.data.perKm * 100),
        perMin: Math.round(parsed.data.perMin * 100),
        minFare: Math.round(parsed.data.minFare * 100),
        cancelFee: Math.round(parsed.data.cancelFee * 100),
        captainSharePct: Math.round(parsed.data.captainSharePct),
        surgeCap: Number(parsed.data.surgeCap),
        serviceRadiusM: Math.round(parsed.data.serviceRadiusM),
        ...(settings?.serviceCenter ? { serviceCenter: settings.serviceCenter } : {}),
      };
      const data = await api.patch('/admin/settings', payload);
      fill(data);
      setSavedAt(Date.now());
      toast.success('Pricing settings saved');
    } catch (err) {
      if (err?.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
        const flat = {};
        err.details.forEach((d) => {
          const key = String(d.path || '').split('.').pop();
          if (key) flat[key] = d.message;
        });
        setErrors(flat);
      }
      toast.error(err?.message || 'Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  const baseline = useMemo(() => (settings ? toForm(settings) : null), [settings]);
  const dirty = Boolean(baseline) && Object.keys(values).some((key) => values[key] !== baseline[key]);

  const preview = useMemo(() => {
    const num = (key, fallback = 0) => {
      const n = Number(values[key]);
      return Number.isFinite(n) ? n : fallback;
    };
    const km = 13;
    const minutes = 24;
    const baseFare = num('baseFare');
    const perKm = num('perKm');
    const perMin = num('perMin');
    const minFare = num('minFare');
    const distanceFare = perKm * km;
    const timeFare = perMin * minutes;
    const raw = baseFare + distanceFare + timeFare;
    const total = Math.max(raw, minFare);
    const sharePct = Math.min(100, Math.max(0, num('captainSharePct', 80)));
    const captain = (total * sharePct) / 100;
    return {
      km,
      minutes,
      baseFare,
      perKm,
      perMin,
      minFare,
      distanceFare,
      timeFare,
      raw,
      total,
      floorApplied: total - raw > 0.001,
      sharePct,
      captain,
      platform: total - captain,
      surgeCap: num('surgeCap', 1),
      cancelFee: num('cancelFee'),
    };
  }, [values]);

  if (loading) {
    return (
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-80 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  if (loadError) return <ErrorState error={loadError} onRetry={load} title="Could not load settings" />;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-muted">Paise-perfect pricing</p>
          <h2 className="mt-1 flex items-center gap-1.5 text-xl font-black tracking-tight sm:text-2xl">
            <Settings size={18} /> Pricing &amp; surge
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">Metered in paise, edited in rupees, capped by the surge limit.</p>
        </div>
        <Button variant="secondary" size="sm" icon={RefreshCw} onClick={load} disabled={saving}>
          Refresh
        </Button>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-4">
          <section className="rounded-3xl border border-line bg-white p-4 shadow-card sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-muted">Meter &amp; money</p>
                <h3 className="mt-0.5 flex items-center gap-1.5 text-sm font-black tracking-tight">
                  <IndianRupee size={15} /> Fare building blocks
                </h3>
              </div>
              <Badge tone="brand">paise</Badge>
            </div>
            <p className="mt-2 flex items-start gap-1.5 rounded-2xl bg-surface p-3 text-[11px] leading-snug text-ink-soft">
              <Sparkles size={13} className="mt-0.5 shrink-0 text-brand-600" />
              Values are stored as integer <span className="font-black">paise</span> on the server. Edit in rupees below — every save
              rounds ×100 back to paise.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MONEY_FIELDS.map((field, index) => (
                <SettingField
                  key={field.key}
                  id={`setting-${field.key}`}
                  label={field.label}
                  hint={field.hint}
                  prefix="₹"
                  value={values[field.key]}
                  onChange={setValue(field.key)}
                  error={errors[field.key]}
                  className={index === MONEY_FIELDS.length - 1 ? 'sm:col-span-2' : undefined}
                />
              ))}
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-white p-4 shadow-card sm:p-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-muted">Commission &amp; service area</p>
            <h3 className="mt-0.5 flex items-center gap-1.5 text-sm font-black tracking-tight">
              <SlidersHorizontal size={15} /> Surge &amp; coverage
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {OTHER_FIELDS.map((field) => (
                <SettingField
                  key={field.key}
                  id={`setting-${field.key}`}
                  label={field.label}
                  hint={field.hint}
                  suffix={field.suffix}
                  value={values[field.key]}
                  onChange={setValue(field.key)}
                  error={errors[field.key]}
                  step={field.step}
                  min={field.key === 'surgeCap' ? '1' : '0'}
                />
              ))}
            </div>

            <div className="mt-4 rounded-2xl bg-surface p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-ink">
                <Gauge size={13} /> Surge formula
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                1 + 0.25 × (open requests / free captains − 1), clamped between 1.0 and the surge cap of{' '}
                <span className="font-bold text-ink">{preview.surgeCap || 1}x</span>, per geohash cell.
              </p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                <Percent size={12} className="shrink-0" /> Captain receives{' '}
                <span className="font-bold text-ink">{values.captainSharePct || 0}%</span> of every fare; platform keeps the rest (≈{' '}
                {inr((preview.total * (100 - preview.sharePct)) / 100)} on the sample trip).
              </p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                <IndianRupee size={12} className="shrink-0" /> Cancellation fee{' '}
                <span className="font-bold text-ink">{inr(preview.cancelFee)}</span> after 2 minutes.
              </p>
            </div>

            {settings?.serviceCenter ? (
              <p className="mt-3 text-[10px] text-ink-muted">
                Service center {Number(settings.serviceCenter.lat).toFixed(4)}, {Number(settings.serviceCenter.lng).toFixed(4)} ·
                updated {settings.updatedAt ? new Date(settings.updatedAt).toLocaleString('en-IN') : '—'}
              </p>
            ) : null}
          </section>
        </div>

        <aside className="min-w-0 space-y-3 xl:sticky xl:top-[76px]">
          <section className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-float">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.14]"
              style={{
                backgroundImage: 'radial-gradient(circle at 1px 1px, #FFD400 1px, transparent 0)',
                backgroundSize: '16px 16px',
              }}
            />
            <div className="relative">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand">Live fare preview</p>
              <p className="mt-1 text-xs text-white/55">
                {preview.km} km · {preview.minutes} min sample trip
              </p>
              <p className="mt-2 text-4xl font-black leading-none tracking-tight">{inr(preview.total)}</p>
              <p className="mt-1.5 text-[11px] font-semibold text-white/55">
                {preview.floorApplied ? 'Minimum fare floor applied' : 'base + km + time'}
              </p>

              <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-[11px]">
                <PreviewRow label="Base fare" value={inr(preview.baseFare)} />
                <PreviewRow label={`${preview.km} km × ${inr(preview.perKm)}`} value={inr(preview.distanceFare)} />
                <PreviewRow label={`${preview.minutes} min × ${inr(preview.perMin)}`} value={inr(preview.timeFare)} />
                <PreviewRow label="Minimum fare floor" value={inr(preview.minFare)} muted />
              </div>

              <div className="mt-4 rounded-2xl bg-white/5 p-3">
                <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.12em] text-white/55">
                  <span>Captain {preview.sharePct.toFixed(0)}%</span>
                  <span>Platform {(100 - preview.sharePct).toFixed(0)}%</span>
                </div>
                <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-white/10">
                  <span className="h-full rounded-full bg-brand" style={{ width: `${preview.sharePct}%` }} />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] font-black">
                  <span className="text-brand">{inr(preview.captain)}</span>
                  <span>{inr(preview.platform)}</span>
                </div>
              </div>

              <p className="mt-3 text-[10px] leading-relaxed text-white/40">
                Preview only — real fares use live distance, time and surge (cap {preview.surgeCap || 1}x).
              </p>
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-white p-4 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-muted">Publish</p>
              {dirty ? <Badge tone="warning">Unsaved changes</Badge> : <Badge tone="success">In sync</Badge>}
            </div>
            <Button type="submit" block size="lg" className="mt-3" icon={Save} loading={saving}>
              {saving ? 'Saving…' : 'Save settings'}
            </Button>
            <Button variant="secondary" block className="mt-2" icon={RefreshCw} onClick={load} disabled={saving}>
              Reset to saved
            </Button>
            {savedAt && !dirty ? (
              <p className="mt-2 flex items-center justify-center gap-1 text-[11px] font-bold text-success">
                <CheckCircle2 size={12} /> Saved {new Date(savedAt).toLocaleTimeString('en-IN')}
              </p>
            ) : (
              <p className="mt-2 text-center text-[10px] text-ink-muted">
                Changes apply to the next fare estimate, instantly after saving.
              </p>
            )}
          </section>
        </aside>
      </div>
    </form>
  );
}
