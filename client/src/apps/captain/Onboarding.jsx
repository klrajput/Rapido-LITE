import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { z } from 'zod';
import {
  AlertTriangle,
  BadgeCheck,
  Bike,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Skeleton from '../../components/Skeleton.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import AvatarMenu from '../../components/ui/AvatarMenu.jsx';
import Button from '../../components/ui/Button.jsx';
import Field from '../../components/ui/Field.jsx';
import useAuth from '../../store/auth.js';
import useCaptain from '../../store/captain.js';
import cn from '../../lib/cn.js';
import { ApprovalPill, CardHeading, SectionLabel } from './Parts.jsx';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_FILE = /^(image\/|application\/pdf)/;

const vehicleSchema = z.object({
  number: z
    .string()
    .trim()
    .min(3, 'Vehicle number is required')
    .max(20, 'Vehicle number is too long')
    .regex(/^[A-Za-z]{2}[\s-]?\d{1,2}[\s-]?[A-Za-z]{1,3}[\s-]?\d{4}$/, 'Use a format like UP85AB1002'),
  model: z.string().trim().min(2, 'Bike model is required').max(60, 'Model is too long'),
  colour: z.string().trim().min(2, 'Colour is required').max(30, 'Colour is too long'),
});

function FieldError({ message }) {
  if (!message) return null;
  return <p className="mt-1.5 text-[11px] font-medium text-danger">{message}</p>;
}

function DetailRow({ label, value, last = false }) {
  return (
    <div className={cn('flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs', !last && 'border-b border-line')}>
      <span className="shrink-0 font-medium text-ink-muted">{label}</span>
      <span className="min-w-0 truncate text-right font-bold text-ink">{value}</span>
    </div>
  );
}

function ChecklistStep({ index, title, body, state = 'pending' }) {
  const done = state === 'done';
  const active = state === 'active';
  return (
    <li className="flex gap-2.5">
      <span
        className={cn(
          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black',
          done ? 'bg-success text-white' : active ? 'bg-brand text-ink shadow-glow' : 'bg-surface-sunken text-ink-muted'
        )}
      >
        {done ? <Check size={12} strokeWidth={3.2} /> : index}
      </span>
      <div className="min-w-0">
        <p className={cn('text-xs font-bold', done || active ? 'text-ink' : 'text-ink-muted')}>{title}</p>
        <p className="text-[11px] leading-snug text-ink-muted">{body}</p>
      </div>
    </li>
  );
}

/** Captain onboarding: vehicle form + licence upload, then an approval status screen. */
export default function Onboarding() {
  const { user, refresh } = useAuth();
  const { onboard } = useCaptain();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [captain, setCaptain] = useState(null);
  const [submitted, setSubmitted] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);

  const [values, setValues] = useState({ number: '', model: '', colour: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [fileError, setFileError] = useState('');
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  const fetchMe = useCaptain((s) => s.fetchMe);
  const knownDocs = Array.isArray(captain?.docs) ? captain.docs : [];
  const hasDocs = knownDocs.length > 0;

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchMe();
      setCaptain(res);
      setValues({
        number: res?.vehicle?.number || '',
        model: res?.vehicle?.model || '',
        colour: res?.vehicle?.colour || '',
      });
      setShowForm(false);
    } catch (err) {
      if (err?.code === 'NOT_FOUND') {
        setCaptain(null);
        setShowForm(true);
      } else {
        setLoadError(err);
      }
    } finally {
      setLoading(false);
    }
  }, [fetchMe]);

  useEffect(() => {
    load();
  }, [load]);

  const setField = (key) => (e) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
    setFieldErrors((errs) => {
      if (!errs[key]) return errs;
      const next = { ...errs };
      delete next[key];
      return next;
    });
  };

  /** Shared client-side validation for both the file picker and drag & drop. */
  const acceptFile = (picked) => {
    setFileError('');
    if (!picked) {
      setFile(null);
      return;
    }
    if (!ALLOWED_FILE.test(picked.type)) {
      setFileError('Attach a PDF or a photo of your licence');
      setFile(null);
      return;
    }
    if (picked.size > MAX_FILE_BYTES) {
      setFileError('File must be 5 MB or smaller');
      setFile(null);
      return;
    }
    setFile(picked);
  };

  const pickFile = (e) => {
    acceptFile(e.target.files?.[0] || null);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    acceptFile(e.dataTransfer?.files?.[0] || null);
  };

  const submit = async (e) => {
    e.preventDefault();
    setBanner(null);
    const parsed = vehicleSchema.safeParse(values);
    if (!parsed.success) {
      setFieldErrors(parsed.error.flatten().fieldErrors);
      return;
    }
    if (!file && !hasDocs) {
      setFileError('Attach your licence document so an admin can verify you');
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const formData = new FormData();
      formData.append('vehicle', JSON.stringify(parsed.data));
      if (file) formData.append('docs', file);
      const result = await onboard(formData);
      setSubmitted(result);
      setCaptain(result?.captain || captain);
      setShowForm(false);
      toast.success(result?.message || 'Submitted for admin approval');
      Promise.resolve(refresh?.()).catch(() => {});
    } catch (err) {
      if (err?.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
        const mapped = {};
        err.details.forEach((d) => {
          const path = String(d.path || '');
          if (path.includes('number')) mapped.number = d.message;
          else if (path.includes('model')) mapped.model = d.message;
          else if (path.includes('colour')) mapped.colour = d.message;
          else if (path.includes('docs')) setFileError(d.message);
        });
        setFieldErrors(mapped);
        setBanner(err.message || 'Please fix the highlighted fields');
      } else {
        setBanner(err?.message || 'Could not submit your details. Try again.');
        toast.error(err?.message || 'Submission failed');
      }
    } finally {
      setSaving(false);
    }
  };

  const openForm = () => {
    setSubmitted(null);
    setShowForm(true);
    setFieldErrors({});
    setBanner(null);
  };

  const currentCaptain = submitted?.captain || captain;
  const approved = currentCaptain?.approved === true;

  return (
    <Layout
      title="Onboarding"
      subtitle="Vehicle details & licence"
      className="max-w-4xl"
      headerRight={
        <div className="flex items-center gap-2">
          <Link
            to="/captain"
            className="flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-2 text-xs font-bold text-ink shadow-sm sm:px-3"
          >
            <ChevronRight size={14} /> Home
          </Link>
          <AvatarMenu />
        </div>
      }
    >
      {loading ? (
        <div className="mx-auto w-full max-w-md space-y-3">
          <Skeleton className="h-32 w-full rounded-3xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-2xl" />
        </div>
      ) : loadError ? (
        <ErrorState error={loadError} onRetry={load} title="Could not load your profile" />
      ) : showForm ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start">
          <form onSubmit={submit} className="space-y-4" noValidate>
            {/* Cute bike illustration header */}
            <section className="relative overflow-hidden rounded-3xl bg-brand p-5 text-ink shadow-glow">
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-white/30 blur-2xl" />
              <div aria-hidden="true" className="pointer-events-none absolute bottom-3 left-1/2 h-2 w-24 -translate-x-1/2 rounded-full bg-ink/10 blur-sm" />
              <div className="relative flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <SectionLabel className="text-ink/60">Rapido captain</SectionLabel>
                  <h2 className="mt-1 text-2xl font-black tracking-tight">Your bike, your earnings</h2>
                  <p className="mt-1 max-w-xs text-[11px] font-medium leading-snug text-ink/70">
                    Add your bike details and licence so an admin can approve you for rides in Mathura.
                  </p>
                </div>
                <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-ink text-brand shadow-float">
                  <span aria-hidden="true" className="absolute -left-7 top-1/2 flex -translate-y-1/2 flex-col gap-1">
                    <span className="h-0.5 w-4 rounded-full bg-ink/30" />
                    <span className="h-0.5 w-6 rounded-full bg-ink/20" />
                    <span className="h-0.5 w-3 rounded-full bg-ink/25" />
                  </span>
                  <Bike size={36} strokeWidth={2} />
                </div>
              </div>
            </section>

            <div className="card space-y-4">
              <CardHeading icon={Bike} title="Vehicle details" hint="Match the RC of the bike you will ride." />
              <Field
                label="Vehicle number"
                htmlFor="vehicle-number"
                placeholder="UP85AB1002"
                inputClassName="uppercase font-bold tracking-[0.06em] placeholder:font-normal placeholder:normal-case"
                value={values.number}
                onChange={setField('number')}
                autoComplete="off"
                maxLength={20}
                aria-invalid={Boolean(fieldErrors.number)}
                error={fieldErrors.number?.[0]}
                hint="Format like UP85AB1002"
              />
              <Field
                label="Bike model"
                htmlFor="vehicle-model"
                placeholder="Honda Activa 6G"
                value={values.model}
                onChange={setField('model')}
                maxLength={60}
                aria-invalid={Boolean(fieldErrors.model)}
                error={fieldErrors.model?.[0]}
                hint="The model shown on your RC"
              />
              <Field
                label="Colour"
                htmlFor="vehicle-colour"
                placeholder="Yellow"
                value={values.colour}
                onChange={setField('colour')}
                maxLength={30}
                aria-invalid={Boolean(fieldErrors.colour)}
                error={fieldErrors.colour?.[0]}
              />
            </div>

            <div className="card space-y-3">
              <CardHeading icon={FileText} title="Licence document" hint="PDF or a clear photo, up to 5 MB." />
              <input
                ref={fileInputRef}
                id="licence"
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                onChange={pickFile}
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={onDrop}
                className={cn(
                  'rounded-2xl border-2 border-dashed p-4 transition',
                  dragActive ? 'border-ink bg-brand/15' : file ? 'border-success/50 bg-success-soft/60' : 'border-line-strong bg-surface hover:border-ink/30'
                )}
              >
                <button type="button" onClick={() => fileInputRef.current?.click()} className="flex w-full items-center gap-3 text-left">
                  <span
                    className={cn(
                      'flex h-12 w-12 shrink-0 items-center justify-center rounded-full shadow-sm',
                      file ? 'bg-success text-white' : 'bg-brand text-ink shadow-glow'
                    )}
                  >
                    {file ? <Check size={20} strokeWidth={3} /> : <Upload size={20} strokeWidth={2.4} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-black tracking-tight">{file ? file.name : 'Upload licence'}</span>
                    <span className="block truncate text-[11px] font-medium text-ink-muted">
                      {file
                        ? `${Math.max(1, Math.round(file.size / 1024))} KB · ready to submit`
                        : hasDocs
                          ? `${knownDocs.length} document(s) already on file`
                          : 'Tap to browse or drag a file here'}
                    </span>
                  </span>
                  {!file ? (
                    <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-ink shadow-sm">
                      Browse
                    </span>
                  ) : null}
                </button>
                {file ? (
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-success/20 pt-2.5">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-success">
                      <BadgeCheck size={13} /> File attached
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFile(null);
                        setFileError('');
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="flex items-center gap-1 text-[11px] font-bold text-ink-muted transition hover:text-danger"
                    >
                      <X size={12} /> Remove
                    </button>
                  </div>
                ) : null}
              </div>
              <FieldError message={fileError} />
              {!file && hasDocs ? (
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                  <FileText size={13} className="shrink-0" /> Existing documents stay attached if you leave this empty.
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              {banner ? (
                <p className="flex items-start gap-1.5 rounded-2xl bg-danger-soft p-3 text-xs font-medium text-danger">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {banner}
                </p>
              ) : null}
              <Button type="submit" block size="lg" icon={ShieldCheck} loading={saving} className="h-14 text-base">
                {saving ? 'Submitting…' : 'Submit for approval'}
              </Button>
              <p className="text-center text-[10px] leading-snug text-ink-muted">
                An admin reviews every application. You can update your details any time.
              </p>
              {captain ? (
                <button type="button" className="btn-secondary w-full text-xs" onClick={() => setShowForm(false)}>
                  Cancel
                </button>
              ) : null}
            </div>
          </form>

          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="card">
              <CardHeading icon={Sparkles} title="What happens next" hint="Usually reviewed within a day." />
              <ol className="mt-3 space-y-3">
                <ChecklistStep index={1} state="active" title="Fill vehicle details" body="Number, model and colour as printed on your bike's RC." />
                <ChecklistStep index={2} title="Attach your licence" body="Any PDF or photo works — it is a dummy document in this demo." />
                <ChecklistStep index={3} title="Admin approves you" body="Your online switch unlocks once the review is done." />
              </ol>
            </div>
            <div className="rounded-2xl bg-ink p-4 text-white">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white/50">
                <ShieldCheck size={13} /> Privacy
              </p>
              <p className="mt-1.5 text-[11px] leading-snug text-white/70">
                Your data stays in this academic demo. No real rides, payments or drivers — documents are dummy files only.
              </p>
            </div>
            <p className="text-center text-[10px] text-ink-muted">
              Signed in as {user?.name || 'captain'} · {user?.role || 'CAPTAIN'}
            </p>
          </aside>
        </div>
      ) : (
        <div className="mx-auto w-full max-w-2xl space-y-4">
          {/* Approval status hero */}
          {approved ? (
            <section className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-float">
              <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-success/20 blur-3xl" />
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <SectionLabel className="text-white/50">Application status</SectionLabel>
                  <h2 className="mt-1.5 text-2xl font-black tracking-tight">You&apos;re approved</h2>
                  <p className="mt-1 text-[11px] leading-snug text-white/60">
                    Your bike and licence are verified. Go online from captain home to start receiving ride offers.
                  </p>
                </div>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-success text-white shadow-float">
                  <BadgeCheck size={24} strokeWidth={2.2} />
                </span>
              </div>
              <Link to="/captain" className="btn-primary relative mt-4 w-full">
                Go online <ChevronRight size={16} />
              </Link>
            </section>
          ) : (
            <section className="relative overflow-hidden rounded-3xl bg-brand p-5 text-ink shadow-glow">
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full bg-white/30 blur-2xl" />
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <SectionLabel className="text-ink/60">Application status</SectionLabel>
                  <h2 className="mt-1.5 text-2xl font-black tracking-tight">Submitted for review</h2>
                  <p className="mt-1 text-[11px] font-medium leading-snug text-ink/70">
                    {submitted?.message || 'An admin will review your vehicle and licence.'}
                  </p>
                </div>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink text-brand shadow-float">
                  <Clock size={22} strokeWidth={2.3} />
                </span>
              </div>
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-start">
            <div className="card">
              <CardHeading
                icon={Bike}
                title="Your bike"
                action={<ApprovalPill approved={approved} />}
                hint={[currentCaptain?.vehicle?.model, currentCaptain?.vehicle?.colour].filter(Boolean).join(' · ') || undefined}
              />
              <div className="mt-3 overflow-hidden rounded-2xl border border-line">
                <DetailRow label="Vehicle" value={currentCaptain?.vehicle?.number || '—'} />
                <DetailRow label="Model" value={currentCaptain?.vehicle?.model || '—'} />
                <DetailRow label="Colour" value={currentCaptain?.vehicle?.colour || '—'} />
                <DetailRow
                  label="Documents"
                  value={`${knownDocs.length || (file ? 1 : 0)} on file`}
                  last
                />
              </div>
              <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-snug text-ink-muted">
                <Clock size={13} className="mt-0.5 shrink-0" />
                {approved
                  ? 'You are approved — go online from the captain home to receive offers.'
                  : 'Approval is pending. You can update your details, but going online stays locked until an admin approves you.'}
              </p>
            </div>

            <div className="card">
              <CardHeading icon={Sparkles} title="What happens next" hint="Usually reviewed within a day." />
              <ol className="mt-3 space-y-3">
                <ChecklistStep index={1} state="done" title="Vehicle and licence submitted" body="Your details reached the review queue." />
                <ChecklistStep
                  index={2}
                  state={approved ? 'done' : 'active'}
                  title="Admin verifies documents"
                  body={approved ? 'Verified — your account is approved.' : 'Pending — this is the current step.'}
                />
                <ChecklistStep
                  index={3}
                  state={approved ? 'done' : 'pending'}
                  title="Go online and accept rides"
                  body={approved ? 'Your switch is unlocked on captain home.' : 'Unlocks right after approval.'}
                />
              </ol>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Link to="/captain" className="btn-primary text-xs">
              Captain home
            </Link>
            <button type="button" className="btn-secondary text-xs" onClick={openForm}>
              Update details
            </button>
          </div>

          <p className="text-center text-[11px] text-ink-muted">
            {submitted?.captain ? <CheckCircle2 size={12} className="mr-1 inline text-success" /> : null}
            Signed in as {user?.name || 'captain'} · {user?.role || 'CAPTAIN'}
          </p>
        </div>
      )}
    </Layout>
  );
}
