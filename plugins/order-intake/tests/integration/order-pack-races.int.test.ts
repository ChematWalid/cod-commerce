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
    const rowsBefore = await kit.componentCount();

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
    const { id } = accepted(placed);
    const ofPlaced = (await kit.itemsOf(id)).flatMap(({ components }) => components);
    expect(ofPlaced).toHaveLength(first === 1 ? 2 : 0);
    expect((await kit.componentCount()) - rowsBefore).toBe(ofPlaced.length);
    await kit.expectStockMatchesUnits(id);
  });

  it('each product alone beside a pack of the other, in two carts, is placed twice with no deadlock', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn');
    const stock = { listPrice: 1_000, stockOnHand: 2 };
    const lower = await aTrackedVariant(suite.app, store(), 'Opposite lower', stock);
    const higher = await aTrackedVariant(suite.app, store(), 'Opposite higher', stock);
    const packHolding = (variantId: string, name: string) =>
      kit.packOf(store(), name, [{ variantIds: [variantId], quantity: 1 }]);
    const ofLower = await packHolding(lower, 'Of the lower');
    const ofHigher = await packHolding(higher, 'Of the higher');
    const aloneBeside = (variantId: string, pack: string, packed: string) => [
      { variantId, quantity: 1 },
      packLine(pack, [packed]),
    ];
    const drafts = [
      await kit.quoted(store(), aloneBeside(lower, ofHigher, higher), PHONES[0]),
      await kit.quoted(store(), aloneBeside(higher, ofLower, lower), PHONES[1]),
    ];

    // Act
    const answers = await whileStockIsHeld(
      lower,
      drafts.map((draft) => () => kit.submitted(store(), draft)),
    );

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([201, 201]);
    expect(conflictLinesOf(warn)).toEqual([]);
    const [firstPlaced] = answers;
    if (firstPlaced === undefined) throw new Error('no answer');
    const inWriteOrder = [...(await kit.vendureLinesOf(accepted(firstPlaced).id))].sort((a, b) => a.id - b.id);
    expect(inWriteOrder.map(({ variantId }) => variantId)).toEqual([lower, ofHigher, higher]);
    for (const answer of answers) await kit.expectStockMatchesUnits(accepted(answer).id);
  });
});
