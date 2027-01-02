import {
  BUSINESS_TIME_ZONE,
  dayOf,
  type LedgerPageView,
  type LedgerRowView,
  type LedgerTotalView,
  type TenantScope,
} from '@cod/shared';
import { LedgerGroupMissingError, WalletNotFoundError } from '../../domain/errors';
import { newestOf, pageOf, type PagePosition, type PageWindow } from '../../domain/page';
import type { LedgerFilter, LedgerRow } from '../../domain/ports/ledger-reads.port';
import {
  asksForSalaries,
  flowOfSalaryDay,
  isInDirection,
  rowOfSalaryDay,
  withoutSalaries,
} from '../../domain/wallets/salary-days';
import { type CurrencyTotal, perWallet, totalsByCurrency, type WalletFlow } from '../../domain/wallets/totals';
import type { WalletDeskPorts } from './wallet-desk-ports';

export type LedgerPage = Omit<LedgerPageView, 'nextCursor' | 'members'> & { readonly next: PagePosition | null };

interface FoundEntries {
  readonly found: readonly LedgerRow[];
  readonly flows: readonly WalletFlow[];
}

const correctedPurchaseOf = ({ type, groupId }: LedgerRow): string | null =>
  type === 'stock-purchase-correction' ? groupId : null;

const rowView = (row: LedgerRow): LedgerRowView => ({
  ...row,
  id: row.isDayTotal === true ? `${row.id}:${dayOf(row.occurredAt, BUSINESS_TIME_ZONE)}` : row.id,
  occurredAt: row.occurredAt.toISOString(),
});

const totalView = (total: CurrencyTotal): LedgerTotalView => ({
  currency: total.currency,
  in: String(total.in),
  out: String(total.out),
  net: String(total.in - total.out),
});

export class LedgerListService {
  constructor(private readonly ports: WalletDeskPorts) {}

  async page(
    scope: TenantScope,
    filter: LedgerFilter,
    { after, limit }: PageWindow,
    seesSalaries: boolean,
  ): Promise<LedgerPage> {
    const window = { after, limit: limit + 1 };
    const { found, flows } = await (seesSalaries
      ? this.entries(scope, filter, window)
      : this.withSalaryDays(scope, filter, window));
    const known = await this.ports.wallets.all(scope);
    const isKnown = (id: string): boolean => known.some((wallet) => wallet.id === id);
    if (filter.walletIds?.every(isKnown) === false) throw new WalletNotFoundError();

    const { rows, next } = pageOf(found, limit);
    return {
      rows: await this.views(scope, rows),
      next,
      totals: totalsByCurrency(flows, known).map(totalView),
    };
  }

  private async views(scope: TenantScope, rows: readonly LedgerRow[]): Promise<readonly LedgerRowView[]> {
    const ids = rows.map(correctedPurchaseOf).filter((id) => id !== null);
    if (ids.length === 0) return rows.map(rowView);
    const times = await this.ports.reads.purchaseTimes(scope, [...new Set(ids)]);
    return rows.map((row) => {
      const purchaseId = correctedPurchaseOf(row);
      if (purchaseId === null) return rowView(row);
      const purchasedAt = times.get(purchaseId);
      if (purchasedAt === undefined) throw new LedgerGroupMissingError();
      return { ...rowView(row), correctsPurchaseOf: purchasedAt.toISOString() };
    });
  }

  private async entries(scope: TenantScope, filter: LedgerFilter, window: PageWindow): Promise<FoundEntries> {
    const { reads } = this.ports;
    const found = await reads.newestFirst(scope, filter, window);
    return { found, flows: await reads.flows(scope, filter) };
  }

  private async withSalaryDays(scope: TenantScope, filter: LedgerFilter, window: PageWindow): Promise<FoundEntries> {
    const others = await this.entries(scope, withoutSalaries(filter), window);
    if (!asksForSalaries(filter)) return others;
    const days = (await this.ports.reads.salaryDays(scope, filter)).filter((day) => isInDirection(filter, day));
    return {
      found: newestOf([...others.found, ...days.map(rowOfSalaryDay)], window),
      flows: perWallet([...others.flows, ...days.map(flowOfSalaryDay)]),
    };
  }
}
