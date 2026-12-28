import type { StoreFixture } from '@cod/testing';
import { Logger, TransactionalConnection } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conflictLinesOf, untilSessionsWaitOnALock } from './deadlock-kit';
import { accepted, intakeSuite, type RestAnswer } from './order-intake-http-kit';
import { aTrackedVariant } from './order-mechanics-kit';
import { packGoodsKit, packLine } from './pack-goods-kit';

const suite = intakeSuite(921, 'test-order-pack-races');
const kit = packGoodsKit(suite);
const store = (): StoreFixture => suite.fixtures.a.stores[0];
const PHONES = ['0555888001', '0555888002'] as const;

/** Runs `checkouts` in turn into the stock lock of `variantId`, held by another session until all of them wait. */
async function whileStockIsHeld(
  variantId: string,
  checkouts: readonly (() => Promise<RestAnswer>)[],
): Promise<RestAnswer[]> {
  const holder = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
  await holder.connect();
  await holder.startTransaction();
  try {
    await holder.query('SELECT id FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE', [variantId]);
    const running: Promise<RestAnswer>[] = [];
    for (const checkout of checkouts) {
      running.push(checkout());
      await untilSessionsWaitOnALock(suite.app, 'stock_level', running.length);
    }
    await holder.commitTransaction();
    return await Promise.all(running);
  } finally {
    if (holder.isTransactionActive) await holder.rollbackTransaction();
    await holder.release();
  }
}

describe('two orders for the same shirts at once', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['alone', 0],
    ['in a pack', 1],
  ])('the last shirt, alone and in a pack, gives exactly one order, %s first', async (name, first) => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn');
    const { pack, red, cap } = await kit.aShirtAndCap(store(), `Last ${name}`, 1);
    const carts = [[{ variantId: red, quantity: 1 }], [packLine(pack, [red, cap])]];
    const drafts = [
      await kit.quoted(store(), carts[first] ?? [], PHONES[0]),
      await kit.quoted(store(), carts[1 - first] ?? [], PHONES[1]),
    ];

    // Act
    const answers = await whileStockIsHeld(
      red,
      drafts.map((draft) => () => kit.submitted(store(), draft)),
    );

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([201, 409]);
    expect(await kit.stockOf(red)).toEqual({ onHand: 1, allocated: 1 });
    expect(conflictLinesOf(warn)).toEqual([]);
    const [placed] = answers;
    if (placed === undefined) throw new Error('no answer');
    await kit.expectStockMatchesUnits(accepted(placed).id);
  });

  it('two packs that name the same two products in opposite order are both placed, with no deadlock', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn');
    const stock = { listPrice: 1_000, stockOnHand: 2 };
    const lower = await aTrackedVariant(suite.app, store(), 'Opposite lower', stock);
    const higher = await aTrackedVariant(suite.app, store(), 'Opposite higher', stock);
    const placeOf = (variantId: string) => ({ variantIds: [variantId], quantity: 1 });
    const upward = await kit.packOf(store(), 'Upward', [placeOf(lower), placeOf(higher)]);
    const downward = await kit.packOf(store(), 'Downward', [placeOf(higher), placeOf(lower)]);
    const drafts = [
      await kit.quoted(store(), [packLine(downward, [higher, lower])], PHONES[0]),
      await kit.quoted(store(), [packLine(upward, [lower, higher])], PHONES[1]),
    ];

    // Act
    const answers = await whileStockIsHeld(
      lower,
      drafts.map((draft) => () => kit.submitted(store(), draft)),
    );

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([201, 201]);
    expect(conflictLinesOf(warn)).toEqual([]);
    for (const answer of answers) await kit.expectStockMatchesUnits(accepted(answer).id);
  });
});
