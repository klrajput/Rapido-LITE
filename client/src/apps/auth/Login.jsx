import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowRight, Bike, Lock, Mail, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import useAuth from '../../store/auth.js';
import Footer from '../../components/Footer.jsx';
import Button from '../../components/ui/Button.jsx';
import Field from '../../components/ui/Field.jsx';
import { BrandMark } from '../../components/AppHeader.jsx';

const DEMO = [
  { role: 'Rider', email: 'rider1@demo.com', password: 'Rider@123', icon: Bike, hint: 'Book a ride' },
  { role: 'Captain', email: 'captain1@demo.com', password: 'Captain@123', icon: Zap, hint: 'Accept offers' },
  { role: 'Admin', email: 'admin@demo.com', password: 'Admin@123', icon: ShieldCheck, hint: 'Live ops' },
];
const HOME_BY_ROLE = { RIDER: '/rider', CAPTAIN: '/captain', ADMIN: '/admin' };

export default function Login() {
  const { login, loading } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');

  const submit = async (e) => {
    e?.preventDefault();
    setError('');
    if (!form.email || !form.password) return setError('Email and password are required');
    try {
      const data = await login(form.email, form.password);
      toast.success(`Welcome back, ${data.user.name.split(' ')[0]}`);
      navigate(HOME_BY_ROLE[data.user.role] || '/', { replace: true });
    } catch (err) {
      setError(err.message || 'Login failed');
    }
  };

  return (
    <div className="min-h-[100dvh] bg-surface lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel (desktop) */}
      <aside className="relative hidden overflow-hidden bg-ink p-10 text-white lg:flex lg:flex-col">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand/30 blur-3xl" />
        <div className="absolute -bottom-24 -left-16 h-80 w-80 rounded-full bg-brand/20 blur-3xl" />
        <div className="relative flex items-center gap-2">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand shadow-glow">
            <Bike size={22} className="text-ink" />
          </span>
          <div>
            <p className="text-xl font-black tracking-tight text-white">
              rapido<span className="text-brand">.</span>
            </p>
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-white/50">lite · mathura</p>
          </div>
        </div>

        <div className="relative my-auto max-w-md">
          <span className="badge bg-brand text-ink">
            <Sparkles size={11} /> Academic ride-hailing demo
          </span>
          <h1 className="mt-4 text-4xl font-black leading-[1.05] tracking-tight">
            Bike taxis,
            <br />
            <span className="text-brand">metered to the paise.</span>
          </h1>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/65">
            Rider, captain and admin in one app: atomic dispatch, live tracking, geohash surge and an
            integer-paise ledger — no real rides or payments.
          </p>
          <div className="mt-8 grid max-w-sm grid-cols-3 gap-2 text-center">
            {[
              ['≤15s', 'offer timer'],
              ['80/20', 'captain split'],
              ['2s', 'live updates'],
            ].map(([big, small]) => (
              <div key={small} className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <p className="text-base font-black text-brand">{big}</p>
                <p className="text-[9px] font-semibold uppercase tracking-wide text-white/50">{small}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-[10px] text-white/40">Academic project. No real rides, payments or drivers.</p>
      </aside>

      {/* Form panel */}
      <div className="flex min-h-[100dvh] flex-col">
        <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
          <div className="w-full max-w-sm animate-slide-up">
            <div className="mb-6 flex items-center justify-between lg:hidden">
              <BrandMark />
              <span className="badge bg-brand text-ink">Demo</span>
            </div>
            <h2 className="text-2xl font-black tracking-tight">Welcome back</h2>
            <p className="mt-1 text-sm text-ink-muted">Log in to book, drive or run live ops.</p>

            <form onSubmit={submit} className="mt-6 space-y-4">
              <Field
                label="Email"
                htmlFor="email"
                type="email"
                autoComplete="email"
                placeholder="you@demo.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <Field
                label="Password"
                htmlFor="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              {error ? (
                <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger">{error}</p>
              ) : null}
              <Button type="submit" size="lg" block loading={loading} iconRight={ArrowRight}>
                Log in
              </Button>
            </form>

            <p className="mt-4 text-center text-xs text-ink-muted">
              New here?{' '}
              <Link className="font-bold text-ink underline decoration-brand decoration-2 underline-offset-2" to="/register">
                Create an account
              </Link>
            </p>

            <div className="mt-7">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">Tap to fill a demo account</p>
              <div className="grid gap-2">
                {DEMO.map((d) => (
                  <button
                    key={d.role}
                    type="button"
                    onClick={() => setForm({ email: d.email, password: d.password })}
                    className="group flex items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left shadow-card transition hover:border-ink/30 hover:shadow-float"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                      <d.icon size={16} strokeWidth={2.4} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold">{d.role}</span>
                      <span className="block truncate text-[11px] text-ink-muted">{d.email}</span>
                    </span>
                    <ArrowRight size={15} className="text-ink-muted transition group-hover:translate-x-0.5 group-hover:text-ink" />
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-6 flex items-center justify-center gap-1.5 text-[10px] text-ink-muted">
              <Lock size={11} /> Passwords are bcrypt-hashed · JWT sessions
            </p>
          </div>
        </div>
        <Footer compact />
      </div>
    </div>
  );
}
