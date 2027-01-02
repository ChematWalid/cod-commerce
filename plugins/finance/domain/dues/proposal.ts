import { type CashFacts, settlementOf } from '@cod/shared';

export interface RefundOrder extends CashFacts {
  readonly id: string;
  readonly storeId: string;
  readonly statusSince: Date;
}

export interface Proposal {
  readonly storeId: string;
  readonly codOrderId: string;
  readonly returnId: string | null;
  readonly dueAt: Date;
  readonly amount: number;
}

export function owedOnExchange(order: RefundOrder): number {
  if (order.exchangeCredit === null) return 0;
  const { state, owed } = settlementOf(order, order.exchangeCredit);
  return state === 'due' ? owed : 0;
}

export const exchangeProposalOf = (order: RefundOrder, amount: number): Proposal => ({
  storeId: order.storeId,
  codOrderId: order.id,
  returnId: null,
  dueAt: order.deliveredAt ?? order.statusSince,
  amount,
});
