import { randomUUID } from 'node:crypto';
import { type PublicOrderDraftInput, toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HoldReview } from '../../application/hold-review';
import { quoteHashOf } from '../../domain/intake-request';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { SPAM_GATE, type SpamGate } from '../../domain/spam-gate';
import { aTurnstileToken, challengeStub, holdsOf, passingAnswerFor } from './intake-holds-kit';
import { failIntakeTransactions, rawValkey, replaySpool, resetSpool, spoolOf } from './intake-spool-kit';
import { betweenPricingAndPlacing } from './late-change-kit';
import {
  accepted,
  aFirstOrderOffer,
  aQuotedDraft,
  intakeSuite,
  publicQuoteOf,
  quoteOf,
  sql,
  submit,
} from './order-intake-http-kit';
import { aTrackedVariant } from './order-mechanics-kit';
import { packGoodsKit, packLine } from './pack-goods-kit';

const APP_ENV = 'test-removed-while-placed';
const challenge = challengeStub();
const suite = intakeSuite(440, APP_ENV, { challenge: challenge.options });
const goods = packGoodsKit(suite);
const redis = rawValkey();

const store = (): StoreFixture => suite.fixtures.a.stores[0];
const send = (draft: PublicOrderDraftInput) => submit(suite.app, store().id, draft);

const WRITTEN_SQL = `
  SELECT (SELECT count(*) FROM cod_order)::int AS orders,
    (SELECT count(*) FROM "order")::int AS "vendureOrders",
    (SELECT count(*) FROM order_line)::int AS lines,
    (SELECT count(*) FROM customer)::int AS customers,
    (SELECT count(*) FROM stock_movement WHERE type = 'ALLOCATION')::int AS allocations,
    (SELECT COALESCE(sum("stockAllocated"), 0) FROM stock_level)::int AS allocated,
    (SELECT COALESCE(sum("usageCount"), 0) FROM offers_offer)::int AS "offerUses",
    (SELECT COALESCE(sum(last), 0) FROM business_order_sequence)::int AS "lastNumber",
    (SELECT COALESCE(sum("count"), 0) FROM order_counter)::int AS counted,
    (SELECT count(*) FROM outbox_event WHERE topic LIKE 'order.%')::int AS events`;
const written = async () => (await sql<Record<string, number>>(suite.app, WRITTEN_SQL))[0];

const removing = (variantId: string) => () =>
  sql(suite.app, 'UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [variantId]);
const removedWhilePlacing = (variantId: string): void => {
  betweenPricingAndPlacing(suite.app, removing(variantId));
};

const aSizeWithAnOffer = async (name: string): Promise<string> => {
  const variantId = await aTrackedVariant(suite.app, store(), name, { listPrice: 2_000, stockOnHand: 5 });
  await aFirstOrderOffer(suite.app, suite.fixtures.a, store(), variantId);
  return variantId;
};
const quotedDraft = async (variantId: string, phone: string): Promise<PublicOrderDraftInput> => {
  const extra = { turnstileToken: aTurnstileToken() };
  const spec = { variantId, phone, deviceId: randomUUID(), extra };
  return (await aQuotedDraft(suite.app, suite.fixtures.a, store(), spec)).draft;
};

beforeEach(async () => {
  challenge.stub().answerWith(passingAnswerFor(store().id));
  await resetSpool(redis, APP_ENV);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetSpool(redis, APP_ENV);
  redis.disconnect();
});

describe('an option removed while its order is placed', () => {
  it('is refused to the buyer with its name, and leaves nothing behind', async () => {
    const variantId = await aSizeWithAnOffer('Checkout size');
    const draft = await quotedDraft(variantId, '0555440001');
    const before = await written();
    removedWhilePlacing(variantId);

    const answer = await send(draft);

    expect(answer.status).toBe(409);
    expect(quoteOf(answer)).toMatchObject({
      ...{ available: false, quoteToken: null },
      lineProblems: [{ variantId, reason: 'not-available' }],
    });
    expect(await written()).toEqual(before);
  });

  it('is refused inside a pack too, naming the pack', async () => {
    const { pack, red, cap } = await goods.aShirtAndCap(store(), 'Checkout pack');
    const draft = await quotedDraft(red, '0555440002');
    const orderItems = [packLine(pack, [red, cap])];
    const { quoteToken } = await publicQuoteOf(suite.app, suite.fixtures.a, store(), { ...draft, orderItems });
    const before = await written();
    removedWhilePlacing(red);

    const answer = await send({ ...draft, orderItems, quoteToken: quoteToken ?? '' });

    expect(answer.status).toBe(409);
    expect(quoteOf(answer)).toMatchObject({ available: false, quoteToken: null, lineProblems: [{ variantId: pack }] });
    expect(await written()).toEqual(before);
  });

  it('keeps an order released from the spam hold where staff see it, with the reason', async () => {
    const variantId = await aSizeWithAnOffer('Held size');
    vi.spyOn(suite.app.get<SpamGate>(SPAM_GATE), 'evaluate').mockResolvedValueOnce({
      verdict: 'hold',
      reasons: [{ code: 'JUNK_PHONE', params: { distinctDigits: 1 } }],
      device: null,
    });
    const draft = await quotedDraft(variantId, '0555440003');
    const held = accepted(await send(draft));
    const before = await written();
    removedWhilePlacing(variantId);

    const ctx = asOperationContext(await suite.app.get(RequestContextService).create({ apiType: 'admin' }));
    const reach = { businessId: toBusinessId(suite.fixtures.a.businessId), storeIds: [toStoreId(store().id)] };
    const release = await suite.app.get(HoldReview).release(ctx, reach, held.id);

    expect(held.track).toBeNull();
    expect(release).toEqual({ kind: 'unavailable', reason: 'cart_unavailable' });
    expect(await holdsOf(suite.app, quoteHashOf(draft.quoteToken))).toHaveLength(1);
    expect(await written()).toEqual(before);
  });

  it('holds a spooled order for staff once, and never tries it again', async () => {
    const variantId = await aSizeWithAnOffer('Spooled size');
    const draft = await quotedDraft(variantId, '0555440004');
    const restore = failIntakeTransactions(suite.app);
    const answer = await send(draft).finally(restore);
    const before = await written();
    removedWhilePlacing(variantId);

    const reports = [await replaySpool(suite.app), await replaySpool(suite.app)];

    expect(answer.status).toBe(202);
    expect(reports.map(({ held, kept, dead }) => [held, kept, dead])).toEqual([
      [1, 0, 0],
      [0, 0, 0],
    ]);
    expect(await spoolOf(suite.app).length()).toBe(0);
    const holds = await holdsOf(suite.app, quoteHashOf(draft.quoteToken));
    expect(holds.map(({ reasons }) => reasons)).toEqual([['SPOOL_REFUSED']]);
    expect(await written()).toEqual(before);
  });
});
