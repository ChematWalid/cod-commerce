import type { CompensationState } from '@cod/shared';
import { amountIn, type Counted, type Due, heldIn } from './due';

export interface LostParcel {
  readonly endId: string;
  readonly parcelId: string;
  readonly codOrderId: string;
  readonly storeId: string;
  readonly carrierAccountId: string;
  readonly lostAt: Date;
}

export interface Compensation extends Due {
  readonly parcelId: string;
  readonly carrierAccountId: string;
}

export interface CompensationStanding {
  readonly state: CompensationState;
  readonly isReversed: boolean;
  readonly amount: number | null;
  readonly received: number;
  readonly givenBack: number;
  readonly kept: number;
  readonly left: number | null;
}

function stateOf(isReversed: boolean, left: number | null): CompensationState {
  if (left === 0) return 'settled';
  return isReversed ? 'to-answer' : 'owed';
}

export const isReversedIn = (entries: readonly Counted[]): boolean => entries.some(({ kind }) => kind === 'reversed');

export function compensationStandingOf(entries: readonly Counted[]): CompensationStanding {
  const isReversed = isReversedIn(entries);
  const amount = amountIn(entries);
  const [received, givenBack, kept] = [
    heldIn(entries, 'payment'),
    heldIn(entries, 'given-back'),
    heldIn(entries, 'kept'),
  ];
  const expected = amount === null ? null : Math.max(0, amount - received);
  const left = isReversed ? received - givenBack - kept : expected;
  return { state: stateOf(isReversed, left), isReversed, amount, received, givenBack, kept, left };
}

export type AmountChange = 'raised' | 'lowered';

export const amountChangeOf = (last: number | null, amount: number): AmountChange =>
  amount === 0 || (last !== null && amount < last) ? 'lowered' : 'raised';

export interface DispatchedGoods {
  readonly dispatchedQty: number;
  readonly unitCost: number | null;
}

export function goodsCostOf(goods: readonly DispatchedGoods[]): number | null {
  if (goods.length === 0) return null;
  const sent = goods.filter(({ dispatchedQty }) => dispatchedQty > 0);
  return sent.reduce<number | null>(
    (sum, { dispatchedQty, unitCost }) => (sum === null || unitCost === null ? null : sum + dispatchedQty * unitCost),
    0,
  );
}
