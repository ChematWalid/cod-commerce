import { asOperationContext as asOffersContext, OfferAdminService } from '@cod/plugin-offers';
import { StockRowLocks } from '@cod/plugin-order-intake';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { type RequestContext, TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  COUNTING_QUEUE,
  ORDER_QUEUE,
  untilOneWaitsOnALock,
} from '../../../order-intake/tests/integration/deadlock-kit';
import { accepted, aQuotedDraft, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant, aVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';

const suite = orderActionsSuite(960, 'test-order-merge-locks', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);

describe('a merge and a count of several variants of both orders', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  let giftOfKept: string;
  let inBoth: string;
  let onlyInMerged: string;
  let offerId: string;

  beforeAll(async () => {
    giftOfKept = await aVariant(suite.app, store(), 'Free once the orders are merged', 900);
    inBoth = await aTrackedVariant(suite.app, store(), 'In both orders', { listPrice: 900, stockOnHand: 50 });
    onlyInMerged = await aVariant(suite.app, store(), 'Only in the merged order', 900);
    const scope = { businessId: toBusinessId(a().businessId), storeId: toStoreId(store().id) };
    const ctx = asOffersContext(await storeContext(suite.app, store(), 'admin'));
    const offers = suite.app.get(OfferAdminService);
    const { id } = await offers.createDraft(ctx, scope, {
      kind: 'bxgy',
      title: 'Two bought, the other free',
      config: { appliesTo: 'targets', buyQuantity: 2, getQuantity: 1, getFrom: 'targets', gift: { mode: 'free' } },
      targets: [
        { role: 'buy', refType: 'variant', refId: inBoth },
        { role: 'get', refType: 'variant', refId: giftOfKept },
      ],
    });
    await offers.publish(ctx, scope, id);
    offerId = id;
  });

  const placeWith = async (phone: string, otherVariantId: string): Promise<string> => {
    const { draft } = await aQuotedDraft(suite.app, a(), store(), { variantId: inBoth, quantity: 1, phone });
    const answer = await submit(suite.app, store().id, draft);
    expect(answer.status).toBe(201);
    const { id } = accepted(answer);
    await kit.http().asOwner(a());
    const lines = [inBoth, otherVariantId].map((variantId) => ({ variantId, quantity: 1 }));
    const edited = await kit.editAtPreview(id, await kit.bodyOf(id, lines));
    expect(edited.answer.status).toBe(200);
    return id;
  };

  const twinsOf = async (phone: string) => ({
    kept: await placeWith(phone, giftOfKept),
    merged: await placeWith(phone, onlyInMerged),
  });

  const giftsOf = async (codOrderId: string) => {
    const { orderId } = await kit.rowOf(codOrderId);
    const lines = await kit.keyedLinesOf(String(orderId));
    return lines.filter(({ gift }) => gift !== null).map(({ variantId, gift }) => [variantId, gift]);
  };

  const merge = (codOrderId: string) => kit.http().rest('POST', `/orders/${codOrderId}/merge`);

  const counting = async (work: (ctx: RequestContext) => Promise<void>): Promise<void> => {
    const caller = await dispatch.ownerContext(a());
    await suite.app.get(TransactionalConnection).withTransaction(caller, work);
  };
  const lockForCounting = (ctx: RequestContext, variantIds: readonly string[]) =>
    suite.app.get(StockRowLocks).lockForCounting(ctx, variantIds);

  it('both finish when the count came first: the merge holds no stock while it waits', async () => {
    const { kept, merged } = await twinsOf('0555710001');
    let merging: ReturnType<typeof merge> | undefined;

    await counting(async (ctx) => {
      await lockForCounting(ctx, [giftOfKept]);
      merging = merge(merged);
      await untilOneWaitsOnALock(suite.app, ORDER_QUEUE);
      await lockForCounting(ctx, [inBoth, onlyInMerged]);
    });
    const answer = await merging;

    expect(answer?.status).toBe(200);
    expect(await kit.rowOf(kept)).toMatchObject({ status: 'Pending', itemCount: 4 });
    expect(await giftsOf(kept)).toEqual([[giftOfKept, offerId]]);
    expect(await kit.rowOf(merged)).toMatchObject({ status: 'Cancelled' });
  });

  it('both finish when the merge came first: the count waits for all of it', async () => {
    const { kept, merged } = await twinsOf('0555710002');
    const finished: string[] = [];
    let both: Promise<unknown> = Promise.resolve();

    await counting(async (ctx) => {
      await lockForCounting(ctx, [onlyInMerged]);
      const merging = merge(merged).then(({ status }) => finished.push(`merge ${String(status)}`));
      await untilOneWaitsOnALock(suite.app, ORDER_QUEUE);
      const secondCount = counting(async (second) => {
        await lockForCounting(second, [onlyInMerged, inBoth, giftOfKept]);
        const { status } = await kit.rowOf(merged);
        finished.push(`count sees ${String(status)}`);
      });
      await untilOneWaitsOnALock(suite.app, COUNTING_QUEUE);
      both = Promise.all([merging, secondCount]);
    });
    await both;

    expect(finished).toContain('merge 200');
    expect(finished).toContain('count sees Cancelled');
    expect(await kit.rowOf(kept)).toMatchObject({ status: 'Pending', itemCount: 4 });
    expect(await giftsOf(kept)).toEqual([[giftOfKept, offerId]]);
  });
});
