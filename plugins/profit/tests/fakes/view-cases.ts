import { costRows } from '../../../finance/tests/fakes/cost-rows';
import { BUSINESS, type GivenMoney, moneyRows, together } from '../../../finance/tests/fakes/money-rows';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { type ViewLine, type ViewOrder, viewRows } from './view-rows';

export const [A, B, PACK] = [11, 12, 13];
export const SOLD_BEFORE = '2026-11-10T10:00:00.000Z';

export const line = (product: number, worth: number, more: Partial<ViewLine> = {}): ViewLine => ({
  ...{ product, worth, variantId: String(product), quantity: 1, ...more },
});
export const order = (lines: readonly ViewLine[], more: Partial<ViewOrder> = {}): ViewOrder => ({
  ...{ lines, end: 'delivered', delivery: 0, costs: { [A]: 0, [B]: 0 }, ...more },
});
export const given = (
  orders: readonly ViewOrder[],
  money: GivenMoney = {},
  costs = {},
  business = BUSINESS,
): GivenRows => together(viewRows(orders, business), moneyRows(money, business), costRows(costs, business));
export const rent = (amount: number, storeId?: string) => ({
  expenses: [{ storeId, entries: [{ dueOn: '2026-12-10', amount }] }],
});
export const refund = (amount: number, orderId: string, returnId?: string) =>
  ({ kind: 'buyer-refund', order: orderId, returnId, entries: [{ kind: 'payment', amount }] }) as const;
