import { BUSINESS_TIME_ZONE, dayStartIn, LEDGER_TYPES, type LedgerType } from '@cod/shared';
import { NO_MONEY } from '../constants';
import type { LedgerFilter, LedgerRow, SalaryDay } from '../ports/ledger-reads.port';
import { SALARY_TYPES } from './ledger-types';
import type { WalletFlow } from './totals';

const isSalary = (type: LedgerType): boolean => SALARY_TYPES.some((one) => one === type);

export const withoutSalaries = (filter: LedgerFilter): LedgerFilter => ({
  ...filter,
  types: (filter.types ?? LEDGER_TYPES).filter((type) => !isSalary(type)),
});

export const asksForSalaries = ({ types }: LedgerFilter): boolean => types === undefined || types.some(isSalary);

export const isInDirection = ({ direction }: LedgerFilter, { amount }: SalaryDay): boolean =>
  direction === undefined || (direction === 'in' ? amount > NO_MONEY : amount < NO_MONEY);

export const rowOfSalaryDay = ({ walletId, currency, day, amount }: SalaryDay): LedgerRow => ({
  ...{ id: walletId, occurredAt: dayStartIn(day, BUSINESS_TIME_ZONE), isDayTotal: true },
  ...{ walletId, type: 'salary', amount: Number(amount), currency },
  ...{ groupId: null, storeId: null, codOrderId: null, carrierAccountId: null },
  ...{ itemName: null, quantity: null, actorId: null, note: null },
});

export const flowOfSalaryDay = ({ walletId, amount }: SalaryDay): WalletFlow => ({
  walletId,
  in: amount > NO_MONEY ? amount : NO_MONEY,
  out: amount < NO_MONEY ? -amount : NO_MONEY,
});
