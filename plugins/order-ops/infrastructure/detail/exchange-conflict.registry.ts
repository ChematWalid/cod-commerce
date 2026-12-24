import { Injectable } from '@nestjs/common';
import type { TenantScope } from '@cod/shared';
import type { ExchangeConflictRegistrar, ExchangeConflicts } from '../../domain/ports/order-detail.port';

/** The injection token returns registers its {@link ExchangeConflicts} through, without importing order-ops' internals. */
export const EXCHANGE_CONFLICT_REGISTRAR = Symbol('EXCHANGE_CONFLICT_REGISTRAR');

/** The registered lookup, or no conflict until one registers. A failing one fails the page: it warns about money. */
@Injectable()
export class RegisteredExchangeConflicts implements ExchangeConflicts, ExchangeConflictRegistrar {
  private conflicts: ExchangeConflicts | undefined;

  register(conflicts: ExchangeConflicts): void {
    if (this.conflicts !== undefined) throw new Error('An exchange conflict lookup is already registered');
    this.conflicts = conflicts;
  }

  async conflictOf(scope: TenantScope, codOrderId: string): Promise<string | null> {
    return (await this.conflicts?.conflictOf(scope, codOrderId)) ?? null;
  }
}
