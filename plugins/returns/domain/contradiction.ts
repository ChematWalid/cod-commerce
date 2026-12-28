import type { CorrectedParcelEnd } from '@cod/shared';
import type { ReturnRecord } from './ports/returns-store.port';

/** Whether `record` says goods came back that, with its order's parcel ending as corrected, never did (D6137). */
export function isContradicted(
  { kind, codOrderId, exchangeOrderId }: Pick<ReturnRecord, 'kind' | 'codOrderId' | 'exchangeOrderId'>,
  corrected: { readonly codOrderId: string; readonly to: CorrectedParcelEnd },
): boolean {
  const { to } = corrected;
  if (exchangeOrderId === corrected.codOrderId) return to !== 'delivered';
  if (codOrderId !== corrected.codOrderId) return false;
  if (kind === 'undelivered') return to !== 'returned';
  return to === 'on_the_way' || to === 'lost';
}
