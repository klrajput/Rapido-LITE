import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bike,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  Wallet as WalletIcon,
  XCircle,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Field from '../../components/ui/Field.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import AvatarMenu from '../../components/ui/AvatarMenu.jsx';
import api from '../../lib/api.js';
import { formatDate, formatRupees } from '../../lib/money.js';
import useAuth from '../../store/auth.js';
import cn from '../../lib/cn.js';
import { EmptyNotice, ErrorNotice, SectionLabel } from './components.jsx';

const PRESETS = [100, 200, 500];

const TX_META = {
  TOPUP: { icon: Plus, label: 'Wallet top-up' },
  RIDE_PAYMENT: { icon: Bike, label: 'Ride payment' },
  CAPTAIN_EARNING: { icon: WalletIcon, label: 'Captain earning' },
  PLATFORM_FEE: { icon: Receipt, label: 'Platform fee' },
  CANCEL_FEE: { icon: XCircle, label: 'Cancellation fee' },
  REFUND: { icon: RotateCcw, label: 'Refund' },
};

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

function dayLabel(value) {
  if (!value) return 'Earlier';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const today = new Date();
  const diff = Math.round((startOfDay(today) - startOfDay(date)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  });
}

function WalletSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading wallet">
      <span className="skeleton block h-40 rounded-3xl" />
      <div className="grid grid-cols-2 gap-2">
        <span className="skeleton block h-[86px] rounded-2xl" />
        <span className="skeleton block h-[86px] rounded-2xl" />
      </div>
      <span className="skeleton block h-4 w-28" />
      {[0, 1, 2].map((i) => (
        <span key={i} className="skeleton block h-[66px] rounded-2xl" />
      ))}
    </div>
  );
}

function TransactionRow({ tx, onOpenRide }) {
  const credit = tx.direction === 'CREDIT';
  const meta = TX_META[tx.type] || { icon: credit ? ArrowDownLeft : ArrowUpRight, label: tx.type || 'Transaction' };
  const Icon = meta.icon;
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3 shadow-card">
      <span
        aria-hidden="true"
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
          credit ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
        )}
      >
        <Icon size={16} strokeWidth={2.4} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold">{meta.label}</p>
        <p className="mt-0.5 truncate text-[10px] text-ink-muted">
          {formatDate(tx.createdAt)}
          {tx.balanceAfterPaise != null ? ` · bal ${formatRupees(tx.balanceAfterPaise)}` : ''}
        </p>
        {tx.rideId ? (
          <button
            type="button"
            onClick={() => onOpenRide(tx.rideId)}
            className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-route"
          >
            <Bike size={9} /> View ride <ArrowRight size={9} />
          </button>
        ) : null}
      </div>
      <div className="shrink-0 text-right">
        <p className={cn('text-sm font-black tabular-nums', credit ? 'text-success' : 'text-ink')}>
          {credit ? '+' : '−'}
          {formatRupees(tx.amountPaise)}
        </p>
        <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-ink-muted">{credit ? 'Credit' : 'Debit'}</p>
      </div>
    </li>
  );
}

