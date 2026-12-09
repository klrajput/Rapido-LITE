import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Ride } from '../models/Ride.js';
import { Transaction } from '../models/Transaction.js';
import { Captain } from '../models/Captain.js';
import { AppError } from '../utils/errors.js';
import { splitFare } from '../utils/money.js';
import { getSettings } from './settings.service.js';

/**
 * OWNER: slice C. completeRidePayment(ride): one transaction, 3 ledger rows, paise only.
 *
 * One session.withTransaction writes: rider RIDE_PAYMENT debit (WALLET only, when the balance covers
 * it), captain CAPTAIN_EARNING credit (captainSharePct) and the platform PLATFORM_FEE credit to the
 * admin user. Every row carries balanceAfterPaise/rideId/type/direction/amountPaise as integer paise.
 * Wallet too low -> skip the debit, add to user.cashDuePaise and flag ride.cashDuePaise.
 */
export async function completeRidePayment(ride) {
  const rideId = ride?._id || ride?.id;
  if (!rideId) throw new AppError('VALIDATION_ERROR', 'completeRidePayment needs a ride document');

  const settings = await getSettings({ fresh: true });
  const totalPaise = Math.max(0, Math.round(Number(ride.fare?.total) || 0));
  const { captainPaise, platformPaise } = splitFare(totalPaise, settings.captainSharePct);
  const paymentMethod = ride.paymentMethod === 'CASH' ? 'CASH' : 'WALLET';

  const [captain, admin] = await Promise.all([
    ride.captainId ? Captain.findById(ride.captainId).select('userId').lean() : null,
    User.findOne({ role: 'ADMIN' }).select('_id').lean(),
  ]);
  const captainUserId = captain?.userId || null;

  const summary = {
    rideId: String(rideId),
    totalPaise,
    captainPaise,
    platformPaise,
    paymentMethod,
    riderDebited: false,
    cashDuePaise: 0,
    alreadySettled: false,
  };

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(
      async () => {
        const settled = await Transaction.exists({ rideId, type: 'CAPTAIN_EARNING' }).session(session);
        if (settled) {
          summary.alreadySettled = true;
          return;
        }

        if (paymentMethod === 'WALLET' && totalPaise > 0) {
          const rider = await User.findOneAndUpdate(
            { _id: ride.riderId, walletPaise: { $gte: totalPaise } },
            { $inc: { walletPaise: -totalPaise } },
            { new: true, session }
          )
            .select('walletPaise')
            .lean();
          if (rider) {
            summary.riderDebited = true;
            await Transaction.create(
              [
                {
                  userId: ride.riderId,
                  type: 'RIDE_PAYMENT',
                  direction: 'DEBIT',
                  amountPaise: totalPaise,
                  balanceAfterPaise: rider.walletPaise,
                  rideId,
                  note: 'Wallet ride payment',
                },
              ],
              { session }
            );
          } else {
            // Short wallet: no debit, move the fare to cash due on both the user and the ride.
            summary.cashDuePaise = totalPaise;
            await User.updateOne({ _id: ride.riderId }, { $inc: { cashDuePaise: totalPaise } }, { session });
            await Ride.updateOne({ _id: rideId }, { $set: { cashDuePaise: totalPaise } }, { session });
          }
        }
        // CASH rides skip the rider debit entirely (paid driver-side) and keep cashDuePaise at 0.
        if (paymentMethod === 'CASH') {
          await Ride.updateOne({ _id: rideId }, { $set: { cashDuePaise: 0 } }, { session });
        }

        if (captainUserId && captainPaise > 0) {
          const creditedCaptain = await User.findOneAndUpdate(
            { _id: captainUserId },
            { $inc: { walletPaise: captainPaise } },
            { new: true, session }
          )
            .select('walletPaise')
            .lean();
          await Transaction.create(
            [
              {
                userId: captainUserId,
                type: 'CAPTAIN_EARNING',
                direction: 'CREDIT',
                amountPaise: captainPaise,
                balanceAfterPaise: creditedCaptain?.walletPaise ?? 0,
                rideId,
                note: 'Captain earning',
              },
            ],
            { session }
          );
        }

        if (admin?._id && platformPaise > 0) {
          const creditedAdmin = await User.findOneAndUpdate(
            { _id: admin._id },
            { $inc: { walletPaise: platformPaise } },
            { new: true, session }
          )
            .select('walletPaise')
            .lean();
          await Transaction.create(
            [
              {
                userId: admin._id,
                type: 'PLATFORM_FEE',
                direction: 'CREDIT',
                amountPaise: platformPaise,
                balanceAfterPaise: creditedAdmin?.walletPaise ?? 0,
                rideId,
                note: 'Platform fee',
              },
            ],
            { session }
          );
        }
      },
      { maxCommitTimeMS: 10000 }
    );
    return summary;
  } finally {
    await session.endSession();
  }
}

/** Receipt shape used by POST /rides/:id/complete (see docs/fixtures/rides.complete.json). */
export const rideReceipt = (ride, settings) => {
  const totalPaise = Math.max(0, Math.round(Number(ride?.fare?.total) || 0));
  const { captainPaise, platformPaise } = splitFare(totalPaise, settings?.captainSharePct ?? 80);
  return { totalPaise, captainPaise, platformPaise, paymentMethod: ride?.paymentMethod || 'WALLET' };
};

export default { completeRidePayment, rideReceipt };
