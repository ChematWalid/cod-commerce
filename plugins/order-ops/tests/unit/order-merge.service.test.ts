import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderTotalChangedError } from '../../domain/edit/errors';
import { anEditableOrder, anItem, aRecordedPack } from '../fakes/edit-fakes';
import { aPendingOrder } from '../fakes/in-memory-orders';
import { MergeWorld, PREVIEW } from '../fakes/merge-world';

const A = { businessId: toBusinessId('1') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };
const OLD = new Date('2026-12-01T10:00:00Z');
const NEW = new Date('2026-12-01T12:00:00Z');

describe('OrderMergeService (D4801–D4810)', () => {
  let world: MergeWorld;

  beforeEach(() => {
    world = new MergeWorld();
    world.plant(aPendingOrder('10', { orderId: '910', createdAt: NEW, orderNumber: '#10' }), {
      items: [anItem('7', 1, 2_500)],
      appliedOffers: [{ offerId: '601', amount: 300, code: 'EID' }],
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

  it('locks the products of the packs of both orders with them, and takes the packs of the merged one over', async () => {
    // Arrange
    const [red, blue] = ['31', '32'].map((variantId) => [{ variantId, quantity: 1 }]);
    if (red === undefined || blue === undefined) throw new Error('no contents');
    const packOf = (contents: typeof red) => ({
      items: [anItem('90', 1, 2_400, { contents })],
      recordedContents: [aRecordedPack(contents)],
    });
    world.plant(aPendingOrder('10', { orderId: '910', createdAt: NEW }), packOf(red));
    world.plant(aPendingOrder('9', { orderId: '99', createdAt: OLD }), packOf(blue));

    // Act
    await world.service().merge(caller, '10');

    // Assert
    expect(world.log.filter((step) => step.startsWith('lock-stock'))).toEqual(['lock-stock:1:31,32,90']);
    expect(world.edited[0]?.input.lines).toEqual([
      { variantId: '90', quantity: 1, contents: blue },
      { variantId: '90', quantity: 1, contents: red },
    ]);
    const taken = { items: [{ variantId: '90', contents: red }], recordedContents: [aRecordedPack(red)] };
    expect(world.merged).toMatchObject([taken, taken]);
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
