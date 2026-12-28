import { StockRowLocks } from '@cod/plugin-order-intake';
import { requestContextOf } from '@cod/plugin-tenancy';
import { STOCK_ITEM_NAME_MAX } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockKit, stockSuite } from './stock-kit';

const suite = stockSuite(1014);
const kit = dispatchKit(suite);
const { a, b, inTransaction, setCounted, startItem, draftFor, record, stateOf } = stockKit(suite, kit);

describe('recording stock movements', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await startItem(a());
    await startItem(b());
  });

  it('writes the level, the journal row and one event together', async () => {
    const before = await stateOf(a());

    await inTransaction(a(), (scope) => record(scope, draftFor(a())));

    const after = await stateOf(a());
    const movement = after.journal.at(-1);
    expect(after.onHand).toBe(before.onHand + 4);
    expect(after.journal).toHaveLength(before.journal.length + 1);
    expect(after.events).toHaveLength(before.events.length + 1);
    expect(movement).toMatchObject({
      reason: 'received',
      bucket: 'shelf',
      quantity: 4,
      unitCost: 900,
      itemSku: 'KAF-1',
    });
    expect(after.events.at(-1)).toMatchObject({
      movementId: movement?.id,
      itemId: kit.variantId(),
      itemName: 'Kaftan',
      recordedAt: movement?.recordedAt.toISOString(),
    });
  });

  it('counts damaged units on the item, not on the shelf', async () => {
    const before = await stateOf(a());

    await inTransaction(a(), (scope) =>
      record(scope, draftFor(a(), { reason: 'damaged', bucket: 'damaged', quantity: 2 })),
    );

    const after = await stateOf(a());
    expect([after.onHand, after.damaged]).toEqual([before.onHand, (before.damaged ?? 0) + 2]);
  });

  it('leaves none of the three when the caller rolls back', async () => {
    const before = await stateOf(a());

    const rolledBack = inTransaction(a(), async (scope) => {
      await record(scope, draftFor(a()));
      throw new Error('the caller failed');
    });

    await expect(rolledBack).rejects.toThrow('the caller failed');
    expect(await stateOf(a())).toEqual(before);
  });

  it("refuses a movement of another business's variant and writes nothing", async () => {
    const before = [await stateOf(a()), await stateOf(b())];

    const foreign = inTransaction(b(), (scope) => record(scope, draftFor(a())));

    await expect(foreign).rejects.toMatchObject({ code: 'inventory.item-not-found' });
    expect([await stateOf(a()), await stateOf(b())]).toEqual(before);
  });

  it('writes nothing outside a transaction', async () => {
    const before = await stateOf(a());

    const loose = record(await kit.api().scopeOf(a()), draftFor(a()));

    await expect(loose).rejects.toMatchObject({ code: 'inventory.transaction-required' });
    expect(await stateOf(a())).toEqual(before);
  });

  it.each([
    ['order_dispatched', 'out'],
    ['dispatch_cancelled', 'in'],
  ] as const)('journals %s and leaves the level to Vendure', async (reason, direction) => {
    const before = await stateOf(a());

    await inTransaction(a(), (scope) => record(scope, draftFor(a(), { reason, direction })));

    const after = await stateOf(a());
    expect(after.onHand).toBe(before.onHand);
    expect(after.journal.at(-1)).toMatchObject({ reason, direction, quantity: 4 });
  });

  it('lets the shelf go below zero', async () => {
    const { onHand } = await stateOf(b());

    await inTransaction(b(), (scope) =>
      record(scope, draftFor(b(), { reason: 'return_restocked', direction: 'out', quantity: onHand + 2 })),
    );

    expect((await stateOf(b())).onHand).toBe(-2);
  });

  it('adds up two movements recorded at once', async () => {
    const before = await stateOf(a());
    const one = (quantity: number) =>
      inTransaction(a(), async (scope) => {
        const ctx = requestContextOf(scope);
        if (ctx === undefined) throw new Error('no context');
        await suite.app.get(StockRowLocks).lockForCounting(ctx, [kit.variantId()]);
        await record(scope, draftFor(a(), { quantity }));
      });

    await Promise.all([one(3), one(5)]);

    const after = await stateOf(a());
    expect(after.onHand).toBe(before.onHand + 8);
    expect(after.journal).toHaveLength(before.journal.length + 2);
  });

  it('keeps a long name whole in the journal and cuts it in the event', async () => {
    const name = 'K'.repeat(STOCK_ITEM_NAME_MAX + 50);
    const item = { ...draftFor(a()).item, name };

    await inTransaction(a(), (scope) => record(scope, draftFor(a(), { item })));

    const { journal, events } = await stateOf(a());
    expect(journal.at(-1)?.itemName).toBe(name);
    expect(events.at(-1)?.['itemName']).toBe(name.slice(0, STOCK_ITEM_NAME_MAX));
  });

  it('refuses a movement of a variant that is no longer counted, but journals goods that left', async () => {
    await setCounted(kit.variantId(), false);
    const before = await stateOf(a());

    const added = inTransaction(a(), (scope) => record(scope, draftFor(a())));
    await expect(added).rejects.toMatchObject({ code: 'inventory.item-not-found' });
    expect(await stateOf(a())).toEqual(before);

    await inTransaction(a(), (scope) => record(scope, draftFor(a(), { reason: 'order_dispatched', direction: 'out' })));
    const after = await stateOf(a());
    await setCounted(kit.variantId(), true);
    expect([after.onHand, after.journal.length]).toEqual([before.onHand, before.journal.length + 1]);
  });
});
