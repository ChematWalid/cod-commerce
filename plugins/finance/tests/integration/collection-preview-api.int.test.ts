import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { collectionsKit, refusalOf } from './collections-kit';
import { DELIVERED } from './held-orders-kit';

const kit = collectionsKit(973);
const { a, cashOf, fee, keyOf, newCarrier, order, payoutStateOf, previewCollection } = kit;

describe('what a payout would save', () => {
  it('works a payout out without saving anything', async () => {
    const carrier = await newCarrier();
    const [left] = [await order(a(), carrier, 2_000), await order(a(), carrier, 3_000)];
    await fee(a(), carrier, 200);
    const asked = { deliveryAgentId: carrier, heldKey: await keyOf(carrier), leaveOutOrderIds: [left], amount: 2_500 };

    const answer = await previewCollection(asked);

    expect([answer.status, answer.body]).toEqual([
      200,
      {
        ...{ orderCount: 1, coveredAmount: 3_000, charges: 200, expectedAmount: 2_800, receivedAmount: 2_500 },
        ...{ difference: -300, unpaidAmount: 0, unexplained: -300 },
        ...{ needsNote: false, isAllowed: true },
      },
    ]);
    expect(await payoutStateOf(left)).toBeNull();
    expect(await cashOf(carrier)).toMatchObject({ held: '5000', openCharges: '200', lastCollection: null });
  });

  it('works a payout and an opening balance out without a write, also for an order whose end has no id yet', async () => {
    const carrier = await newCarrier();
    await order(a(), carrier, 2_000, DELIVERED.replace('"endId" = 1', '"endId" = NULL'));
    const left = await order(a(), carrier, 3_000);
    const draft = { deliveryAgentId: carrier, heldKey: await keyOf(carrier), leaveOutOrderIds: [left] };
    const written = await kit.writtenIn(a());

    const payout = await previewCollection(draft);
    const opening = await previewCollection({ ...draft, deliveredBefore: '2026-12-20' });
    const changed = await previewCollection({ ...draft, heldKey: 'read-before' });

    const settled = { orderCount: 1, coveredAmount: 2_000, charges: 0, receivedAmount: 2_000, difference: 0 };
    expect([payout.body, opening.body]).toMatchObject([settled, settled]);
    expect(refusalOf(changed)).toEqual([409, C.HELD_CHANGED]);
    expect(await kit.writtenIn(a())).toEqual(written);
  });
});
