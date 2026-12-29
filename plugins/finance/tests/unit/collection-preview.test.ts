import { expect, it } from 'vitest';
import { HeldChangedError } from '../../domain/errors';
import { desk } from '../fakes/collection-desk';

it('works out what a collection would save, and saves nothing', async () => {
  const { deliver, owes, preview, state, wallets } = desk();
  deliver(3_500);
  const left = deliver(1_500);
  owes(200);

  const worked = await preview({ leaveOutOrderIds: [left] });

  expect(worked).toEqual({
    ...{ orderCount: 1, coveredAmount: 3_500, charges: 200, expectedAmount: 3_300, receivedAmount: 3_300 },
    ...{ difference: 0, unpaidAmount: 0, unexplained: 0 },
  });
  expect(state()).toEqual({ held: 2, open: 200, wallet: 0 });
  expect(wallets.activity).toEqual([]);
});

it('tells which part of the difference no parcel and no typed reason explains yet', async () => {
  const { deliver, preview } = desk();
  deliver(5_000);
  const unpaid = deliver(2_000);

  const worked = await preview({
    amount: 4_000,
    unpaidOrderIds: [unpaid],
    differences: [{ category: 'delivery-fees', amount: -400 }],
  });

  expect(worked).toMatchObject({ difference: -3_000, unpaidAmount: 2_000, unexplained: -600 });
});

it('refuses figures that are no longer the ones shown', async () => {
  const { deliver, preview, keyOf, carrierAccountId } = desk();
  deliver(1_000);
  const heldKey = keyOf(carrierAccountId);
  deliver(1_000);

  await expect(preview({ heldKey })).rejects.toBeInstanceOf(HeldChangedError);
});
