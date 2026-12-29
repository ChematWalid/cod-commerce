import { type ArrivedFirstBody, RETURN_ERROR_CODES as C } from '@cod/shared';
import { canChooseFirst, withFound } from '../domain/arrived';
import { failureOf, ReturnRefusalError } from '../domain/errors';
import type { AcceptanceEvents } from '../domain/ports/acceptance.port';
import type { ArrivedFirstSignals } from '../domain/ports/return-processing.port';
import type { ReturnCaller, ReturnedOrder, ReturnedOrders, ReturnJournal } from '../domain/ports/returned-orders.port';
import type { ReturnedStock } from '../domain/ports/returned-stock.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import { reachedOrder } from './reached-order';

export interface ArrivedFirstPorts<Ctx> {
  readonly orders: Pick<ReturnedOrders<Ctx>, 'run' | 'find' | 'actorOf'>;
  readonly returns: Pick<ReturnsStore, 'find' | 'linesOf' | 'choose'>;
  readonly stock: Pick<ReturnedStock, 'foundOf'>;
  readonly journal: Pick<ReturnJournal, 'chosen'>;
  readonly events: AcceptanceEvents;
  readonly signals: ArrivedFirstSignals<Ctx>;
  readonly nextId: () => string;
  readonly now: () => Date;
}

export interface ArrivedFirstView extends ArrivedFirstBody {
  readonly id: string;
}

export class ArrivedFirstService<Ctx> {
  constructor(private readonly ports: ArrivedFirstPorts<Ctx>) {}

  async choose(ctx: Ctx, returnId: string, body: ArrivedFirstBody): Promise<ArrivedFirstView> {
    const { orders, signals } = this.ports;
    const { codOrderId, isChanged } = await orders
      .run(ctx, 'orders.returns.process', (caller) => this.chooseAs(caller, returnId, body))
      .catch((error: unknown) => {
        signals.arrivedFirstEnded(ctx, returnId, body.first, failureOf(error));
        throw error;
      });
    const outcome = isChanged ? 'ok' : 'unchanged';
    signals.arrivedFirstEnded(ctx, returnId, body.first, { outcome, codOrderId, variantId: body.variantId });
    return { id: returnId, ...body };
  }

  private async chooseAs(caller: ReturnCaller, returnId: string, body: ArrivedFirstBody) {
    const { scope } = caller;
    const { returns, stock } = this.ports;
    const { codOrderId } = await this.returnOf(caller, returnId);
    const order = await reachedOrder(this.ports.orders, caller, codOrderId, { lock: true });
    const record = await this.returnOf(caller, returnId);
    const lines = await returns.linesOf(scope, returnId);
    const line = lines.find(({ variantId }) => variantId === body.variantId);
    if (record.state !== 'processed' || line === undefined) throw new ReturnRefusalError(C.NOTHING_TO_CHOOSE);
    const found = await stock.foundOf(scope, { returnId, storeId: order.storeId, lines });
    if (!canChooseFirst(record.items, withFound(line, found))) {
      throw new ReturnRefusalError(C.NOTHING_TO_CHOOSE);
    }
    const isPaidFirst = body.first === 'paid';
    if (line.isPaidFirst === isPaidFirst) return { codOrderId, isChanged: false };
    await returns.choose(scope, { returnId, variantId: body.variantId, isPaidFirst });
    await this.tell(caller, order, record, body);
    return { codOrderId, isChanged: true };
  }

  private async tell({ scope }: ReturnCaller, order: ReturnedOrder, record: ReturnRecord, body: ArrivedFirstBody) {
    const { orders, journal, events, nextId, now } = this.ports;
    await journal.chosen(scope, record, { ...body, actorId: await orders.actorOf(scope) });
    await events.accepted(scope, { changeId: nextId(), at: now(), order, standing: order });
  }

  private async returnOf({ scope }: ReturnCaller, returnId: string): Promise<ReturnRecord> {
    const found = await this.ports.returns.find(scope, returnId);
    if (found === null) throw new ReturnRefusalError(C.NOT_FOUND);
    return found;
  }
}
