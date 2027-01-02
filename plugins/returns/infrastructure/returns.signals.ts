import { requestContextOf, tenantOf } from '@cod/plugin-tenancy';
import type { ArrivedFirst, ReturnKind, TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import { RETURNS_METER_NAME, RETURNS_SPANS } from '../domain/constants';
import { failureOf, faultOf } from '../domain/errors';
import type { AcceptanceAction, AcceptanceEnd, AcceptanceSignals } from '../domain/ports/acceptance.port';
import type { ExchangeEnd, ExchangeSignals } from '../domain/ports/exchanges.port';
import type {
  ArrivedFirstEnd,
  ArrivedFirstSignals,
  ProcessMode,
  ProcessOutcome,
  ProcessReturnSignals,
} from '../domain/ports/return-processing.port';
import type { OpenFailure, OpenReturnSignals, OpenSkipReason } from '../domain/ports/returned-orders.port';
import type { ReturnedStockSignals, StockedReturn, StockMove } from '../domain/ports/returned-stock.port';
import type { ReturnRecord } from '../domain/ports/returns-store.port';
import { ReturnsMeter } from './returns.meter';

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

const ACCEPTANCE_EVENTS: Readonly<Record<AcceptanceEnd['outcome'], string>> = {
  ok: 'returns.acceptance_changed',
  unchanged: 'returns.acceptance_unchanged',
  refused: 'returns.acceptance_refused',
  failed: 'returns.acceptance_failed',
};

const ARRIVED_FIRST_EVENTS: Readonly<Record<ArrivedFirstEnd['outcome'], string>> = {
  ok: 'returns.arrived_first_chosen',
  unchanged: 'returns.arrived_first_unchanged',
  refused: 'returns.arrived_first_refused',
  failed: 'returns.arrived_first_failed',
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

/** Published in the transaction that opened a return, delivered after its commit like the conflict. */
class ReturnOpenedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly facts: { readonly kind: ReturnKind } & Readonly<Record<string, string>>,
  ) {
    super();
  }
}

class ReturnReversedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly facts: { readonly kind: ReturnKind } & Readonly<Record<string, string>>,
  ) {
    super();
  }
}

/** Runs `work` in an active span named `name`, marked failed when it throws. */
const traced = <T>(name: string, work: () => Promise<T>): Promise<T> =>
  trace.getTracer(RETURNS_METER_NAME).startActiveSpan(name, async (span) => {
    try {
      return await work();
    } catch (error: unknown) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });

/** The request context a change to a return is made in: what ties its signal to the commit. */
function transactionOf(scope: TenantScope): RequestContext {
  const ctx = requestContextOf(scope);
  if (ctx === undefined) throw new Error('A return changes in a transaction');
  return ctx;
}

