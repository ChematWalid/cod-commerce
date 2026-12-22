import type { TenantScope } from '@cod/shared';

/** Runs work in one database transaction of the scope's business; `tx` is the scope that joins it. */
export interface ScopedTransactions {
  run<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T>;
}
