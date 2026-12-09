import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Bike,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Wallet as WalletIcon,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Modal from '../../components/Modal.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import { SkeletonRows, Skeleton } from '../../components/Skeleton.jsx';
import api from '../../lib/api.js';
import { formatRupees, formatDate } from '../../lib/money.js';
import useAuth from '../../store/auth.js';

const PRESETS = [100, 250, 500, 1000];

const TYPE_LABEL = {
  TOPUP: 'Wallet top-up',
  RIDE_PAYMENT: 'Ride payment',
  CAPTAIN_EARNING: 'Captain earning',
  PLATFORM_FEE: 'Platform fee',
  CANCEL_FEE: 'Cancellation fee',
  REFUND: 'Refund',
};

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

  return (
    <Layout
      title="Wallet"
      subtitle="Mock money · integer paise on the server"
      headerRight={
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => load()} className="rounded-full p-2 hover:bg-neutral-100" aria-label="Refresh wallet">
            <RefreshCw size={17} />
          </button>
          <button type="button" onClick={() => navigate('/rider')} className="rounded-full p-2 hover:bg-neutral-100" aria-label="Back home">
            <ArrowLeft size={18} />
          </button>
        </div>
      }
    >
      <div className="space-y-3 p-4">
        {loading ? (
          <>
            <Skeleton className="h-28 w-full" />
            <SkeletonRows rows={3} />
          </>
        ) : error ? (
          <ErrorState error={error} title="Could not load your wallet" onRetry={() => load()} />
        ) : (
          <>
            <div className="card bg-ink text-white">
              <div className="flex items-start justify-between">
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-neutral-400">
                    <WalletIcon size={12} /> Wallet balance
                  </p>
                  <p className="mt-1 text-3xl font-black">{formatRupees(balance)}</p>
                  <p className="mt-0.5 text-[10px] text-neutral-400">{wallet?.user?.name || user?.name || 'Rider'} · demo credits only</p>
                </div>
                <span className="rounded-full bg-brand px-2 py-1 text-[10px] font-black text-ink">MOCK</span>
              </div>
              <button type="button" className="btn-primary mt-3 w-full" onClick={() => setTopupOpen(true)}>
                <Plus size={16} /> Add money
              </button>
            </div>

            {cashDue > 0 ? (
              <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3" role="alert">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-700" />
                <div>
                  <p className="text-xs font-bold text-amber-900">Cash due {formatRupees(cashDue)}</p>
                  <p className="text-[11px] text-amber-800">
                    Your wallet was short on a wallet ride — please pay the captain in cash. Top up to clear the flag.
                  </p>
                </div>
              </div>
            ) : null}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Transactions</p>
                <button type="button" className="text-[11px] font-semibold text-route" onClick={() => load({ quiet: true })}>
                  Refresh
                </button>
              </div>
              {txError ? (
                <ErrorState error={txError} title="Could not load transactions" onRetry={() => load()} />
              ) : !items.length ? (
                <EmptyState
                  icon={Receipt}
                  title="No transactions yet"
                  description="Top-ups and ride payments will show up here."
                  action={
                    <button type="button" className="btn-primary" onClick={() => setTopupOpen(true)}>
                      Add money
                    </button>
                  }
                />
              ) : (
                <ul className="space-y-2">
                  {items.map((tx) => {
                    const credit = tx.direction === 'CREDIT';
                    return (
                      <li key={tx.id} className="card flex items-center gap-3 p-3">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                            credit ? 'bg-green-100 text-success' : 'bg-red-100 text-danger'
                          }`}
                          aria-hidden="true"
                        >
                          {credit ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{TYPE_LABEL[tx.type] || tx.type}</p>
                          <p className="text-[10px] text-neutral-500">
                            {formatDate(tx.createdAt)}
                            {tx.balanceAfterPaise != null ? ` · bal ${formatRupees(tx.balanceAfterPaise)}` : ''}
                          </p>
                          {tx.rideId ? (
                            <button
                              type="button"
                              className="text-[10px] font-semibold text-route"
                              onClick={() => navigate(`/rider/ride/${tx.rideId}`)}
                            >
                              <Bike size={9} className="mr-0.5 inline" /> View ride
                            </button>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={`text-sm font-bold ${credit ? 'text-success' : 'text-danger'}`}>
                            {credit ? '+' : '−'}
                            {formatRupees(tx.amountPaise)}
                          </p>
                          <p className="text-[10px] uppercase tracking-wide text-neutral-400">{tx.direction}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </div>

      <Modal
        open={topupOpen}
        onClose={() => !topping && setTopupOpen(false)}
        title="Add money (mock)"
        subtitle="No real payment is processed — this is an academic project."
        footer={
          <>
            <button type="button" className="btn-secondary flex-1" onClick={() => setTopupOpen(false)} disabled={topping}>
              Cancel
            </button>
            <button type="button" className="btn-primary flex-1" onClick={topup} disabled={topping || !amountValid}>
              {topping ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              {topping ? 'Adding…' : `Add ${amountValid ? formatRupees(amountPaise) : '—'}`}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(String(preset))}
                className={`flex min-h-[44px] items-center justify-center rounded-xl border text-sm font-bold ${
                  Number(amount) === preset ? 'border-ink bg-brand/30' : 'border-neutral-200 bg-white'
                }`}
              >
                ₹{preset}
              </button>
            ))}
          </div>
          <div>
            <label className="label" htmlFor="topup-amount">
              Custom amount (₹)
            </label>
            <input
              id="topup-amount"
              className="input"
              type="number"
              inputMode="numeric"
              min={10}
              max={10000}
              step={10}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <p className="mt-1 text-[10px] text-neutral-500">Between ₹10 and ₹10,000. Sent to POST /wallet/topup as amountPaise.</p>
            {!amountValid && amount !== '' ? <p className="mt-1 text-[11px] font-semibold text-danger">Amount out of range.</p> : null}
          </div>
        </div>
      </Modal>
    </Layout>
  );
}
