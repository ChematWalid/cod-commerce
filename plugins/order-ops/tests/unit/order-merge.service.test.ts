import type { OrderEditInput, OrderEditPreview } from '@cod/shared';
import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import type { OrderEditCaller } from '../../application/edit/edit-request';
import type { EditableOrder } from '../../application/edit/ports';
import { OrderMergeService } from '../../application/merge/order-merge.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderTotalChangedError } from '../../domain/edit/errors';
import type { ActionOrder } from '../../domain/ports/order-actions.port';
import { anEditableOrder, anItem } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const A = { businessId: toBusinessId('1') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };
const OLD = new Date('2026-12-01T10:00:00Z');
const NEW = new Date('2026-12-01T12:00:00Z');
const PREVIEW: OrderEditPreview = {
  before: { goods: 2_500, shipping: 600, discounts: 0, total: 3_100 },
  after: { goods: 5_000, shipping: 600, discounts: 0, total: 5_600 },
  delta: 2_500,
  drift: 0,
  lines: [],
  fields: ['items', 'total'],
};

/** The merge's ports in memory, every write and lock in one ordered log. */
class MergeWorld {
  readonly orders = new InMemoryOrders();
  readonly log: string[] = [];
  readonly editable = new Map<string, EditableOrder>();
  readonly edited: { caller: OrderEditCaller; id: string; input: OrderEditInput }[] = [];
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
        preview: (_caller, id) => {
          log.push(`preview:${id}`);
          return Promise.resolve(PREVIEW);
        },
        edit: (editCaller, id, request) => {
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

describe('OrderMergeService (D4801–D4810)', () => {
  let world: MergeWorld;

  beforeEach(() => {
    world = new MergeWorld();
    world.plant(aPendingOrder('10', { orderId: '910', createdAt: NEW, orderNumber: '#10' }), {
      items: [anItem('7', 1, 2_500)],
      appliedOffers: [{ offerId: '601', code: 'EID' }],
    });
    world.plant(aPendingOrder('9', { orderId: '99', createdAt: OLD, orderNumber: '#9' }), {
      items: [anItem('7', 1, 2_500), anItem('8', 1, 1_000)],
    });
    world.orders.twins.set('10', ['9']);
    world.orders.twins.set('9', ['10']);
  });

  it('works in order: locks rows by numeric id, then every use count, then the stock of both orders, cancels, previews, edits, links, activity', async () => {
    // Act
    const result = await world.service().merge(caller, '10');

    // Assert
    expect(world.log).toEqual([
      'lock:99:true',
      'lock:910:true',
      'lock-uses:1:EID',
      'lock-stock:1:7,8',
      'move:10:Cancelled',
      'preview:9',
      'edit:9:5600',
      'timeline:9:{"mergedFrom":"10"}',
      'timeline:10:{"mergedInto":"9"}',
      'activity',
    ]);
    expect(result).toEqual({ keptId: '9', keptNumber: '#9', mergedId: '10', mergedNumber: '#10', preview: PREVIEW });
  });

  it('locks stock once, also of a variant only one of the Vendure orders still holds', async () => {
    world.variantsOfVendureOrder.set('99', ['8', '3']).set('910', ['7', '12']);

    await world.service().merge(caller, '10');

    expect(world.log.filter((step) => step.startsWith('lock-stock'))).toEqual(['lock-stock:1:12,3,7,8']);
  });

  it('edits the kept order with both carts, no buyer and no shipping source, so a manual price stays', async () => {
    // Act
    await world.service().merge(caller, '9');

    // Assert
    expect(world.edited).toEqual([
      {
        caller: { ...caller, itemStoreIds: ['1'], detailStoreIds: [], discountStoreIds: [] },
        id: '9',
        input: {
          lines: [
            { variantId: '7', quantity: 2 },
            { variantId: '8', quantity: 1 },
          ],
          expectedTotal: 5_600,
        },
      },
    ]);
    expect(world.orders.moves[0]?.details.cancel).toEqual({
      reasonId: null,
      note: '#9',
      source: 'system',
      reasonGroup: 'merged',
    });
  });

  it('records one merge activity naming the kept and the merged order, no status row', async () => {
    // Act
    await world.service().merge(caller, '10');

    // Assert
    expect(world.orders.activities).toEqual([
      {
        action: 'orders.order.merged',
        summary: 'Duplicate orders merged',
        storeId: '1',
        diff: { codOrderId: '9', from: null, to: null, changedFields: ['lines'], mergedOrderId: '10' },
      },
    ]);
  });

  it('refuses an order with no twin, a cancelled twin, and a twin out of reach, writing nothing', async () => {
    // Arrange
    world.plant(aPendingOrder('11', { orderId: '911' }));
    world.plant(aPendingOrder('12', { orderId: '912', status: 'Cancelled' }));
    world.plant(aPendingOrder('13', { orderId: '913', storeId: '2' }));
    world.orders.twins.set('11', ['12', '13']);

    // Act
    const answer = world.service().merge(caller, '11');

    // Assert
    await expect(answer).rejects.toMatchObject({ code: C.ORDER_MERGE_NO_TWIN });
    expect(world.log).toEqual([]);
  });

  it('takes the oldest twin the caller reaches: an agent never merges an order assigned to another', async () => {
    // Arrange
    const agent: ActionCaller = { ...caller, assigned: { storeIds: ['1'], administratorId: '7' } };
    world.plant(aPendingOrder('21', { orderId: '921', assigneeId: '7', createdAt: NEW }));
    world.plant(aPendingOrder('22', { orderId: '922', assigneeId: '8', createdAt: OLD }));
    world.plant(aPendingOrder('23', { orderId: '923', assigneeId: '7', createdAt: OLD }));
    world.orders.twins.set('21', ['22', '23']);
    world.orders.twins.set('23', ['22', '21']);

    // Act
    const result = await world.service().merge(agent, '21');

    // Assert
    expect([result.keptId, result.mergedId]).toEqual(['23', '21']);
  });

  it('refuses a clicked order that is no longer pending', async () => {
    // Arrange
    world.plant(aPendingOrder('31', { orderId: '931', status: 'Confirmed' }));

    // Act
    const answer = world.service().merge(caller, '31');

    // Assert
    await expect(answer).rejects.toMatchObject({ code: C.ORDER_MERGE_NOT_PENDING });
    expect(world.log).toEqual([]);
  });

  it.each(['9', '10'])('touches neither order when the goods of %s reached the buyer or came back', async (id) => {
    // Arrange
    const { orderId } = id === '9' ? { orderId: '99' } : { orderId: '910' };
    world.editable.set(id, anEditableOrder({ id, orderId, hasFixedLines: true }));

    // Act
    const answer = world.service().merge(caller, '10');

    // Assert
    await expect(answer).rejects.toMatchObject({ code: C.ORDER_NOT_EDITABLE });
    expect(world.log).toEqual(['lock:99:true', 'lock:910:true']);
  });

  it.each(['9', '10'])('touches neither order when %s is an exchange, whose credit no merge may move', async (id) => {
    // Arrange
    const { orderId } = id === '9' ? { orderId: '99' } : { orderId: '910' };
    world.editable.set(id, anEditableOrder({ id, orderId, isExchange: true }));

    // Act
    const answer = world.service().merge(caller, '10');

    // Assert
    await expect(answer).rejects.toMatchObject({ code: C.ORDER_NOT_EDITABLE });
    expect(world.log).toEqual(['lock:99:true', 'lock:910:true']);
  });

  it('refuses when the twin stopped being one under the locks, before releasing or cancelling anything', async () => {
    // Arrange: a sibling request cancels the twin while this one waits for its row lock.
    world.onLock = (orderId) => {
      if (orderId === '910') void world.orders.move(A, aPendingOrder('9', { orderId: '99' }), 'Cancelled', {});
    };

    // Act
    const answer = world.service().merge(caller, '10');

    // Assert
    await expect(answer).rejects.toMatchObject({ code: C.ORDER_MERGE_NOT_PENDING });
    expect(world.log).toEqual(['lock:99:true', 'lock:910:true']);
  });

  it('lets a changed total refuse the merge: the caller rolls the whole transaction back', async () => {
    // Arrange
    world.refuseEdit = new OrderTotalChangedError(PREVIEW);

    // Act
    const answer = world.service().merge(caller, '10');

    // Assert
    await expect(answer).rejects.toMatchObject({ code: C.ORDER_TOTAL_CHANGED });
    expect(world.log).not.toContain('activity');
  });
});
