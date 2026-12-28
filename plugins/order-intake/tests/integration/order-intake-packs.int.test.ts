import { randomUUID } from 'node:crypto';
import { type HoldReviewScope, type PublicOrderDraftInput, toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HoldReview } from '../../application/hold-review';
import { quoteHashOf } from '../../domain/intake-request';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { SPAM_GATE, type SpamGate } from '../../domain/spam-gate';
import { aTurnstileToken, challengeStub, passingAnswerFor } from './intake-holds-kit';
import { failIntakeTransactions, ordersOfHashes, rawValkey, replaySpool, resetSpool } from './intake-spool-kit';
import {
  accepted,
  aDraftOf,
  codOrdersWhere,
  intakeSuite,
  publicQuoteOf,
  quoteOf,
  sql,
  submit,
} from './order-intake-http-kit';
import { packGoodsKit } from './pack-goods-kit';
import { aPackOfShirts, packLines, type PackOfShirts } from './packs-kit';

const APP_ENV = 'test-order-intake-packs';
const challenge = challengeStub();
const suite = intakeSuite(937, APP_ENV, { challenge: challenge.options });
const goods = packGoodsKit(suite);
const redis = rawValkey();

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const ordersInA = (): Promise<number> => codOrdersWhere(suite.app, '"businessId"', suite.fixtures.a.businessId);

const draftOf = (pack: string, ...picked: readonly string[]): PublicOrderDraftInput =>
  aDraftOf({
    variantId: pack,
    deviceId: randomUUID(),
    extra: { orderItems: packLines(pack, ...picked), turnstileToken: aTurnstileToken() },
  });

const quotedDraftOf = async (pack: string, picked: string): Promise<PublicOrderDraftInput> => {
  const draft = draftOf(pack, picked);
  const { quoteToken } = await publicQuoteOf(suite.app, suite.fixtures.a, storeA(), draft);
  if (quoteToken === null) throw new Error('the pack got no token');
  return { ...draft, quoteToken };
};

const expectRecorded = async (quoteToken: string, picked: string): Promise<void> => {
  const [order] = await sql<{ id: string }>(suite.app, 'SELECT id::text AS id FROM cod_order WHERE "quoteHash" = $1', [
    quoteHashOf(quoteToken),
  ]);
  const id = order?.id ?? '';
  expect((await goods.itemsOf(id)).map(({ components }) => components)).toMatchObject([
    [{ variantId: picked, quantity: 1, listPrice: 2_000, shareTotal: 2_400 }],
  ]);
  await goods.expectStockMatchesUnits(id);
};

const onlyAllow = ({ pack }: PackOfShirts, variantId: string): Promise<unknown> =>
  sql(suite.app, 'UPDATE catalog_pack_option SET "variantId" = $1 WHERE "packVariantId" = $2', [variantId, pack]);

beforeEach(async () => {
  challenge.stub().answerWith(passingAnswerFor(storeA().id));
  await resetSpool(redis, APP_ENV);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetSpool(redis, APP_ENV);
  redis.disconnect();
});

describe('POST /store/orders for packs', () => {
  it('places a pack with what the buyer picked at the price of the token', async () => {
    // Arrange
    const { pack, red } = await aPackOfShirts(suite, storeA(), 'Placed');

    // Act
    const answer = await submit(suite.app, storeA().id, await quotedDraftOf(pack, red));

    // Assert
    expect(answer.status).toBe(201);
    expect(accepted(answer).orderItems).toEqual([expect.objectContaining({ unitPrice: 2_400 })]);
  });

  it('a token of a red pack is refused for a blue one', async () => {
    // Arrange
    const { pack, red, blue } = await aPackOfShirts(suite, storeA(), 'Swapped');
    const draft = await quotedDraftOf(pack, red);
    const before = await ordersInA();

    // Act
    const answer = await submit(suite.app, storeA().id, { ...draft, orderItems: packLines(pack, blue) });

    // Assert
    expect(answer.status).toBe(409);
    expect(await ordersInA()).toBe(before);
  });

  it.each(['first', 'last'])('the same pack twice, the allowed one %s, is refused and says why', async (place) => {
    // Arrange
    const { pack, red, other } = await aPackOfShirts(suite, storeA(), `Twice ${place}`);
    const draft = await quotedDraftOf(pack, red);
    const orderItems = packLines(pack, ...(place === 'first' ? [red, other] : [other, red]));

    // Act
    const answer = await submit(suite.app, storeA().id, { ...draft, orderItems });

    // Assert
    expect(answer.status).toBe(409);
    expect(quoteOf(answer)).toMatchObject({
      quoteToken: null,
      lineProblems: [{ variantId: pack, reason: 'pack-changed', line: place === 'first' ? 1 : 0 }],
    });
  });

  it('a pack changed since the quote answers 409 with a fresh quote that says so', async () => {
    // Arrange
    const shirts = await aPackOfShirts(suite, storeA(), 'Changed');
    const draft = await quotedDraftOf(shirts.pack, shirts.red);
    await onlyAllow(shirts, shirts.blue);

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer.status).toBe(409);
    expect(quoteOf(answer).lineProblems).toEqual([{ variantId: shirts.pack, reason: 'pack-changed', line: 0 }]);
  });

  it('places a spooled pack with what its buyer picked', async () => {
    // Arrange
    const { pack, blue } = await aPackOfShirts(suite, storeA(), 'Spooled');
    const draft = await quotedDraftOf(pack, blue);
    const restore = failIntakeTransactions(suite.app);
    const answer = await submit(suite.app, storeA().id, draft).finally(restore);

    // Act
    const report = await replaySpool(suite.app);

    // Assert
    expect(answer.status).toBe(202);
    expect(report).toMatchObject({ replayed: 1, refused: 0, dead: 0 });
    expect(await ordersOfHashes(suite.app, [quoteHashOf(draft.quoteToken)])).toBe(1);
    await expectRecorded(draft.quoteToken, blue);
  });
});

