import { LEDGER_TYPES, type LedgerType, quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { FINANCE_METER_NAME, FINANCE_METRICS } from '../domain/constants';
import type { OverdrawnWallet, WalletSignals } from '../domain/ports/wallet-signals.port';
import { isSalaryType, type LedgerEntry } from '../domain/wallets/ledger-types';
import { contextOf } from './scope-context';

const LOG_CONTEXT = 'Finance';

class LedgerEntryCommittedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly entryId: string,
    readonly entry: LedgerEntry,
  ) {
    super();
  }
}

@Injectable()
export class FinanceSignals implements OnApplicationBootstrap, WalletSignals {
  private entries: Counter | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    for (const type of LEDGER_TYPES) this.count(type, 0);
    this.events.ofType(LedgerEntryCommittedEvent).subscribe((committed) => {
      this.tell(committed);
    });
  }

  async posted(tx: TenantScope, entryId: string, entry: LedgerEntry): Promise<void> {
    await this.events.publish(new LedgerEntryCommittedEvent(contextOf(tx), tx.businessId, entryId, entry));
  }

  overdrawn({ businessId, walletId, operationId }: OverdrawnWallet): void {
    Logger.warn(JSON.stringify({ event: 'finance.wallet.overdrawn', businessId, walletId, operationId }), LOG_CONTEXT);
  }

  private tell({ businessId, entryId, entry }: LedgerEntryCommittedEvent): void {
    const { type, walletId, amount, currency, storeId, groupId, codOrderId, parcelId, carrierAccountId } = entry;
    this.count(type);
    const links = { storeId, groupId, codOrderId, parcelId, carrierAccountId };
    const money = isSalaryType(type) ? {} : { amount, currency };
    const facts = { businessId, entryId, type, walletId, ...money, ...links };
    Logger.info(JSON.stringify({ event: 'finance.ledger_entry', ...facts }), LOG_CONTEXT);
  }

  private count(type: LedgerType, times = 1): void {
    quietly(() => {
      this.entries ??= metrics
        .getMeter(FINANCE_METER_NAME)
        .createCounter(FINANCE_METRICS.ledgerEntries, { description: 'Wallet ledger entries, by type' });
      this.entries.add(times, { type });
    });
  }
}
