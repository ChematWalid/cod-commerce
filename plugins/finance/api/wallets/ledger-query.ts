import { BUSINESS_TIME_ZONE, dayRangeIn, ledgerQuerySchema } from '@cod/shared';
import type { PageWindow } from '../../domain/page';
import type { LedgerFilter } from '../../domain/ports/ledger-reads.port';
import { parsed } from '../finance-request';
import { windowOf } from '../page-cursor';

export function ledgerQueryOf(query: unknown): { filter: LedgerFilter; window: PageWindow } {
  const { from, to, cursor, limit, ...filter } = parsed(ledgerQuerySchema, query);
  return {
    filter: { ...filter, ...dayRangeIn(from, to, BUSINESS_TIME_ZONE) },
    window: windowOf({ cursor, limit }),
  };
}
