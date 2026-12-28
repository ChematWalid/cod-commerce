import { randomUUID } from 'node:crypto';
import { Logger, ProductVariantService, RequestContextService, TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { quoteHashOf } from '../../domain/intake-request';
import { StockRowLocks } from '../../infrastructure/vendure/stock-row-locks';
import { ValkeyReplayGuard } from '../../infrastructure/valkey-replay-guard';
import {
  accepted,
  aFirstOrderOffer,
  aQuotedDraft,
  codOrdersWhere,
  intakeSuite,
  type RestAnswer,
  sql,
  submit,
} from './order-intake-http-kit';
import { conflictLinesOf, deadlockedOnce, whileCountingStarts } from './deadlock-kit';
import { drainBucket, holdsOf, placedEventsOf, refillBucket } from './intake-holds-kit';
import { aTrackedVariant, aVariant } from './order-mechanics-kit';

// CI only (one local integration file per task, ADR 0018): the D3405 races on a real Postgres.
const suite = intakeSuite(975, 'test-order-intake-concurrency');
const LIST_PRICE = 2_900;
const HOT_SUBMITS = 25;
const BRIEF_SUBMITS = 50;
const held = {} as { hot: string; firstOnly: string };

const storeB = () => suite.fixtures.b.stores[0];
/** A distinct buyer phone per index, so no submit waits on another's phone lock. */
const phoneOf = (index: number): string => `0555${String(100_000 + index).padStart(6, '0')}`;
/** A distinct buyer address per index, so no submit shares another's (store, IP) intake bucket (D3444). */
const buyerIpOf = (index: number): string => `198.51.100.${String(index + 1)}`;
const numberOf = (track: string | null): number => Number((track ?? '').replace('#', ''));

/** `count` buyers, each with their own token, submitting the hot product in B at once. */
async function hotSubmits(count: number, offset: number): Promise<RestAnswer[]> {
  const drafts = await Promise.all(
    Array.from({ length: count }, (_, index) =>
      aQuotedDraft(suite.app, suite.fixtures.b, storeB(), { variantId: held.hot, phone: phoneOf(offset + index) }),
    ),
  );
  return Promise.all(
    drafts.map(({ draft }, index) => submit(suite.app, storeB().id, draft, buyerIpOf(offset + index))),
  );
}

const businessLast = async (businessId: string): Promise<number> =>
  Number(
    (
      await sql<{ last: string }>(
        suite.app,
        'SELECT last::text AS last FROM business_order_sequence WHERE "businessId" = $1',
        [businessId],
      )
    )[0]?.last ?? 0,
  );

beforeAll(async () => {
  held.hot = await aVariant(suite.app, storeB(), 'Hot kaftan', LIST_PRICE);
  held.firstOnly = await aVariant(suite.app, suite.fixtures.a.stores[0], 'First gandoura', LIST_PRICE);
  await aFirstOrderOffer(suite.app, suite.fixtures.a, suite.fixtures.a.stores[0], held.firstOnly);
});

describe('concurrent intakes (D3405, D3409)', () => {
  it('25 parallel submits on one hot product all succeed with gapless numbers', async () => {
    // Act
    const answers = await hotSubmits(HOT_SUBMITS, 0);

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual(Array<number>(HOT_SUBMITS).fill(201));
    const numbers = answers.map((answer) => numberOf(accepted(answer).track)).sort((x, y) => x - y);
    expect(numbers).toEqual(Array.from({ length: HOT_SUBMITS }, (_, index) => index + 1));
  });

  it('two parallel submits of one token create one order and one number', async () => {
    // Arrange
    const guard = suite.app.get(ValkeyReplayGuard);
    const peek = vi.spyOn(guard, 'peek').mockResolvedValue(null);
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.b, storeB(), { variantId: held.hot });
    const before = await businessLast(suite.fixtures.b.businessId);

    // Act
    const [first, second] = await Promise.all([
      submit(suite.app, storeB().id, draft),
      submit(suite.app, storeB().id, draft),
    ]).finally(() => {
      peek.mockRestore();
    });

    // Assert
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(accepted(first).id).toBe(accepted(second).id);
    expect(await codOrdersWhere(suite.app, '"quoteHash"', quoteHashOf(draft.quoteToken))).toBe(1);
    expect(await businessLast(suite.fixtures.b.businessId)).toBe(before + 1);
  });

  it("a duplicate the device bucket would hold answers its clean twin's one order with its number (D3450, #334)", async () => {
    // Arrange
    const guard = suite.app.get(ValkeyReplayGuard);
    const peek = vi.spyOn(guard, 'peek').mockResolvedValue(null);
    const deviceId = randomUUID();
    const bucket = `${storeB().id}:${deviceId}`;
    await drainBucket(suite.app, 'storefront-intake-device', bucket, 1);
    const spec = { variantId: held.hot, deviceId, phone: phoneOf(990) };
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.b, storeB(), spec);
    const quoteHash = quoteHashOf(draft.quoteToken);

    // Act: one copy takes the bucket's last token, the other is held RATE_LIMIT_DEVICE and races its twin
    const answers = await Promise.all([
      submit(suite.app, storeB().id, draft),
      submit(suite.app, storeB().id, draft),
    ]).finally(() => {
      peek.mockRestore();
    });
    const replay = await submit(suite.app, storeB().id, draft);
    await refillBucket(suite.app, 'storefront-intake-device', bucket);

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([201, 201]);
    expect(await codOrdersWhere(suite.app, '"quoteHash"', quoteHash)).toBe(1);
    expect(await holdsOf(suite.app, quoteHash)).toEqual([]);
    // #334: the held copy answers its twin's order too, never a `track: null` the buyer could see.
    const placed = answers.map(accepted);
    expect(placed.map((answer) => answer.track)).not.toContain(null);
    expect(new Set(placed.map((answer) => answer.id)).size).toBe(1);
    expect(replay.status).toBe(201);
    expect(accepted(replay)).toMatchObject({ id: placed[0]?.id, track: placed[0]?.track });
  });

  it('two parallel first orders of one phone give one first-order discount', async () => {
    // Arrange
    const store = suite.fixtures.a.stores[0];
    const spec = { variantId: held.firstOnly, phone: '0555999111' };
    const [one, two] = await Promise.all([
      aQuotedDraft(suite.app, suite.fixtures.a, store, { ...spec, deviceId: randomUUID() }),
      aQuotedDraft(suite.app, suite.fixtures.a, store, { ...spec, deviceId: randomUUID() }),
    ]);

    // Act
    const answers = await Promise.all([one, two].map((quoted) => submit(suite.app, store.id, quoted.draft)));

    // Assert
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
    const refused = answers.find((answer) => answer.status === 409);
    expect(refused?.body).toMatchObject({ code: 'QUOTE_MISMATCH', quote: { applied: [] } });
  });

  it('50 parallel submits give 50 distinct gapless numbers', async () => {
    // Arrange
    const before = await businessLast(suite.fixtures.b.businessId);

    // Act
    const answers = await hotSubmits(BRIEF_SUBMITS, HOT_SUBMITS);

    // Assert
    const numbers = answers.map((answer) => numberOf(accepted(answer).track)).sort((x, y) => x - y);
    expect(numbers).toEqual(Array.from({ length: BRIEF_SUBMITS }, (_, index) => before + index + 1));
  });
});

