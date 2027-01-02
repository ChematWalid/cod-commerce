import type { TenantScope } from '@cod/shared';
import { type Compensation, type CompensationStanding, compensationStandingOf } from '../../domain/dues/compensation';
import type { DueEntry } from '../../domain/dues/due';
import type { CompensationsAsked } from '../../domain/ports/dues.port';
import { type Page, pageOf, type PageWindow } from '../../domain/page';
import type { DuePorts } from './due-ports';

export interface ListedCompensation extends Compensation, CompensationStanding {
  readonly occurredAt: Date;
  readonly isAhead: boolean;
  readonly orderNumber: string | null;
  readonly entries: readonly DueEntry[];
  readonly goodsCost?: number | null;
}

export interface CompensationsPage extends Page<ListedCompensation> {
  readonly total: string;
}

export function listedCompensationOf(
  due: Compensation,
  entries: readonly DueEntry[],
  orderNumbers: ReadonlyMap<string, string | null>,
): ListedCompensation {
  const standing = compensationStandingOf(entries);
  return {
    ...{ ...due, ...standing, entries, occurredAt: due.dueAt },
    isAhead: !standing.isReversed && standing.amount === null,
    orderNumber: orderNumbers.get(due.codOrderId) ?? null,
  };
}

export class CompensationListService {
  constructor(private readonly ports: Pick<DuePorts, 'dues' | 'sources' | 'costs'>) {}

  async page(
    scope: TenantScope,
    asked: CompensationsAsked,
    { after, limit }: PageWindow,
    { seesBuyPrices }: { readonly seesBuyPrices: boolean },
  ): Promise<CompensationsPage> {
    const { dues, sources, costs } = this.ports;
    const found = await dues.compensationsOldestFirst(scope, asked, { after, limit: limit + 1 });
    const orderIds = found.compensations.map(({ codOrderId }) => codOrderId);
    const numbers = await sources.orderNumbersOf(scope, orderIds);
    const costOf = seesBuyPrices ? await costs.ofOrders(scope, orderIds) : null;
    const listed = found.compensations.map((due) => ({
      ...listedCompensationOf(
        due,
        found.entries.filter(({ dueId }) => dueId === due.id),
        numbers,
      ),
      ...(costOf === null ? {} : { goodsCost: costOf.get(due.codOrderId) ?? null }),
    }));
    return { ...pageOf(listed, limit), total: String(await dues.leftInCompensations(scope, asked)) };
  }
}
