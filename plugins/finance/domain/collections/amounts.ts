import type { CollectionAmounts } from './collection';
import { cashOf, type HeldOrder } from './coverage';
import { type ChargesOnDay, chargesOfOpening, chargesTaken } from './settled-charges';

type Cash = Pick<HeldOrder, 'amount'>;

export interface PayoutAsked {
  readonly amount?: number;
  readonly charges?: number;
}

export function payoutAmounts(orders: readonly Cash[], open: number, asked: PayoutAsked): CollectionAmounts {
  const coveredAmount = cashOf(orders);
  const charges = chargesTaken({ open, covered: coveredAmount, asked: asked.charges });
  const expectedAmount = coveredAmount - charges;
  const receivedAmount = asked.amount ?? expectedAmount;
  return { coveredAmount, charges, expectedAmount, receivedAmount, difference: receivedAmount - expectedAmount };
}

export function openingAmounts(orders: readonly Cash[], open: number, onDay: ChargesOnDay): CollectionAmounts {
  const [coveredAmount, charges] = [cashOf(orders), chargesOfOpening(onDay, open)];
  const settled = coveredAmount - charges;
  return { coveredAmount, charges, expectedAmount: settled, receivedAmount: settled, difference: 0 };
}