export default function Wallet() {
  const navigate = useNavigate();
  const refreshUser = useAuth((s) => s.refresh);
  const user = useAuth((s) => s.user);

  const [wallet, setWallet] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [txError, setTxError] = useState(null);
  const [topupOpen, setTopupOpen] = useState(false);
  const [amount, setAmount] = useState('500');
  const [topping, setTopping] = useState(false);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setError(null);
    setTxError(null);
    const [walletResult, txResult] = await Promise.allSettled([api.get('/wallet'), api.get('/transactions')]);
    if (walletResult.status === 'fulfilled') setWallet(walletResult.value);
    else setError(walletResult.reason);
    if (txResult.status === 'fulfilled') {
      const data = txResult.value;
      setItems(Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : []);
    } else {
      setTxError(txResult.reason);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, []);

  const amountPaise = Math.round(Number(amount) * 100);
  const amountValid = Number.isFinite(amountPaise) && amountPaise >= 1000 && amountPaise <= 1000000;

  const topup = async () => {
    if (!amountValid) return toast.error('Enter an amount between ₹10 and ₹10,000');
    setTopping(true);
    try {
      const data = await api.post('/wallet/topup', { amountPaise });
      setWallet((prev) => ({ ...(prev || {}), walletPaise: data?.walletPaise ?? prev?.walletPaise, cashDuePaise: prev?.cashDuePaise ?? 0 }));
      toast.success(`${formatRupees(amountPaise)} added to your wallet (mock)`);
      setTopupOpen(false);
      await load({ quiet: true });
      refreshUser?.().catch(() => {});
    } catch (err) {
      toast.error(err?.message || 'Top-up failed');
    } finally {
      setTopping(false);
    }
  };

  const balance = wallet?.walletPaise ?? user?.walletPaise ?? 0;
  const cashDue = wallet?.cashDuePaise ?? user?.cashDuePaise ?? 0;

  const groups = useMemo(() => {
    const map = new Map();
    items.forEach((tx) => {
      const key = dayLabel(tx.createdAt);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(tx);
    });
    return [...map.entries()];
  }, [items]);

  const recent = useMemo(() => {
    const paid = items.filter((tx) => tx.type === 'RIDE_PAYMENT' || tx.type === 'CANCEL_FEE');
    return { count: paid.length, spend: paid.reduce((sum, tx) => sum + Number(tx.amountPaise || 0), 0) };
  }, [items]);

  return (
    <Layout
      title="Wallet"
      subtitle="Mock money · integer paise on the server"
      back="/rider"
      className="max-w-4xl py-3 md:py-5"
      headerRight={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => load()}
            disabled={loading}
            aria-label="Refresh wallet"
            className="icon-btn h-9 w-9 disabled:opacity-60"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin text-ink-muted' : 'text-ink'} />
          </button>
          <AvatarMenu />
        </div>
      }
    >
      {loading && !wallet ? (
        <WalletSkeleton />
      ) : error ? (
        <ErrorNotice error={error} title="Could not load your wallet" onRetry={() => load()} />
      ) : (
        <div className="space-y-4">
          {/* Balance hero */}
          <div className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-float">
            <div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-brand/25 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-16 h-52 w-52 rounded-full bg-brand/10 blur-2xl" />
            <div className="relative flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/60">
                  <WalletIcon size={12} strokeWidth={2.6} /> Wallet balance
                </p>
                <p className="mt-1.5 text-4xl font-black leading-none tracking-tight">{formatRupees(balance)}</p>
                <p className="mt-1.5 truncate text-[11px] text-white/55">
                  {wallet?.user?.name || user?.name || 'Rider'} · demo credits only
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="badge bg-brand text-ink">MOCK</span>
              </div>
            </div>
            <div className="relative mt-4 flex items-center gap-2">
              <Button block icon={Plus} onClick={() => setTopupOpen(true)}>
                Add money
              </Button>
              <Link
                to="/rider/history"
                className="btn-secondary shrink-0 border-white/15 bg-white/10 text-white hover:border-white/25 hover:bg-white/15"
              >
                <Receipt size={16} /> Receipts
              </Link>
            </div>
          </div>

          {/* Cash due warning */}
          {cashDue > 0 ? (
            <div className="flex items-start gap-2.5 rounded-2xl border border-brand-300 bg-brand-50 p-3.5" role="alert">
              <TriangleAlert size={16} className="mt-0.5 shrink-0 text-brand-700" strokeWidth={2.4} />
              <div className="min-w-0 flex-1 text-[11px] leading-snug text-brand-800">
                <p className="text-xs font-black text-brand-800">Cash due {formatRupees(cashDue)}</p>
                <p className="mt-0.5">Your wallet was short on a wallet ride — pay the captain in cash. Top up to clear the flag.</p>
                <button
                  type="button"
                  onClick={() => setTopupOpen(true)}
                  className="mt-1.5 rounded-full bg-ink px-2.5 py-1 text-[10px] font-bold text-white"
                >
                  Top up now
                </button>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <StatCard
              label="Cash due"
              value={formatRupees(cashDue)}
              hint={cashDue > 0 ? 'Pay the captain in cash' : 'All settled'}
              icon={TriangleAlert}
              tone={cashDue > 0 ? 'brand' : 'white'}
            />
            <StatCard
              label="Recent ride spend"
              value={formatRupees(recent.spend)}
              hint={`${recent.count} payment${recent.count === 1 ? '' : 's'} loaded`}
              icon={Bike}
            />
          </div>

          {/* Transactions */}
          <div className="flex items-center justify-between gap-2">
            <SectionLabel icon={Receipt}>Transactions</SectionLabel>
            <button
              type="button"
              onClick={() => load({ quiet: true })}
              disabled={loading}
              className="text-[11px] font-bold text-route disabled:opacity-60"
            >
              Refresh
            </button>
          </div>

          {txError ? (
            <ErrorNotice error={txError} title="Could not load transactions" onRetry={() => load()} />
          ) : !items.length ? (
            <EmptyNotice
              icon={Receipt}
              title="No transactions yet"
              description="Top-ups and ride payments will show up here, newest first."
              action={<Button onClick={() => setTopupOpen(true)}>Add money</Button>}
            />
          ) : (
            <div className="space-y-3">
              {groups.map(([label, rows], index) => (
                <section key={`${label}-${index}`} className="space-y-2">
                  <p className="px-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-ink-muted">{label}</p>
                  <ul className="space-y-2">
                    {rows.map((tx) => (
                      <TransactionRow key={tx.id} tx={tx} onOpenRide={(rideId) => navigate(`/rider/ride/${rideId}`)} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          <p className="flex items-center justify-center gap-1.5 pb-2 text-center text-[10px] leading-relaxed text-ink-muted">
            <Sparkles size={11} className="text-brand-600" /> Every entry is an integer-paise ledger row — amounts shown are
            demo credits.
          </p>
        </div>
      )}

      <Modal
        open={topupOpen}
        onClose={() => !topping && setTopupOpen(false)}
        title="Add money"
        description="Mock top-up — no real payment is processed, this is an academic project."
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setTopupOpen(false)} disabled={topping}>
              Cancel
            </Button>
            <Button className="flex-1" onClick={topup} loading={topping} disabled={!amountValid}>
              {topping ? 'Adding…' : `Add ${amountValid ? formatRupees(amountPaise) : '—'}`}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <p className="label">Quick amounts</p>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((preset) => {
                const active = Number(amount) === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(String(preset))}
                    aria-pressed={active}
                    className={cn(
                      'flex min-h-[52px] flex-col items-center justify-center rounded-2xl border text-sm font-black transition active:scale-[0.98]',
                      active ? 'border-ink bg-brand/25 text-ink shadow-glow' : 'border-line bg-white text-ink-soft hover:bg-surface'
                    )}
                  >
                    ₹{preset}
                    <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-muted">
                      {active ? 'selected' : 'top up'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <Field
            label="Custom amount (₹)"
            htmlFor="topup-amount"
            type="number"
            inputMode="numeric"
            min={10}
            max={10000}
            step={10}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            hint="Between ₹10 and ₹10,000. Sent to POST /wallet/topup as amountPaise."
            error={!amountValid && amount !== '' ? 'Amount out of range.' : undefined}
          />
          <p className="flex items-start gap-2 rounded-2xl bg-surface px-3 py-2.5 text-[11px] leading-snug text-ink-muted">
            <Sparkles size={13} className="mt-0.5 shrink-0 text-brand-600" /> Credited instantly to your demo wallet and
            logged as a TOPUP ledger row.
          </p>
        </div>
      </Modal>
    </Layout>
  );
}
