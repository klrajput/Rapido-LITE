import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { z } from 'zod';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Skeleton from '../../components/Skeleton.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import useAuth from '../../store/auth.js';
import useCaptain from '../../store/captain.js';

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
  return <p className="mt-1 text-[11px] font-medium text-danger">{message}</p>;
}

function StatusPill({ approved }) {
  return approved ? (
    <span className="badge bg-green-100 text-green-800">
      <BadgeCheck size={13} /> Approved
    </span>
  ) : (
    <span className="badge bg-amber-100 text-amber-800">
      <Clock size={13} /> Pending approval
    </span>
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

  const pickFile = (e) => {
    const picked = e.target.files?.[0] || null;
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
      headerRight={
        <Link to="/captain" className="btn-secondary min-h-[36px] px-3 text-xs">
          Home <ChevronRight size={14} />
        </Link>
      }
    >
      <div className="mx-auto w-full max-w-md space-y-3 p-4 pb-24">
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : loadError ? (
          <ErrorState error={loadError} onRetry={load} title="Could not load your profile" />
        ) : showForm ? (
          <form onSubmit={submit} className="space-y-3" noValidate>
            <div className="card">
              <p className="text-sm font-bold">Bike &amp; licence</p>
              <p className="mt-1 text-xs text-neutral-500">
                Submit a valid vehicle number plus a licence document. An admin reviews every application before you can go
                online.
              </p>
              <div className="mt-3 rounded-xl bg-brand-light p-3 text-[11px] text-neutral-700">
                <p className="flex items-center gap-1.5 font-semibold text-ink">
                  <ShieldCheck size={14} /> Your data stays in this academic demo.
                </p>
                <p className="mt-1">No real rides, payments or drivers — documents are dummy files only.</p>
              </div>
            </div>

            <div className="card space-y-3">
              <div>
                <label className="label" htmlFor="vehicle-number">
                  Vehicle number
                </label>
                <input
                  id="vehicle-number"
                  className="input uppercase placeholder:normal-case"
                  placeholder="UP85AB1002"
                  value={values.number}
                  onChange={setField('number')}
                  autoComplete="off"
                  maxLength={20}
                  aria-invalid={Boolean(fieldErrors.number)}
                />
                <FieldError message={fieldErrors.number?.[0]} />
              </div>
              <div>
                <label className="label" htmlFor="vehicle-model">
                  Model
                </label>
                <input
                  id="vehicle-model"
                  className="input"
                  placeholder="Honda Activa 6G"
                  value={values.model}
                  onChange={setField('model')}
                  maxLength={60}
                  aria-invalid={Boolean(fieldErrors.model)}
                />
                <FieldError message={fieldErrors.model?.[0]} />
              </div>
              <div>
                <label className="label" htmlFor="vehicle-colour">
                  Colour
                </label>
                <input
                  id="vehicle-colour"
                  className="input"
                  placeholder="Yellow"
                  value={values.colour}
                  onChange={setField('colour')}
                  maxLength={30}
                  aria-invalid={Boolean(fieldErrors.colour)}
                />
                <FieldError message={fieldErrors.colour?.[0]} />
              </div>
              <div>
                <span className="label">Licence document</span>
                <input
                  ref={fileInputRef}
                  id="licence"
                  type="file"
                  accept="image/*,application/pdf"
                  className="sr-only"
                  onChange={pickFile}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center gap-2 rounded-xl border border-dashed border-neutral-400 bg-neutral-50 px-3 py-4 text-left"
                >
                  <span className="rounded-full bg-white p-2 text-ink shadow-sm">
                    <Upload size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold">{file ? file.name : 'Attach PDF or photo (max 5 MB)'}</span>
                    <span className="block text-[11px] text-neutral-500">
                      {file ? `${Math.max(1, Math.round(file.size / 1024))} KB selected` : hasDocs ? `${knownDocs.length} document(s) already on file` : 'Dummy licence is fine for this demo'}
                    </span>
                  </span>
                </button>
                <FieldError message={fileError} />
              </div>
              {banner ? (
                <p className="flex items-center gap-1.5 rounded-xl bg-red-50 p-2 text-xs text-danger">
                  <AlertTriangle size={14} /> {banner}
                </p>
              ) : null}
              <button type="submit" className="btn-primary w-full" disabled={saving}>
                {saving ? 'Submitting…' : 'Submit for approval'}
              </button>
              {captain ? (
                <button type="button" className="btn-secondary w-full text-xs" onClick={() => setShowForm(false)}>
                  Cancel
                </button>
              ) : null}
            </div>
          </form>
        ) : (
          <>
            <div className="card">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-bold">
                    <CheckCircle2 size={18} className="text-success" /> Application submitted
                  </p>
                  <p className="mt-1 text-xs text-neutral-500">
                    {submitted?.message || 'An admin will review your vehicle and licence.'}
                  </p>
                </div>
                <StatusPill approved={approved} />
              </div>
              <div className="mt-3 space-y-2 rounded-xl bg-neutral-50 p-3 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-neutral-500">Vehicle</span>
                  <span className="truncate font-semibold">{currentCaptain?.vehicle?.number || '—'}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-neutral-500">Model</span>
                  <span className="truncate font-semibold">{currentCaptain?.vehicle?.model || '—'}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-neutral-500">Colour</span>
                  <span className="truncate font-semibold">{currentCaptain?.vehicle?.colour || '—'}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-neutral-500">Documents</span>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <FileText size={13} /> {knownDocs.length || (file ? 1 : 0)} on file
                  </span>
                </div>
              </div>
              <p className="mt-3 flex items-start gap-1.5 text-[11px] text-neutral-500">
                <Clock size={13} className="mt-0.5 shrink-0" />
                {approved
                  ? 'You are approved — go online from the captain home to receive offers.'
                  : 'Approval is pending. You can update your details, but going online stays locked until an admin approves you.'}
              </p>
            </div>

            <div className="card space-y-2">
              <p className="text-sm font-semibold">What happens next?</p>
              <ol className="space-y-2 text-xs text-neutral-600">
                <li className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-success text-[10px] font-bold text-white">1</span>
                  Submit vehicle and licence — done
                </li>
                <li className="flex items-center gap-2">
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white ${approved ? 'bg-success' : 'bg-neutral-300'}`}>2</span>
                  Admin verifies documents
                </li>
                <li className="flex items-center gap-2">
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white ${approved ? 'bg-success' : 'bg-neutral-300'}`}>3</span>
                  Go online and accept rides
                </li>
              </ol>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Link to="/captain" className="btn-primary text-xs">
                Captain home
              </Link>
              <button type="button" className="btn-secondary text-xs" onClick={openForm}>
                Update details
              </button>
            </div>
            <p className="text-center text-[11px] text-neutral-500">Signed in as {user?.name || 'captain'} · {user?.role || 'CAPTAIN'}</p>
          </>
        )}
      </div>
    </Layout>
  );
}
