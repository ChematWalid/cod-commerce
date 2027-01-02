import {
  BUSINESS_TIME_ZONE,
  dayOf,
  daysAfter,
  type OutlookView,
  PLATFORM_CURRENCY_CODE,
  type TenantScope,
} from '@cod/shared';
import { NO_MONEY } from '../../domain/constants';
import type { DueExpenses } from '../../domain/ports/due-expenses.port';
import type { WalletViews } from '../wallets/wallet-views.service';

export interface OutlookPorts {
  readonly expenses: DueExpenses;
  readonly wallets: Pick<WalletViews, 'all'>;
}

export class OutlookService {
  constructor(private readonly ports: OutlookPorts) {}

  async view(tx: TenantScope, days: number, now: Date): Promise<OutlookView> {
    const today = dayOf(now, BUSINESS_TIME_ZONE);
    const { due, withoutWallet } = await this.ports.expenses.between(tx, today, daysAfter(today, days));
    const dueTotal = due.reduce((sum, { amount }) => sum + BigInt(amount), NO_MONEY);
    const cashNow = await this.cashNow(tx);
    return {
      ...{ cashNow: String(cashNow), due, dueTotal: String(dueTotal), cashAfter: String(cashNow - dueTotal) },
      dueWithoutWallet: String(withoutWallet),
    };
  }

  private async cashNow(tx: TenantScope): Promise<bigint> {
    const { wallets } = await this.ports.wallets.all(tx, true);
    return wallets
      .filter(({ currency }) => currency === PLATFORM_CURRENCY_CODE)
      .reduce((sum, { balance = NO_MONEY }) => sum + BigInt(balance), NO_MONEY);
  }
}
