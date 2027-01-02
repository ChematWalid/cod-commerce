import type { RunningLine } from '../cart';
import { deliveryFeeOf } from '../engine/delivery';
import type { DeliveryContext, LineOutcome } from '../engine/outcome';

/** What a line kind gives one line: its key and the discount per unit. */
export interface UnitDiscount {
  readonly line: RunningLine;
  readonly perUnit: number;
}

/**
 * The line outcome of per-unit discounts; `value` is the line saving plus the fee of `waived` when the offer also
 * waives delivery (D2411). No discount at all is an outcome of value 0, which the pipeline neither applies nor reports.
 */
export function lineOutcome(discounts: readonly UnitDiscount[], waived: DeliveryContext | null): LineOutcome {
  const unitDiscounts = new Map(discounts.map(({ line, perUnit }) => [line.key, perUnit]));
  const lineSaving = discounts.reduce((sum, { line, perUnit }) => sum + perUnit * line.quantity, 0);
  return {
    kind: 'line',
    unitDiscounts,
    value: lineSaving + (waived === null ? 0 : deliveryFeeOf(waived)),
    freeDelivery: waived !== null,
    waivesUnknownFee: waived?.isFeeUnknown === true,
  };
}
