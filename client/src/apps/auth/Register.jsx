import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowRight, Bike, ShieldCheck } from 'lucide-react';
import useAuth from '../../store/auth.js';
import Footer from '../../components/Footer.jsx';
import Button from '../../components/ui/Button.jsx';
import Field from '../../components/ui/Field.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import { BrandMark } from '../../components/AppHeader.jsx';

const ROLE_OPTIONS = [
  { value: 'RIDER', label: 'Rider', icon: Bike },
  { value: 'CAPTAIN', label: 'Captain', icon: ShieldCheck },
];

export default function Register() {
  const { register, loading } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '', role: 'RIDER' });
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.name.trim().length < 2) return setError('Name must be at least 2 characters');
    if (!/^\S+@\S+\.\S+$/.test(form.email)) return setError('Enter a valid email');
    if (form.password.length < 6) return setError('Password must be at least 6 characters');
    try {
      await register({ ...form, phone: form.phone || undefined });
      toast.success('Account created');
      navigate(form.role === 'CAPTAIN' ? '/captain/onboarding' : '/rider', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed');
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-surface">
      <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
        <div className="w-full max-w-md animate-slide-up">
          <div className="mb-6 flex items-center justify-between">
            <BrandMark />
            <span className="badge bg-brand-100 text-brand-800">2 min setup</span>
          </div>
          <div className="card p-5 sm:p-6">
            <h1 className="text-2xl font-black tracking-tight">Create your account</h1>
            <p className="mt-1 text-sm text-ink-muted">Demo only — no real rides or payments.</p>

            <div className="mt-5">
              <span className="label">I am a</span>
              <Segmented
                options={ROLE_OPTIONS}
                value={form.role}
                onChange={(role) => setForm({ ...form, role })}
              />
            </div>

            <form onSubmit={submit} className="mt-4 space-y-3.5">
              <Field label="Full name" htmlFor="name" placeholder="Sana Khan" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Field label="Email" htmlFor="email" type="email" autoComplete="email" placeholder="you@demo.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <Field label="Phone (optional)" htmlFor="phone" inputMode="tel" placeholder="98765 43210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <Field label="Password" htmlFor="password" type="password" autoComplete="new-password" placeholder="At least 6 characters" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger">{error}</p> : null}
              <Button type="submit" size="lg" block loading={loading} iconRight={ArrowRight}>
                {form.role === 'CAPTAIN' ? 'Continue to onboarding' : 'Create account'}
              </Button>
            </form>

            <p className="mt-4 text-center text-xs text-ink-muted">
              Already registered?{' '}
              <Link className="font-bold text-ink underline decoration-brand decoration-2 underline-offset-2" to="/login">
                Log in
              </Link>
            </p>
          </div>
          <p className="mt-4 text-center text-[10px] text-ink-muted">
            Captains need admin approval before going online.
          </p>
        </div>
      </div>
      <Footer compact />
    </div>
  );
}
