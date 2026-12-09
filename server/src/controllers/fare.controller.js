import { estimate as estimateFare } from '../services/fare.service.js';
import { ok } from '../utils/respond.js';

/** POST /fares/estimate - auth RIDER. Server prices the route; no client money is trusted. */
export async function estimate(req, res) {
  const { pickup, drop, paymentMethod } = req.body;
  const result = await estimateFare({ pickup, drop, riderId: req.user._id, paymentMethod });
  return ok(res, {
    route: result.route,
    distanceM: result.distanceM,
    durationS: result.durationS,
    fare: result.fare,
    surge: result.surge,
    estimateId: result.estimateId,
    routingSource: result.routingSource,
  });
}

export default { estimate };
