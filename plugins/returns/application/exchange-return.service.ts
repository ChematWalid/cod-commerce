import { type ProcessReturnBody, RETURN_ERROR_CODES as C, type ReturnKind } from '@cod/shared';
import { failureOf, ReturnRefusalError } from '../domain/errors';
import type { ProcessReturnSignals } from '../domain/ports/return-processing.port';
import type { ReturnedOrders } from '../domain/ports/returned-orders.port';
import type { ReturnsStore } from '../domain/ports/returns-store.port';
import { returnOfExchange } from '../domain/return-state';
import type { OpenReturnService } from './open-return.service';
import type { ProcessedReturnView, ProcessReturnService } from './process-return.service';
import { reachedOrder } from './reached-order';

/** What processing by the exchange works with. */
export interface ExchangeReturnPorts<C> {
  readonly orders: ReturnedOrders<C>;
  readonly returns: Pick<ReturnsStore, 'ofOrder'>;
  readonly signals: Pick<ProcessReturnSignals<C>, 'settled'>;
  readonly now: () => Date;
}

/** Processes the return of an exchange by the exchange order's id (D5312). */
export class ExchangeReturnService<Ctx> {
  constructor(
    private readonly ports: ExchangeReturnPorts<Ctx>,
    private readonly opening: Pick<OpenReturnService<Ctx>, 'openExchange'>,
    private readonly processing: Pick<ProcessReturnService<Ctx>, 'process'>,
  ) {}

  /** @throws {ReturnRefusalError} `NOT_FOUND` for an order out of reach or that is no exchange, or as `process` does. */
  async process(ctx: Ctx, exchangeOrderId: string, body: ProcessReturnBody): Promise<ProcessedReturnView> {
    const returnId = await this.returnOf(ctx, exchangeOrderId);
    return this.processing.process(ctx, returnId, body);
  }

  /** The return of the exchange. A failure here is counted as a processing one: `process` never hears of it. */
  private async returnOf(ctx: Ctx, exchangeOrderId: string): Promise<string> {
    const { orders, returns, now, signals } = this.ports;
    let known: { readonly kind: ReturnKind; readonly codOrderId: string } | undefined;
    const find = orders.run(ctx, 'orders.returns.process', async (caller) => {
      const { id, storeId, exchangeOfOrderId } = await reachedOrder(orders, caller, exchangeOrderId, { lock: false });
      if (exchangeOfOrderId === null) throw new ReturnRefusalError(C.NOT_FOUND);
      known = { kind: 'exchange', codOrderId: id };
      // Its delivery may not have been heard of yet; what that settles is true whatever becomes of this request.
      await this.opening.openExchange(caller.scope, { codOrderId: id, storeId, parcelId: null, at: now() });
      const own = returnOfExchange(await returns.ofOrder(caller.scope, exchangeOfOrderId), id);
      if (own === undefined) throw new ReturnRefusalError(C.NOT_FOUND);
      return own.id;
    });
    return find.catch((error: unknown) => {
      signals.settled(ctx, undefined, 'single', { ...failureOf(error), ...known });
      throw error;
    });
  }
}
