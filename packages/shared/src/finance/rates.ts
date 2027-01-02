const PERCENT = 100;

/** `amount` divided by `by`, above 0, to the nearest whole number; a half goes away from 0. */
export function wholeQuotientOf(amount: number, by: number): number {
  const size = Math.round(Math.abs(amount) / by);
  return amount < 0 ? 0 - size : size;
}

/** What share of `whole`, above 0, `part` is: a whole percent, half up, with the sign of `part`. */
export const wholePercentOf = (part: number, whole: number): number => wholeQuotientOf(part * PERCENT, whole);

/** `count` of `of`, as a whole percent. */
export interface Rate {
  readonly percent: number;
  readonly of: number;
  readonly count: number;
}

const rateOf = (count: number, of: number): Rate | null =>
  of === 0 ? null : { percent: wholePercentOf(count, of), of, count };

/** The share of ended parcels that were delivered; null while none ended. Lost parcels and exchanges are left out (D6424). */
export const deliveryRateOf = ({
  delivered,
  cameBack,
}: {
  readonly delivered: number;
  readonly cameBack: number;
}): Rate | null => rateOf(delivered, delivered + cameBack);

/** The share of placed orders that were confirmed; null while none was placed. Spam and exchanges are left out (D6424). */
export const confirmationRateOf = ({
  confirmed,
  all,
}: {
  readonly confirmed: number;
  readonly all: number;
}): Rate | null => rateOf(confirmed, all);
