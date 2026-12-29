import type { OpenCharges } from '../charges/charge';
import { HeldOrderWithoutEndError } from '../errors';

export interface HeldOrder {
  readonly id: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly amount: number;
  readonly endedAt: Date;
  readonly endId: string | null;
}

export type CoveredOrder = HeldOrder & { readonly endId: string };

export const covered = ({ endId, ...order }: HeldOrder): CoveredOrder => {
  if (endId === null) throw new HeldOrderWithoutEndError(order.id);
  return { ...order, endId };
};

export const cashOf = (orders: readonly Pick<HeldOrder, 'amount'>[]): number =>
  orders.reduce((sum, { amount }) => sum + amount, 0);

export function periodOf(orders: readonly Pick<HeldOrder, 'endedAt'>[]): {
  startDate: Date | null;
  endDate: Date | null;
} {
  const times = orders.map(({ endedAt }) => endedAt.getTime()).sort((left, right) => left - right);
  const [first, last] = [times.at(0), times.at(-1)];
  return {
    startDate: first === undefined ? null : new Date(first),
    endDate: last === undefined ? null : new Date(last),
  };
}

export const heldKeyOf = (fingerprint: string, { amount, entryCount }: OpenCharges): string =>
  [fingerprint, amount, entryCount].join('.');
