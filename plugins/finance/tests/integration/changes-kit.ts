import type { ProfitChangeKind } from '@cod/shared';
import { expect } from 'vitest';
import { type GivenRows, overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { financeChangesSql } from '../../index';
import { BEFORE, BUSINESS, FROM, LATE } from '../fakes/money-rows';
import type { FinanceKit } from './finance-kit';

const SQL = financeChangesSql({ business: '$1', from: '$2', before: '$3' });

interface Change {
  readonly kind: ProfitChangeKind;
  readonly storeId: string | null;
  readonly day: string;
  readonly recordedAt: Date;
  readonly codOrderId: string | null;
  readonly expenseId: string | null;
  readonly adSpendId: string | null;
  readonly rateId: string | null;
}

export function changesKit({ sql }: Pick<FinanceKit, 'sql'>) {
  const changesIn = (given: GivenRows, [from, before]: readonly string[] = [FROM, BEFORE]) =>
    overRows(sql)<Change>(SQL, [BUSINESS, from, before], given);
  const told = async (given: GivenRows): Promise<(string | null)[][]> =>
    (await changesIn(given))
      .map(({ kind, storeId, day, recordedAt, codOrderId, expenseId, adSpendId, rateId }) => {
        expect(recordedAt.toISOString()).toBe(LATE);
        return [kind, storeId, day, codOrderId ?? expenseId ?? adSpendId ?? rateId];
      })
      .sort((one, other) => one.join().localeCompare(other.join()));

  return { changesIn, told };
}