describe('a checkout Postgres aborts on a deadlock (#607, D5118)', () => {
  it('places exactly one order, with one number and one order.placed event', async () => {
    // Arrange
    const [business, store] = [suite.fixtures.a, suite.fixtures.a.stores[1]];
    const stock = { listPrice: LIST_PRICE, stockOnHand: 10 };
    const variantId = await aTrackedVariant(suite.app, store, 'Contested caftan', stock);
    await aFirstOrderOffer(suite.app, business, store, variantId);
    const [offer] = await sql<{ id: string }>(
      suite.app,
      'SELECT id::text AS id FROM offers_offer WHERE "storeId" = $1',
      [store.id],
    );
    const { draft } = await aQuotedDraft(suite.app, business, store, { variantId, phone: '0555999222' });
    const before = {
      last: await businessLast(business.businessId),
      events: await placedEventsOf(suite.app, business.businessId),
    };
    const warn = vi.spyOn(Logger, 'warn');

    // Act
    const answer = await deadlockedOnce(suite.app, { offerId: offer?.id ?? '', variantId }, () =>
      submit(suite.app, store.id, draft),
    );

    // Assert
    expect(answer.status).toBe(201);
    expect(numberOf(accepted(answer).track)).toBe(before.last + 1);
    expect(await codOrdersWhere(suite.app, '"quoteHash"', quoteHashOf(draft.quoteToken))).toBe(1);
    expect(await businessLast(business.businessId)).toBe(before.last + 1);
    expect(await placedEventsOf(suite.app, business.businessId)).toBe(before.events + 1);
    expect(
      await sql(
        suite.app,
        'SELECT "stockAllocated" AS n FROM stock_level WHERE "productVariantId" = $1 AND "stockAllocated" > 0',
        [variantId],
      ),
    ).toEqual([{ n: 1 }]);
    expect(conflictLinesOf(warn)).toEqual([
      { event: 'order_db_conflict', flow: 'checkout', outcome: 'retried', code: '40P01' },
    ]);
    warn.mockRestore();
  });
});

