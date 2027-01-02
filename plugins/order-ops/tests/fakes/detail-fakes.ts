import type { OrderDetailPorts } from '../../application/detail/order-detail.service';
import type { OrderSource } from '../../domain/ports/order-detail.port';
import type { InMemoryEditPorts } from './edit-fakes';
import type { InMemoryOrders } from './in-memory-orders';

export const PLAIN_SOURCE: OrderSource = {
  ...{ channel: 'storefront', source: 'direct', attribution: null, isMasked: false },
};

/** The order page over `orders` and `edit`, with nothing to say beyond them; a test replaces what it is about. */
export const plainDetailPorts = (orders: InMemoryOrders, edit: InMemoryEditPorts): OrderDetailPorts => ({
  ...{ orders, projection: edit, editor: edit },
  sources: { sourceOf: () => Promise.resolve(PLAIN_SOURCE) },
  variants: { namesOf: () => Promise.resolve(new Map()), packsAmong: () => Promise.resolve(new Set()) },
  manual: { listOf: () => Promise.resolve([]) },
  statuses: { find: () => Promise.resolve(null) },
  fields: { list: () => Promise.resolve([]) },
  values: { lock: () => Promise.resolve(), read: () => Promise.resolve({}), write: () => Promise.resolve() },
  comments: { list: () => Promise.resolve([]) },
  administrators: { namesOf: () => Promise.resolve(new Map()) },
  ban: { standingsOf: () => Promise.resolve(new Map()) },
  communes: { nameOf: () => Promise.resolve(null) },
  assignments: { stateOf: () => Promise.resolve({ assignedAt: new Date(2), hops: 0, flagged: false }) },
  events: { listOf: () => Promise.resolve([]), isMergedAway: () => Promise.resolve(false) },
  conflicts: { conflictOf: () => Promise.resolve(null) },
  madeOrders: { madeForParcelsOf: () => Promise.resolve([]) },
});
