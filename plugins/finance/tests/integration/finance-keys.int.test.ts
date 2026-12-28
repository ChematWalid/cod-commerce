import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { A, B, financeKit, heldTransaction, untilWaiting } from './finance-kit';

const kit = financeKit(938);
const { keys, inTransaction, scopeOf } = kit;

describe('claiming a key', () => {
  it('claims a key once while another worker holds it, and answers the result of the first', async () => {
    const first = await heldTransaction(kit, A, async (tx) => {
      const claim = await keys().claim(tx, 'stock:1');
      await keys().settle(tx, 'stock:1', '501');
      return claim;
    });
    const second = inTransaction(A, (tx) => keys().claim(tx, 'stock:1'));
    await untilWaiting(kit);
    await first.commit();

    expect(first.result).toEqual({ isNew: true, resultId: null });
    expect(await second).toEqual({ isNew: false, resultId: '501' });
  });

  it('gives the key to the waiting worker when the first rolls back', async () => {
    const first = await heldTransaction(kit, A, (tx) => keys().claim(tx, 'stock:2'));
    const second = inTransaction(A, (tx) => keys().claim(tx, 'stock:2'));
    await untilWaiting(kit);
    await first.rollBack();

    expect(await second).toEqual({ isNew: true, resultId: null });
  });

  it('is new once inside one transaction', async () => {
    const claims = await inTransaction(A, async (tx) => [
      await keys().claim(tx, 'stock:3'),
      await keys().claim(tx, 'stock:3'),
    ]);

    expect(claims.map(({ isNew }) => isNew)).toEqual([true, false]);
  });

  it('refuses the same key with another body', async () => {
    await inTransaction(A, (tx) => keys().claim(tx, 'op:1', 'one body'));

    expect(await inTransaction(A, (tx) => keys().claim(tx, 'op:1', 'one body'))).toMatchObject({ isNew: false });
    await expect(inTransaction(A, (tx) => keys().claim(tx, 'op:1', 'another body'))).rejects.toMatchObject({
      code: C.IDEMPOTENCY_KEY_REUSED,
    });
  });

  it("neither waits for another business's claim of the same key nor sees it", async () => {
    const ofA = await heldTransaction(kit, A, (tx) => keys().claim(tx, 'stock:4'));

    const ofB = await inTransaction(B, (tx) => keys().claim(tx, 'stock:4'));
    await ofA.commit();

    expect([ofA.result.isNew, ofB.isNew]).toEqual([true, true]);
  });

  it('refuses a claim outside a transaction', async () => {
    await expect(keys().claim(await scopeOf(A), 'stock:5')).rejects.toMatchObject({
      code: 'finance.transaction-required',
    });
  });
});

describe('settling a key', () => {
  it("writes the result once, only on the business's own claimed key", async () => {
    await inTransaction(A, async (tx) => {
      await keys().claim(tx, 'stock:6');
      await keys().settle(tx, 'stock:6', '601');
    });

    for (const [business, key] of [
      [A, 'stock:6'],
      [B, 'stock:6'],
      [A, 'stock:never'],
    ] as const) {
      const settled = inTransaction(business, (tx) => keys().settle(tx, key, '602'));
      await expect(settled).rejects.toMatchObject({ code: 'finance.key-not-open' });
    }
    expect(await inTransaction(A, (tx) => keys().claim(tx, 'stock:6'))).toEqual({ isNew: false, resultId: '601' });
  });
});
