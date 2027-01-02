import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { collectionsKit, OPENING_DAY, refusalOf } from './collections-kit';
import { DELIVERED_BEFORE_DAY as OLD } from './held-orders-kit';

const kit = collectionsKit(970);
const { a, b, cashOf, collected, fee, made, newCarrier, opened, order, payoutStateOf, undoCollection } = kit;

describe('an opening balance once real money was recorded with its carrier (issue 847)', () => {
  it('is refused while a payout stands, taken once it was undone, and the payout is then recorded again with its day', async () => {
    const carrier = await newCarrier();
    await fee(a(), carrier, 500, '2026-11-10T10:00:00Z');
    const recent = await order(a(), carrier, 3_500);
    const payout = await collected(carrier);
    const old = await order(a(), carrier, 2_000, OLD);

    const refused = (await opened(carrier)).answer;
    const preview = await kit.previewCollection({
      ...{ deliveryAgentId: carrier, ...OPENING_DAY, heldKey: await kit.keyOf(carrier) },
    });
    expect([refusalOf(refused), refusalOf(preview)]).toEqual(Array(2).fill([409, C.OPENING_BALANCE_AFTER_MONEY]));
    expect(await Promise.all([recent, old].map(payoutStateOf))).toEqual(['paid', null]);

    await undoCollection(payout.id);
    expect((await opened(carrier)).answer.body).toMatchObject({ isOpeningBalance: true, charges: 500 });
    const again = await collected(carrier, { occurredAt: '2026-12-11T10:00:00Z' });
    expect(again).toMatchObject({ coveredAmount: 3_500, occurredAt: '2026-12-11T10:00:00.000Z' });
    expect(await cashOf(carrier)).toMatchObject({ balance: '0' });
  });

  it('is refused while a charge paid in cash stands', async () => {
    const carrier = await newCarrier();
    await fee(a(), carrier, 200, '2026-11-10T10:00:00Z');
    expect((await kit.payCharges(carrier, { walletId: await made(), amount: 200 })).status).toBe(201);
    await order(a(), carrier, 2_000, OLD);

    expect(refusalOf((await opened(carrier)).answer)).toEqual([409, C.OPENING_BALANCE_AFTER_MONEY]);
    expect(await cashOf(carrier)).toMatchObject({ held: '2000', lastCollection: null });
  });

  it('asks nothing of the money of another delivery company or business', async () => {
    const [carrier, paidCarrier] = [await newCarrier(), await newCarrier()];
    await order(a(), paidCarrier, 1_000);
    await collected(paidCarrier);
    await order(b(), await kit.makeCarrier(b().businessId), 700, OLD);
    await order(a(), carrier, 2_000, OLD);

    expect((await opened(carrier)).answer.status).toBe(201);
  });

  it('is refused though a correction dated before the day would otherwise be wiped out', async () => {
    const carrier = await newCarrier();
    const feeId = await fee(a(), carrier, 500, '2026-11-10T10:00:00Z');
    await order(a(), carrier, 3_500);
    await collected(carrier);
    expect((await kit.correctFee(carrier, feeId, { amount: 800, note: 'billed more' })).status).toBe(200);
    await order(a(), carrier, 2_000, OLD);

    expect(refusalOf((await opened(carrier)).answer)).toEqual([409, C.OPENING_BALANCE_AFTER_MONEY]);
    expect(await cashOf(carrier)).toMatchObject({ openCharges: '300' });
  });
});
