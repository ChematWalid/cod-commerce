import type { OrderDetailDto } from '../dto';
import { COLLECT_LABEL_IDS, PAID_ON_RETURN_LABEL_ID } from './exchange-money';

interface CollectedLine {
  readonly labelId: string;
  readonly amount: number;
}

/** The cash an ended order brought in, beside its total; null when it is the total, or an exchange's money tells it. */
export function collectedLineOf({
  acceptance,
  exchange,
  totals,
}: Pick<OrderDetailDto, 'acceptance' | 'exchange' | 'totals'>): CollectedLine | null {
  if (exchange?.money) return null;
  if (acceptance?.kind === 'paid-on-return') return { labelId: PAID_ON_RETURN_LABEL_ID, amount: acceptance.cash };
  const amount = acceptance?.cash ?? totals.collected ?? null;
  return amount === null ? null : { labelId: COLLECT_LABEL_IDS.due, amount };
}
