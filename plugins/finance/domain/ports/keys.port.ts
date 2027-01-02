import type { TenantScope } from '@cod/shared';

export interface KeyClaim {
  readonly isNew: boolean;
  readonly resultId: string | null;
}

export interface FinanceKeys {
  claim(tx: TenantScope, key: string, bodyHash?: string): Promise<KeyClaim>;
  resultOf(tx: TenantScope, key: string): Promise<string | null>;
  settle(tx: TenantScope, key: string, resultId: string): Promise<void>;
}

export const FINANCE_KEYS: unique symbol = Symbol('FinanceKeys');
