import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { z } from 'zod';
import { IndianRupee, Percent, RefreshCw, Save, Settings, SlidersHorizontal, Gauge } from 'lucide-react';
import Skeleton from '../../components/Skeleton.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import api from '../../lib/api.js';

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

function FieldError({ message }) {
  if (!message) return null;
  return <p className="mt-1 text-[11px] font-medium text-danger">{message}</p>;
}

/** Admin pricing, commission and surge settings. Money is edited in rupees, saved as integer paise. */
export default function SettingsForm() {
  const [settings, setSettings] = useState(null);
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);

  const fill = useCallback((data) => {
    setSettings(data);
    setValues({
      baseFare: String((Number(data?.baseFare) || 0) / 100),
      perKm: String((Number(data?.perKm) || 0) / 100),
      perMin: String((Number(data?.perMin) || 0) / 100),
      minFare: String((Number(data?.minFare) || 0) / 100),
      cancelFee: String((Number(data?.cancelFee) || 0) / 100),
      captainSharePct: String(Number(data?.captainSharePct) ?? 80),
      surgeCap: String(Number(data?.surgeCap) || 2),
      serviceRadiusM: String(Number(data?.serviceRadiusM) || 25000),
    });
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

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (loadError) return <ErrorState error={loadError} onRetry={load} title="Could not load settings" />;

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <div className="card">
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <Settings size={15} /> Pricing &amp; surge
        </p>
        <p className="mt-1 flex items-start gap-1.5 rounded-xl bg-brand-light p-2 text-[11px] text-neutral-700">
          <IndianRupee size={13} className="mt-0.5 shrink-0" />
          Money is stored as integer <span className="font-semibold">paise</span> on the server. Edit values in rupees below — each
          save converts back to paise.
        </p>
        <div className="mt-3 space-y-3">
          {MONEY_FIELDS.map((field) => (
            <div key={field.key}>
              <label className="label" htmlFor={`setting-${field.key}`}>
                {field.label}
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-neutral-400">₹</span>
                <input
                  id={`setting-${field.key}`}
                  className="input pl-7"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.5"
                  value={values[field.key] ?? ''}
                  onChange={setValue(field.key)}
                  aria-invalid={Boolean(errors[field.key])}
                />
              </div>
              <p className="mt-1 text-[10px] text-neutral-500">
                = {Number.isFinite(Number(values[field.key])) ? Math.round(Number(values[field.key]) * 100) : 0} paise · {field.hint}
              </p>
              <FieldError message={errors[field.key]} />
            </div>
          ))}
        </div>
      </div>

      <div className="card space-y-3">
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <SlidersHorizontal size={15} /> Commission, surge &amp; service area
        </p>
        {OTHER_FIELDS.map((field) => (
          <div key={field.key}>
            <label className="label" htmlFor={`setting-${field.key}`}>
              {field.label}
            </label>
            <div className="relative">
              <input
                id={`setting-${field.key}`}
                className="input pr-10"
                type="number"
                inputMode="decimal"
                min={field.key === 'surgeCap' ? 1 : 0}
                step={field.step}
                value={values[field.key] ?? ''}
                onChange={setValue(field.key)}
                aria-invalid={Boolean(errors[field.key])}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-neutral-400">
                {field.suffix}
              </span>
            </div>
            <p className="mt-1 text-[10px] text-neutral-500">{field.hint}</p>
            <FieldError message={errors[field.key]} />
          </div>
        ))}
        <div className="rounded-xl bg-neutral-50 p-2 text-[11px] text-neutral-600">
          <p className="flex items-center gap-1 font-semibold text-ink">
            <Gauge size={13} /> Surge formula
          </p>
          <p className="mt-0.5">1 + 0.25 × (open requests / free captains − 1), clamped between 1.0 and the surge cap, per geohash cell.</p>
          <p className="mt-1 flex items-center gap-1">
            <Percent size={12} /> Captain receives {values.captainSharePct || 0}% of every fare; platform keeps the rest.
          </p>
        </div>
        {settings?.serviceCenter ? (
          <p className="text-[10px] text-neutral-500">
            Service center {Number(settings.serviceCenter.lat).toFixed(4)}, {Number(settings.serviceCenter.lng).toFixed(4)} ·
            updated {settings.updatedAt ? new Date(settings.updatedAt).toLocaleString('en-IN') : '—'}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <button type="submit" className="btn-primary text-xs" disabled={saving}>
            <Save size={15} /> {saving ? 'Saving…' : 'Save settings'}
          </button>
          <button type="button" className="btn-secondary text-xs" onClick={load} disabled={saving}>
            <RefreshCw size={15} /> Reset
          </button>
        </div>
      </div>
    </form>
  );
}