describe('a held pack', () => {
  const allOfA = (): HoldReviewScope => ({
    businessId: toBusinessId(suite.fixtures.a.businessId),
    storeIds: suite.fixtures.a.stores.map((store) => toStoreId(store.id)),
  });
  const adminCtx = async () =>
    asOperationContext(await suite.app.get(RequestContextService).create({ apiType: 'admin' }));

  const heldOf = async (draft: PublicOrderDraftInput): Promise<string> => {
    vi.spyOn(suite.app.get<SpamGate>(SPAM_GATE), 'evaluate').mockResolvedValueOnce({
      verdict: 'hold',
      reasons: [{ code: 'JUNK_PHONE', params: { distinctDigits: 1 } }],
      device: null,
    });
    const answer = accepted(await submit(suite.app, storeA().id, draft));
    if (answer.track !== null) throw new Error('the submit was not held');
    return answer.id;
  };

  it('keeps what its buyer picked, and is released with it', async () => {
    // Arrange
    const { pack, blue } = await aPackOfShirts(suite, storeA(), 'Held');
    const draft = await quotedDraftOf(pack, blue);
    const id = await heldOf(draft);
    const found = await suite.app.get(HoldReview).find(await adminCtx(), allOfA(), id);

    // Act
    const result = await suite.app.get(HoldReview).release(await adminCtx(), allOfA(), id);

    // Assert
    expect(found?.draft.orderItems).toEqual(packLines(pack, blue));
    expect(result.kind).toBe('released');
    await expectRecorded(draft.quoteToken, blue);
  });

  it('is released with what its buyer picked when the pack changed since', async () => {
    // Arrange
    const shirts = await aPackOfShirts(suite, storeA(), 'Held and changed');
    const draft = await quotedDraftOf(shirts.pack, shirts.blue);
    const id = await heldOf(draft);
    await onlyAllow(shirts, shirts.red);

    // Act
    const result = await suite.app.get(HoldReview).release(await adminCtx(), allOfA(), id);

    // Assert
    expect(result.kind).toBe('released');
    await expectRecorded(draft.quoteToken, shirts.blue);
  });

  it.each([
    [
      'another colour can still fill the pack',
      'pack_changed',
      'UPDATE product_variant SET enabled = false WHERE id = $1',
    ],
    [
      'nothing can fill the pack',
      'cart_unavailable',
      'UPDATE product SET enabled = false WHERE id = (SELECT "productId" FROM product_variant WHERE id = $1)',
    ],
  ])('stays held, without an error, when what its buyer picked is off sale and %s', async (what, reason, takeOff) => {
    // Arrange
    const shirts = await aPackOfShirts(suite, storeA(), `Held, ${what}`);
    const id = await heldOf(await quotedDraftOf(shirts.pack, shirts.blue));
    await sql(suite.app, takeOff, [shirts.blue]);

    // Act
    const result = await suite.app.get(HoldReview).release(await adminCtx(), allOfA(), id);

    // Assert
    expect(result).toEqual({ kind: 'unavailable', reason });
    expect(await sql(suite.app, 'SELECT id FROM intake_hold WHERE id = $1', [id])).toHaveLength(1);
  });
});
