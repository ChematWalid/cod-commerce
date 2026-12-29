import { type CashFacts, exchangeOutcomeOf } from '@cod/shared';
import type { ReturnRecord } from './ports/returns-store.port';
import { areLeft } from './units';

export type CreditUse = 'standing' | 'spent-elsewhere' | 'none';

export const holdsOldGoods = (
  { state, items }: Pick<ReturnRecord, 'state' | 'items'>,
  left: ReadonlyMap<string, number>,
): boolean => state !== 'void' || areLeft(items, left);

export function creditUseOf(
  record: Pick<ReturnRecord, 'state' | 'items'>,
  exchange: CashFacts,
  { isCreditPaid, left }: { readonly isCreditPaid: boolean; readonly left: ReadonlyMap<string, number> },
): CreditUse {
  const outcome = exchangeOutcomeOf(exchange);
  if (outcome === 'void' && record.state !== 'processed') return 'none';
  if (isCreditPaid && holdsOldGoods(record, left)) return 'standing';
  return outcome === 'delivered' ? 'spent-elsewhere' : 'none';
}
