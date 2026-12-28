import type { LedgerPageView, LedgerRowView, LedgerTotalView, TenantScope } from '@cod/shared';
import { WalletNotFoundError } from '../../domain/errors';
import type { LedgerFilter, LedgerPosition, LedgerRow, LedgerWindow } from '../../domain/ports/ledger-reads.port';
import { type CurrencyTotal, totalsByCurrency } from '../../domain/wallets/totals';
import type { WalletDeskPorts } from './wallet-desk-ports';

export type LedgerPage = Omit<LedgerPageView, 'nextCursor'> & { readonly next: LedgerPosition | null };

const rowView = (row: LedgerRow): LedgerRowView => ({ ...row, occurredAt: row.occurredAt.toISOString() });

const totalView = (total: CurrencyTotal): LedgerTotalView => ({
  currency: total.currency,
  in: String(total.in),
  out: String(total.out),
  net: String(total.in - total.out),
});

export class LedgerListService {
  constructor(private readonly ports: WalletDeskPorts) {}

  async page(scope: TenantScope, filter: LedgerFilter, { after, limit }: LedgerWindow): Promise<LedgerPage> {
    const { wallets, reads } = this.ports;
    const found = await reads.newestFirst(scope, filter, { after, limit: limit + 1 });
    const flows = await reads.flows(scope, filter);
    const known = await wallets.all(scope);
    const isKnown = (id: string): boolean => known.some((wallet) => wallet.id === id);
    if (filter.walletIds?.every(isKnown) === false) throw new WalletNotFoundError();

    const rows = found.slice(0, limit);
    const last = rows.at(-1);
    return {
      rows: rows.map(rowView),
      next: found.length > limit && last !== undefined ? { occurredAt: last.occurredAt, id: last.id } : null,
      totals: totalsByCurrency(flows, known).map(totalView),
    };
  }
}