/** What the use cases tell (ADR 0015): JSON logs of ids, codes and counts, OTel counters and spans. */
@Injectable()
export class ReturnsSignals
  implements
    OpenReturnSignals,
    ProcessReturnSignals<RequestContext>,
    ExchangeSignals<RequestContext>,
    AcceptanceSignals<RequestContext>,
    ArrivedFirstSignals<RequestContext>,
    ReturnedStockSignals,
    OnApplicationBootstrap
{
  private readonly meter = new ReturnsMeter();

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    this.meter.start();
    // Each runs once, after the commit of what it tells: the place to count it (R19).
    this.events.ofType(ExchangeConflictEvent).subscribe(({ facts }) => {
      this.meter.conflicted();
      Logger.warn(JSON.stringify({ event: 'returns.exchange.conflict', ...facts }), LOG_CONTEXT);
    });
    this.events.ofType(ReturnOpenedEvent).subscribe(({ facts }) => {
      this.meter.opened(facts.kind, 'ok');
      Logger.info(JSON.stringify({ event: 'returns.opened', ...facts }), LOG_CONTEXT);
    });
    this.events.ofType(ReturnReversedEvent).subscribe(({ facts }) => {
      this.meter.reversed(facts.kind);
      Logger.info(JSON.stringify({ event: 'returns.reversed', ...facts }), LOG_CONTEXT);
    });
  }

  processing<T>(work: () => Promise<T>): Promise<T> {
    return traced(RETURNS_SPANS.process, async () => {
      const started = Date.now();
      let outcome: ProcessOutcome['outcome'] = 'ok';
      try {
        return await work();
      } catch (error: unknown) {
        outcome = failureOf(error).outcome;
        throw error;
      } finally {
        this.meter.timed((Date.now() - started) / 1000, outcome);
      }
    });
  }

  exchanging<T>(work: () => Promise<T>): Promise<T> {
    return traced(RETURNS_SPANS.exchange, work);
  }

  accepting<T>(work: () => Promise<T>): Promise<T> {
    return traced(RETURNS_SPANS.accept, work);
  }

  acceptanceEnded(ctx: RequestContext, codOrderId: string, action: AcceptanceAction, end: AcceptanceEnd): void {
    this.meter.accepted(action, end.outcome);
    const { outcome, ...facts } = end;
    const event = ACCEPTANCE_EVENTS[outcome];
    const line = JSON.stringify({ event, businessId: tenantOf(ctx).businessId, codOrderId, action, ...facts });
    if (outcome === 'failed') Logger.error(line, LOG_CONTEXT);
    else Logger.info(line, LOG_CONTEXT);
  }

  arrivedFirstEnded(ctx: RequestContext, returnId: string, first: ArrivedFirst, end: ArrivedFirstEnd): void {
    this.meter.arrivedFirst(first, end.outcome);
    const { outcome, ...facts } = end;
    const event = ARRIVED_FIRST_EVENTS[outcome];
    const line = JSON.stringify({ event, businessId: tenantOf(ctx).businessId, returnId, first, ...facts });
    if (outcome === 'failed') Logger.error(line, LOG_CONTEXT);
    else Logger.info(line, LOG_CONTEXT);
  }

  skipped({ businessId }: TenantScope, codOrderId: string, code: OpenSkipReason): void {
    Logger.info(JSON.stringify({ event: 'returns.open.skipped', businessId, codOrderId, code }), LOG_CONTEXT);
  }

  openFailed(failure: OpenFailure): void {
    this.meter.opened(failure.kind, failure.outcome);
    const event = failure.outcome === 'failed' ? 'returns.open.failed' : 'returns.open.refused';
    const line = JSON.stringify({ event, ...failure });
    if (failure.outcome === 'failed') Logger.error(line, LOG_CONTEXT);
    else Logger.info(line, LOG_CONTEXT);
  }

  async opened(scope: TenantScope, { id, codOrderId, kind }: ReturnRecord): Promise<void> {
    const facts = { businessId: scope.businessId, returnId: id, codOrderId, kind };
    await this.events.publish(new ReturnOpenedEvent(transactionOf(scope), facts));
  }

  async reversed(scope: TenantScope, { id, codOrderId, kind }: ReturnRecord): Promise<void> {
    const facts = { businessId: scope.businessId, returnId: id, codOrderId, kind };
    await this.events.publish(new ReturnReversedEvent(transactionOf(scope), facts));
  }

  stockFailed({ businessId }: TenantScope, move: StockMove, goods: readonly StockedReturn[], error: unknown): void {
    this.meter.stockFailed(move);
    for (const { returnId, codOrderId } of goods) {
      const facts = { businessId, returnId, codOrderId, move, ...faultOf(error) };
      Logger.error(JSON.stringify({ event: 'returns.stock.failed', ...facts }), LOG_CONTEXT);
    }
  }

  /** Runs once per return asked for, after its commit or rollback: the place to count it. */
  settled(ctx: RequestContext, returnId: string | undefined, mode: ProcessMode, end: ProcessOutcome): void {
    this.meter.processed(mode, end);
    const { outcome, ...facts } = end;
    const event = PROCESS_EVENTS[outcome];
    const line = JSON.stringify({ event, businessId: tenantOf(ctx).businessId, returnId, mode, outcome, ...facts });
    if (outcome === 'failed') Logger.error(line, LOG_CONTEXT);
    else Logger.info(line, LOG_CONTEXT);
  }

  /** Runs once per exchange asked for, after its commit or rollback: the place to count it. */
  exchangeEnded(ctx: RequestContext, originalId: string, { outcome, ...facts }: ExchangeEnd): void {
    this.meter.exchanged(outcome === 'placed' ? 'ok' : outcome);
    const event = EXCHANGE_EVENTS[outcome];
    const line = JSON.stringify({ event, businessId: tenantOf(ctx).businessId, codOrderId: originalId, ...facts });
    if (outcome === 'failed') Logger.error(line, LOG_CONTEXT);
    else Logger.info(line, LOG_CONTEXT);
  }

  async conflicted(scope: TenantScope, { id, codOrderId, exchangeOrderId }: ReturnRecord): Promise<void> {
    const { businessId } = scope;
    const facts = { businessId, returnId: id, codOrderId, exchangeOrderId };
    await this.events.publish(new ExchangeConflictEvent(transactionOf(scope), facts));
  }
}
