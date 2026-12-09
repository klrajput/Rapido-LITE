import { Transaction } from '../models/Transaction.js';
import { ok } from '../utils/respond.js';

/** GET /transactions?page&limit&rideId - own ledger; admins may filter by userId. */
export async function list(req, res) {
  const { page, limit, rideId, userId } = req.query;
  const filter = {};
  if (req.user.role === 'ADMIN') {
    if (userId) filter.userId = userId;
  } else {
    filter.userId = req.user._id;
  }
  if (rideId) filter.rideId = rideId;

  const [rows, total] = await Promise.all([
    Transaction.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(filter),
  ]);

  return ok(res, {
    items: rows.map((t) => ({
      id: String(t._id),
      type: t.type,
      direction: t.direction,
      amountPaise: t.amountPaise,
      balanceAfterPaise: t.balanceAfterPaise,
      rideId: t.rideId ? String(t.rideId) : null,
      note: t.note || '',
      createdAt: t.createdAt,
    })),
    page,
    limit,
    total,
    hasMore: page * limit < total,
  });
}

export default { list };
