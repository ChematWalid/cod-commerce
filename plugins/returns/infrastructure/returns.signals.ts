import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import type { OpenReturnSignals, OpenSkipReason } from '../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../domain/ports/returns-store.port';

const LOG_CONTEXT = 'Returns';

/** Published in the transaction that found the conflict: the event bus delivers it after the commit, or never. */
class ExchangeConflictEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly facts: Readonly<Record<string, string | null>>,
  ) {
    super();
  }
}

/** {@link OpenReturnSignals} as structured logs: ids and codes only. */
@Injectable()
export class ReturnsSignals implements OpenReturnSignals, OnApplicationBootstrap {
  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    // Runs once per conflict, after its commit: the place to count it (R19).
    this.events.ofType(ExchangeConflictEvent).subscribe(({ facts }) => {
      Logger.warn(JSON.stringify({ event: 'returns.exchange.conflict', ...facts }), LOG_CONTEXT);
    });
  }

  skipped({ businessId }: TenantScope, codOrderId: string, code: OpenSkipReason): void {
    Logger.info(JSON.stringify({ event: 'returns.open.skipped', businessId, codOrderId, code }), LOG_CONTEXT);
  }

  async conflicted(scope: TenantScope, { id, codOrderId, exchangeOrderId }: ReturnRecord): Promise<void> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A conflict is found in a transaction');
    const { businessId } = scope;
    await this.events.publish(
      new ExchangeConflictEvent(ctx, { businessId, returnId: id, codOrderId, exchangeOrderId }),
    );
  }
}
