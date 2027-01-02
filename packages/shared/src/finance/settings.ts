import { z } from 'zod';
import { MONEY_MAX_DZD } from '../catalog/money';
import { once } from './fields';

export const financeSettingsBodySchema = z.strictObject({ returnFee: z.int().min(0).max(MONEY_MAX_DZD), ...once });

/** Whether the business says it has no cost that comes back every week, month or year (D6428). */
export const fixedCostsBodySchema = z.strictObject({ none: z.boolean() });
export type FixedCostsView = z.output<typeof fixedCostsBodySchema>;

export interface FinanceSettingsView {
  /** In whole DZD, for a returned parcel whose carrier account names no fee. */
  readonly returnFee: number;
}
