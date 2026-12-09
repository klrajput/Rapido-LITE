import { formatRupees } from '../lib/money.js';

const money = (paise) => formatRupees(paise);

/**
 * Fare rows in paise (display only). `receipt` adds the captain/platform split on the
 * completed-ride receipt. Default export name/props stay stable.
 */
export default function FareBreakdown({ fare, distanceM, durationS, paymentMethod, receipt = null, title = 'Fare breakdown' }) {
  if (!fare) return null;
  const rows = [
    ['Base fare', fare.base],
    ['Distance', fare.distance],
    ['Time', fare.time],
  ];
  const surge = Number(fare.surge || 1);
  return (
    <div className="card space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{title}</p>
        {surge > 1 ? <span className="badge bg-amber-100 text-amber-800">Surge {surge.toFixed(2)}x</span> : null}
      </div>
      {rows.map(([label, paise]) => (
        <div key={label} className="flex justify-between text-xs text-neutral-600">
          <span>{label}</span>
          <span>{money(paise)}</span>
        </div>
      ))}
      {surge > 1 && fare.base ? (
        <div className="flex justify-between text-xs text-neutral-500">
          <span>Surge multiplier</span>
          <span>{surge.toFixed(2)}x</span>
        </div>
      ) : null}
      {distanceM || durationS ? (
        <div className="flex justify-between text-xs text-neutral-500">
          <span>Trip</span>
          <span>
            {(Number(distanceM || 0) / 1000).toFixed(1)} km &middot; {Math.round(Number(durationS || 0) / 60)} min
          </span>
        </div>
      ) : null}
      <div className="flex justify-between border-t border-neutral-200 pt-2 text-sm font-bold">
        <span>
          Total{paymentMethod ? <span className="ml-1 font-normal text-neutral-500">({String(paymentMethod).toLowerCase()})</span> : null}
        </span>
        <span>{money(receipt?.totalPaise ?? fare.total)}</span>
      </div>
      {receipt ? (
        <div className="space-y-1 border-t border-dashed border-neutral-200 pt-2 text-[11px] text-neutral-500">
          <div className="flex justify-between">
            <span>Captain earns</span>
            <span>{money(receipt.captainPaise)}</span>
          </div>
          <div className="flex justify-between">
            <span>Platform fee</span>
            <span>{money(receipt.platformPaise)}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
