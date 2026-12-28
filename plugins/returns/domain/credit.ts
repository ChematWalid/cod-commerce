import { type ChosenUnits, quantityOf } from './units';

export interface PricedUnits {
  readonly id: string;
  readonly quantity: number;
  readonly total: number;
}

export interface PricedGoods {
  readonly items: readonly PricedUnits[];
  readonly discountTotal: number;
}

const NOTHING = 0n;

const worthOf = ({ quantity, total }: PricedUnits, units: number): bigint =>
  (BigInt(total) * BigInt(units)) / BigInt(quantity);

export const unitPriceOf = (unit: PricedUnits): number => Number(worthOf(unit, 1));

const worthOfAll = (items: readonly PricedUnits[], units: readonly ChosenUnits[]): bigint =>
  items.reduce((sum, item) => sum + worthOf(item, quantityOf(item.id, units)), NOTHING);

export function exchangeCreditOf(
  { items, discountTotal }: PricedGoods,
  returned: readonly ChosenUnits[],
  returnedBefore: readonly ChosenUnits[] = [],
): number {
  const goods = items.reduce((sum, { total }) => sum + BigInt(total), NOTHING);
  const paid = goods - BigInt(discountTotal);
  if (goods <= NOTHING || paid <= NOTHING) return 0;
  const paidFor = (units: readonly ChosenUnits[]): bigint => (worthOfAll(items, units) * paid) / goods;
  return Number(paidFor([...returnedBefore, ...returned]) - paidFor(returnedBefore));
}
