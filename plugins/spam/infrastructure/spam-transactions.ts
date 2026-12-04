import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import type { SpamTransactionPort } from '../application/ports/spam-blocks.port';
import { SpamEntryExistsError } from '../domain/errors';
import { requestOf } from './request-of';

/** Postgres' unique-violation code. */
const UNIQUE_VIOLATION = '23505';

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof QueryFailedError && (error.driverError as { code?: unknown }).code === UNIQUE_VIOLATION;

/**
 * {@link SpamTransactionPort} over tenancy's {@link TenantTransaction}: the work runs on the transaction's own
 * context, and a unique index refusing an insert (a concurrent writer added the same entry first) comes out as
 * {@link SpamEntryExistsError} once the transaction has rolled back.
 */
@Injectable()
export class TenantSpamTransactions implements SpamTransactionPort {
  constructor(private readonly transactions: TenantTransaction) {}

  async run<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T> {
    try {
      return await this.transactions.run(requestOf(scope), scope, (txCtx) =>
        work(new RequestTenantScope(txCtx, scope.businessId)),
      );
    } catch (error: unknown) {
      if (isUniqueViolation(error)) throw new SpamEntryExistsError();
      throw error;
    }
  }
}
