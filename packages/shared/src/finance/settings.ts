import { z } from 'zod';
import { MONEY_MAX_DZD } from '../catalog/money';
import { once } from './fields';

export const financeSettingsBodySchema = z.strictObject({ returnFee: z.int().min(0).max(MONEY_MAX_DZD), ...once });

export interface FinanceSettingsView {
  /** In whole DZD, for a returned parcel whose carrier account names no fee. */
  readonly returnFee: number;
}
