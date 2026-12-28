import { type GivenBefore, goodsShareOf, NOTHING_GIVEN, type PaidItem, type PaidUnits } from './goods-paid';

/** Units that arrived in a return, and how many of them the buyer had refused and never paid for. */
export interface ArrivedUnits extends PaidUnits {
  readonly refusedQuantity: number;
}

/** A processed return whose goods the buyer had paid for. */
export interface RefundableReturn {
  readonly id: string;
  readonly processedAt: Date;
  readonly arrived: readonly ArrivedUnits[];
}

/** The frozen credit of an exchange of the order, and the units it was given for. */
export interface StandingCredit {
  readonly at: Date;
  readonly units: readonly PaidUnits[];
  readonly amount: number;
}

/** The arrived units the buyer had paid for. */
export const paidUnitsOf = (arrived: readonly ArrivedUnits[]): PaidUnits[] =>
  arrived.map(({ id, quantity, refusedQuantity }) => ({ id, quantity: Math.max(0, quantity - refusedQuantity) }));

const afterwards = (before: GivenBefore, units: readonly PaidUnits[], amount: number): GivenBefore => ({
  units: [...before.units, ...units],
  amount: before.amount + amount,
});

function takenOffLatest(proposals: ReadonlyMap<string, number>, surplus: number): ReadonlyMap<string, number> {
  let left = surplus;
  const lowered = [...proposals].reverse().map(([id, amount]): [string, number] => {
    const taken = Math.min(left, amount);
    left -= taken;
    return [id, amount - taken];
  });
  return new Map(lowered.reverse());
}

/** What to refund for each return of an order, by its id; with the standing credits never more than `goodsPaid` (D6331). */
export function refundProposalsOf(
  goodsPaid: number,
  items: readonly PaidItem[],
  returns: readonly RefundableReturn[],
  { standing, spentElsewhere }: { readonly standing: readonly StandingCredit[]; readonly spentElsewhere: number },
): ReadonlyMap<string, number> {
  const proposals = new Map<string, number>();
  const given = [
    ...standing.map(({ at, units, amount }) => ({ at, units, credit: amount, returnId: null })),
    ...returns.map(({ id, processedAt: at, arrived }) => ({ at, units: paidUnitsOf(arrived), returnId: id })),
  ].sort((left, right) => left.at.getTime() - right.at.getTime());
  let before = NOTHING_GIVEN;
  for (const step of given) {
    const amount = step.returnId === null ? step.credit : goodsShareOf(goodsPaid, items, step.units, before);
    if (step.returnId !== null) proposals.set(step.returnId, amount);
    before = afterwards(before, step.units, amount);
  }
  return takenOffLatest(proposals, spentElsewhere + Math.max(0, before.amount - goodsPaid));
}
