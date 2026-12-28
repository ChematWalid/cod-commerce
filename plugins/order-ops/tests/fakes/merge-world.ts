import { type OrderEditInput, type OrderEditPreview, toBusinessId } from '@cod/shared';
import type { OrderEditCaller } from '../../application/edit/edit-request';
import type { EditableOrder } from '../../application/edit/ports';
import { OrderMergeService } from '../../application/merge/order-merge.service';
import type { ActionOrder } from '../../domain/ports/order-actions.port';
import { anEditableOrder } from './edit-fakes';
import { InMemoryOrders } from './in-memory-orders';

const A = { businessId: toBusinessId('1') };
/** What every edit of a {@link MergeWorld} answers. */
export const PREVIEW: OrderEditPreview = {
  before: { goods: 2_500, shipping: 600, discounts: 0, total: 3_100 },
  after: { goods: 5_000, shipping: 600, discounts: 0, total: 5_600 },
  delta: 2_500,
  drift: 0,
  lines: [],
  fields: ['items', 'total'],
};

/** The merge's ports in memory, every write and lock in one ordered log. */
export class MergeWorld {
  readonly orders = new InMemoryOrders();
  readonly log: string[] = [];
  readonly editable = new Map<string, EditableOrder>();
  readonly edited: { caller: OrderEditCaller; id: string; input: OrderEditInput }[] = [];
  readonly accepted: unknown[] = [];
  refuseEdit: Error | null = null;
  /** Runs once a lock is taken: what a sibling request commits while this one waited for it. */
  onLock: (orderId: string) => void = () => undefined;
  readonly variantsOfVendureOrder = new Map<string, readonly string[]>();

  plant(order: ActionOrder, editable: Partial<EditableOrder> = {}): void {
    this.orders.add(A, order);
    this.editable.set(order.id, anEditableOrder({ id: order.id, orderId: order.orderId, ...editable }));
  }

  service(): OrderMergeService {
    const { orders, log } = this;
    return new OrderMergeService({
      orders,
      moves: {
        move: (scope, order, to, details) => {
          log.push(`move:${order.id}:${to}`);
          return orders.move(scope, order, to, details);
        },
      },
      projection: { find: (_scope, id) => Promise.resolve(this.editable.get(id) ?? null) },
      editor: {
        lock: (_scope, _storeId, orderId, forUpdate) => {
          log.push(`lock:${orderId}:${String(forUpdate)}`);
          this.onLock(orderId);
          return Promise.resolve({
            quotedShipping: 600,
            hasLiveFulfilment: false,
            paymentEditable: true,
            quoteDiscounts: null,
            variantIds: this.variantsOfVendureOrder.get(orderId) ?? [],
          });
        },
        lockStock: (_scope, storeId, variantIds) => {
          log.push(`lock-stock:${storeId}:${[...new Set(variantIds)].sort().join(',')}`);
          return Promise.resolve();
        },
      },
      repricer: {
        lockUses: (_scope, storeId, held) => {
          log.push(`lock-uses:${storeId}:${held.map((offer) => offer.code ?? offer.offerId).join(',')}`);
          return Promise.resolve();
        },
      },
      edits: {
        preview: (_caller, id, _request, options) => {
          this.accepted.push(options?.acceptedContents);
          log.push(`preview:${id}`);
          return Promise.resolve(PREVIEW);
        },
        edit: (editCaller, id, request, options) => {
          this.accepted.push(options?.acceptedContents);
          const input = request as OrderEditInput;
          log.push(`edit:${id}:${String(input.expectedTotal)}`);
          this.edited.push({ caller: editCaller, id, input });
          return this.refuseEdit === null ? Promise.resolve(PREVIEW) : Promise.reject(this.refuseEdit);
        },
      },
      timeline: {
        append: (_scope, entry) => {
          log.push(`timeline:${entry.codOrderId}:${JSON.stringify(entry.payload)}`);
          return Promise.resolve();
        },
      },
      administrator: { idOf: () => Promise.resolve(7) },
      activity: {
        recordOrder: (scope, activity) => {
          log.push('activity');
          return orders.recordOrder(scope, activity);
        },
      },
    });
  }
}
