import { requestContextOf, tenantOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import type { ExchangeEnd, ExchangeSignals } from '../domain/ports/exchanges.port';
import type { ProcessMode, ProcessOutcome, ProcessReturnSignals } from '../domain/ports/return-processing.port';
import type { OpenReturnSignals, OpenSkipReason } from '../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../domain/ports/returns-store.port';

const LOG_CONTEXT = 'Returns';

/** The `event` of the log line of a request to process a return, by how it ended. */
const PROCESS_EVENTS: Readonly<Record<ProcessOutcome['outcome'], string>> = {
  ok: 'returns.processed',
  refused: 'returns.process.refused',
  failed: 'returns.process.failed',
};

/** The `event` of the log line of a request to place an exchange, by how it ended. */
const EXCHANGE_EVENTS: Readonly<Record<ExchangeEnd['outcome'], string>> = {
  placed: 'returns.exchange.placed',
  refused: 'returns.exchange.refused',
  failed: 'returns.exchange.failed',
};

/** Published in the transaction that found the conflict: the event bus delivers it after the commit, or never. */
class ExchangeConflictEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly facts: Readonly<Record<string, string | null>>,
  ) {
    super();
  }
}

/** What the use cases tell, as structured logs: ids, codes and counts only. */
@Injectable()
export class ReturnsSignals
  implements
    OpenReturnSignals,
    ProcessReturnSignals<RequestContext>,
    ExchangeSignals<RequestContext>,
    OnApplicationBootstrap
{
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

  /** Runs once per return asked for, after its commit or rollback: the place to count it. */
  settled(ctx: RequestContext, returnId: string, mode: ProcessMode, { outcome, ...facts }: ProcessOutcome): void {
    const event = PROCESS_EVENTS[outcome];
    const line = JSON.stringify({ event, businessId: tenantOf(ctx).businessId, returnId, mode, outcome, ...facts });
    if (outcome === 'failed') Logger.error(line, LOG_CONTEXT);
    else Logger.info(line, LOG_CONTEXT);
  }

  /** Runs once per exchange asked for, after its commit or rollback: the place to count it. */
  exchangeEnded(ctx: RequestContext, originalId: string, { outcome, ...facts }: ExchangeEnd): void {
    const event = EXCHANGE_EVENTS[outcome];
    const line = JSON.stringify({ event, businessId: tenantOf(ctx).businessId, codOrderId: originalId, ...facts });
    if (outcome === 'failed') Logger.error(line, LOG_CONTEXT);
    else Logger.info(line, LOG_CONTEXT);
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
