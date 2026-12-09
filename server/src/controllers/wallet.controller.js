import { User } from '../models/User.js';
import { Transaction } from '../models/Transaction.js';
import { notFound } from '../utils/errors.js';
import { ok } from '../utils/respond.js';

/** GET /wallet - the current user's balance and cash-due flag. */
export async function getWallet(req, res) {
  const user = await User.findById(req.user._id);
  if (!user) throw notFound('User not found');
  return ok(res, {
    walletPaise: Number(user.walletPaise) || 0,
    cashDuePaise: Number(user.cashDuePaise) || 0,
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      rating: user.rating,
      isSimulated: user.isSimulated,
    },
  });
}

/** POST /wallet/topup - mock credit (1..100000 paise) plus a TOPUP ledger row. */
export async function topup(req, res) {
  const { amountPaise } = req.body;
  const user = await User.findOneAndUpdate(
    { _id: req.user._id },
    { $inc: { walletPaise: amountPaise } },
    { new: true }
  ).select('walletPaise');
  if (!user) throw notFound('User not found');

  const transaction = await Transaction.create({
    userId: req.user._id,
    type: 'TOPUP',
    direction: 'CREDIT',
    amountPaise,
    balanceAfterPaise: user.walletPaise,
    rideId: null,
    note: 'Mock wallet top-up',
  });

  return ok(res, {
    walletPaise: user.walletPaise,
    transaction: {
      id: String(transaction._id),
      type: transaction.type,
      direction: transaction.direction,
      amountPaise: transaction.amountPaise,
      balanceAfterPaise: transaction.balanceAfterPaise,
    },
  });
}

export default { getWallet, topup };
