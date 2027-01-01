import type { CorrectedParcelEnd } from '@cod/shared';
import type { ReturnRecord } from './ports/returns-store.port';

export function isContradicted(
  { kind, codOrderId, exchangeOrderId }: Pick<ReturnRecord, 'kind' | 'codOrderId' | 'exchangeOrderId'>,
  corrected: { readonly codOrderId: string; readonly to: CorrectedParcelEnd },
): boolean {
  const { to } = corrected;
  if (exchangeOrderId === corrected.codOrderId) return to !== 'delivered';
  if (codOrderId !== corrected.codOrderId) return false;
  if (kind === 'undelivered' || kind === 'refused') return to !== 'returned';
  return to === 'on_the_way' || to === 'lost';
}