describe('a checkout that meets the start of counting (D6102)', () => {
  const store = () => suite.fixtures.a.stores[1];
  const anUncountedVariant = (name: string) => aVariant(suite.app, store(), name, LIST_PRICE);
  const checkoutOf = async (variantId: string, phone: string) => {
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, store(), { variantId, phone });
    return () => submit(suite.app, store().id, draft);
  };
  const levelOf = (variantId: string) =>
    sql(
      suite.app,
      'SELECT "stockOnHand" AS "onHand", "stockAllocated" AS allocated FROM stock_level WHERE "productVariantId" = $1',
      [variantId],
    );

  it('waits for the count, then is refused when nothing is left', async () => {
    const variantId = await anUncountedVariant('Counted to none');
    const checkout = await checkoutOf(variantId, '0555999331');

    const answer = await whileCountingStarts(suite.app, { variantId, onHand: 0 }, checkout);

    expect(answer).toMatchObject({ status: 409, body: { code: 'QUOTE_MISMATCH' } });
    expect(await levelOf(variantId)).toEqual([{ onHand: 0, allocated: 0 }]);
  });

  it('places both of two checkouts that waited for the same count, each holding its unit', async () => {
    const variantId = await anUncountedVariant('Counted to five');
    const checkouts = [await checkoutOf(variantId, '0555999332'), await checkoutOf(variantId, '0555999333')];

    const answers = await whileCountingStarts(suite.app, { variantId, onHand: 5, waitingSessions: 2 }, () =>
      Promise.all(checkouts.map((checkout) => checkout())),
    );

    expect(answers.map(({ status }) => status)).toEqual([201, 201]);
    expect(await levelOf(variantId)).toEqual([{ onHand: 5, allocated: 2 }]);
  });

  it('never deadlocks two orders that both share the row when counting has started', async () => {
    const variantId = await anUncountedVariant('Shared by two');
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });
    const variants = suite.app.get(ProductVariantService);
    const saleableOf = variants.getSaleableStockLevel.bind(variants);
    let sharing = 0;
    let bothShare = (): void => undefined;
    const untilBothShare = new Promise<void>((resolve) => (bothShare = resolve));
    const spy = vi.spyOn(variants, 'getSaleableStockLevel').mockImplementation(async (...asked) => {
      const tracking: string = asked[1].trackInventory;
      if (tracking === 'TRUE') {
        sharing += 1;
        if (sharing === 2) bothShare();
        await untilBothShare;
      }
      return saleableOf(...asked);
    });
    const lockAsOrder = () =>
      suite.app
        .get(TransactionalConnection)
        .withTransaction(ctx, (tx) => suite.app.get(StockRowLocks).lockForOrder(tx, [variantId]));

    const locked = await whileCountingStarts(suite.app, { variantId, onHand: 5, waitingSessions: 2 }, () =>
      Promise.allSettled([lockAsOrder(), lockAsOrder()]),
    ).finally(() => {
      spy.mockRestore();
    });

    expect(sharing).toBe(2);
    expect(locked.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
  });
});
