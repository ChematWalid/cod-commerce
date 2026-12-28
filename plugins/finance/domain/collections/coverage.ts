export interface HeldOrder {
  readonly id: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly amount: number;
  readonly endedAt: Date;
  readonly endId: string | null;
}

export type CoveredOrder = HeldOrder & { readonly endId: string };

const hasKnownEnd = (order: HeldOrder): order is CoveredOrder => order.endId !== null;

export const coveredAmong = (
  held: readonly HeldOrder[],
  isIncluded: (order: HeldOrder) => boolean,
): readonly CoveredOrder[] => held.filter(hasKnownEnd).filter(isIncluded);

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

export const heldKeyOf = (fingerprint: string, openCharges: bigint): string => `${fingerprint}.${String(openCharges)}`;
