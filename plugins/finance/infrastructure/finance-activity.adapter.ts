import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent, requestOrigin } from '@cod/plugin-rbac/member-access';
import {
  ACTIVITY_ACTIONS as A,
  ACTIVITY_ENTITY_TYPES as T,
  type ActivityAction,
  type ActivityEntityType,
  toStoreId,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { EventBus } from '@vendure/core';
import type { FinanceCaller } from '../domain/finance-caller';
import type { ActivityAbout, FinanceActivityLog, FinanceChange } from '../domain/ports/finance-activity.port';
import { contextOf } from './scope-context';

interface ActivityText {
  readonly action: ActivityAction;
  readonly entityType: ActivityEntityType;
  readonly summary: string;
}

const TEXT_OF: Readonly<Record<FinanceChange, ActivityText>> = {
  'add-cash': { action: A.CASH_ADDED, entityType: T.WALLET_ENTRY, summary: 'Cash added to a wallet' },
  spend: { action: A.CASH_SPENT, entityType: T.WALLET_ENTRY, summary: 'Cash spent from a wallet' },
  'capital-add': { action: A.CAPITAL_ADDED, entityType: T.WALLET_ENTRY, summary: 'Capital added' },
  'capital-reduce': { action: A.CAPITAL_REDUCED, entityType: T.WALLET_ENTRY, summary: 'Capital taken out' },
  transfer: { action: A.CASH_MOVED, entityType: T.WALLET_TRANSFER, summary: 'Money moved between wallets' },
  'balance-correction': {
    action: A.WALLET_BALANCE_CORRECTED,
    entityType: T.WALLET_ENTRY,
    summary: 'Wallet balance corrected',
  },
  'wallet-created': { action: A.WALLET_CREATED, entityType: T.WALLET, summary: 'Wallet created' },
  'wallet-renamed': { action: A.WALLET_RENAMED, entityType: T.WALLET, summary: 'Wallet renamed' },
  'wallet-archived': { action: A.WALLET_ARCHIVED, entityType: T.WALLET, summary: 'Wallet archived' },
  'charge-paid': {
    action: A.CARRIER_CHARGE_PAID,
    entityType: T.CARRIER_CHARGE,
    summary: 'Delivery company charges paid',
  },
  'charge-corrected': {
    action: A.CARRIER_CHARGE_CORRECTED,
    entityType: T.CARRIER_CHARGE,
    summary: 'Billed return fee corrected',
  },
  'payout-owed-back-corrected': {
    action: A.CARRIER_PAYOUT_OWED_BACK_CORRECTED,
    entityType: T.CARRIER_CHARGE,
    summary: 'Amount owed back to a delivery company corrected',
  },
  'charge-payment-undone': {
    action: A.CARRIER_CHARGE_PAYMENT_UNDONE,
    entityType: T.CARRIER_CHARGE,
    summary: 'Payment of delivery company charges undone',
  },
  'collection-recorded': {
    action: A.CARRIER_COLLECTION_RECORDED,
    entityType: T.CARRIER_COLLECTION,
    summary: 'Delivery company payout recorded',
  },
  'collection-undone': {
    action: A.CARRIER_COLLECTION_UNDONE,
    entityType: T.CARRIER_COLLECTION,
    summary: 'Delivery company payout undone',
  },
  'opening-balance-recorded': {
    action: A.CARRIER_OPENING_BALANCE_RECORDED,
    entityType: T.CARRIER_COLLECTION,
    summary: 'Delivery company opening balance recorded',
  },
  'refund-paid': { action: A.REFUND_PAID, entityType: T.REFUND_ENTRY, summary: 'Refund paid to a buyer' },
  'refund-payment-corrected': {
    action: A.REFUND_PAYMENT_CORRECTED,
    entityType: T.REFUND_ENTRY,
    summary: 'Payment of a refund corrected',
  },
  'refund-amount-changed': {
    action: A.REFUND_AMOUNT_CHANGED,
    entityType: T.REFUND_ENTRY,
    summary: 'Amount of a refund changed',
  },
  'compensation-amount-changed': {
    action: A.COMPENSATION_AMOUNT_CHANGED,
    entityType: T.COMPENSATION_ENTRY,
    summary: 'Expected compensation for a lost parcel changed',
  },
  'compensation-received': {
    action: A.COMPENSATION_RECEIVED,
    entityType: T.COMPENSATION_ENTRY,
    summary: 'Compensation for a lost parcel received',
  },
  'compensation-given-back': {
    action: A.COMPENSATION_GIVEN_BACK,
    entityType: T.COMPENSATION_ENTRY,
    summary: 'Compensation given back to a delivery company',
  },
  'compensation-kept': {
    action: A.COMPENSATION_KEPT,
    entityType: T.COMPENSATION_ENTRY,
    summary: 'Compensation kept for a parcel that is not lost',
  },
  'compensation-corrected': {
    action: A.COMPENSATION_CORRECTED,
    entityType: T.COMPENSATION_ENTRY,
    summary: 'Entry of a compensation corrected',
  },
  'return-fee-changed': {
    action: A.RETURN_FEE_CHANGED,
    entityType: T.FINANCE_SETTINGS,
    summary: 'Default return fee changed',
  },
  'fixed-costs-told': {
    action: A.FIXED_COSTS_TOLD,
    entityType: T.FINANCE_SETTINGS,
    summary: 'Said whether there are fixed costs',
  },
  'expense-added': { action: A.EXPENSE_ADDED, entityType: T.EXPENSE, summary: 'Cost added' },
  'expense-changed': { action: A.EXPENSE_CHANGED, entityType: T.EXPENSE, summary: 'Cost changed' },
  'expense-stopped': { action: A.EXPENSE_STOPPED, entityType: T.EXPENSE, summary: 'Cost stopped' },
  'expense-corrected': {
    action: A.EXPENSE_CORRECTED,
    entityType: T.EXPENSE_ENTRY,
    summary: 'Booked cost corrected',
  },
  'salary-corrected': { action: A.SALARY_CORRECTED, entityType: T.EXPENSE_ENTRY, summary: 'Paid salary corrected' },
  'ad-spend-recorded': { action: A.AD_SPEND_RECORDED, entityType: T.AD_SPEND, summary: 'Ad spend recorded' },
  'ad-spend-corrected': { action: A.AD_SPEND_CORRECTED, entityType: T.AD_SPEND, summary: 'Ad spend corrected' },
  'exchange-rate-set': { action: A.EXCHANGE_RATE_SET, entityType: T.EXCHANGE_RATE, summary: 'Exchange rate set' },
  'wallet-restored': { action: A.WALLET_RESTORED, entityType: T.WALLET, summary: 'Wallet brought back' },
};

@Injectable()
export class FinanceActivityAdapter implements FinanceActivityLog {
  constructor(
    private readonly events: EventBus,
    private readonly ips: ClientIpResolver,
  ) {}

  async record(
    { scope, actorId }: FinanceCaller,
    change: FinanceChange,
    changedId: string,
    { storeId, note }: ActivityAbout = {},
  ): Promise<void> {
    const ctx = contextOf(scope);
    await this.events.publish(
      new ActivityRecordEvent(
        ctx,
        {
          ...TEXT_OF[change],
          entityId: changedId,
          ...(storeId === undefined ? {} : { storeId: toStoreId(storeId) }),
          diff: note === undefined ? {} : { note },
          actorAdministratorId: actorId ?? null,
          ...requestOrigin(ctx, this.ips),
        },
        { businessId: scope.businessId },
      ),
    );
  }
}
