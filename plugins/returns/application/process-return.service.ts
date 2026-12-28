import {
  type BulkProcessBody,
  type ProcessReturnBody,
  RETURN_ERROR_CODES as C,
  type ReturnKind,
  type ReturnLine,
  type TenantScope,
  goodsPlaceOf,
} from '@cod/shared';
import { failureOf, ReturnRefusalError } from '../domain/errors';
import type {
  CarrierParcels,
  ProcessedReturn,
  ProcessMode,
  ProcessReturnSignals,
  ReturnEvents,
  ReturnNotes,
} from '../domain/ports/return-processing.port';
import type { ReturnCaller, ReturnedOrders, ReturnJournal } from '../domain/ports/returned-orders.port';
import type { ArrivedGoods, ReturnedStock } from '../domain/ports/returned-stock.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import { splitOf, totalsOf, wholeOf } from '../domain/split';
import { reachedOrder } from './reached-order';
import type { ReturnSettlement } from './return-settlement';

/** What processing returns works with. */
export interface ProcessReturnPorts<C> {
  readonly orders: ReturnedOrders<C>;
  readonly returns: ReturnsStore;
  readonly journal: ReturnJournal;
  readonly notes: ReturnNotes;
  readonly parcels: CarrierParcels;
  readonly events: ReturnEvents;
  readonly stock: Pick<ReturnedStock, 'processed'>;
  readonly signals: ProcessReturnSignals<C>;
  readonly now: () => Date;
}

/** What the API answers for a processed return. */
export interface ProcessedReturnView {
  readonly id: string;
  readonly lines: readonly ReturnLine[];
}

/** One request: how the expected units split, and the team's notes. */
interface ProcessRequest {
  readonly mode: ProcessMode;
  readonly split: (expected: ReturnRecord['items']) => readonly ReturnLine[];
  readonly notes?: string | undefined;
}

const goodsOf = ({ record, lines, at }: ProcessedReturn): ArrivedGoods => {
  const { id: returnId, codOrderId, storeId, parcelId } = record;
  return { returnId, codOrderId, storeId, parcelId, lines, at };
};

export class ProcessReturnService<Ctx> {
  constructor(
    private readonly ports: ProcessReturnPorts<Ctx>,
    private readonly settlement: ReturnSettlement,
  ) {}

  /**
   * Processes return `returnId` as `body` says what arrived.
   *
   * @throws {ReturnRefusalError} `NOT_FOUND`, `ALREADY_PROCESSED`, `NOT_RETURNED` or `QUANTITY_INVALID`.
   * @throws {DomainError} order-ops' comment limit or lock conflict. Nothing is written whatever is thrown.
   */
  process(ctx: Ctx, returnId: string, { products, notes }: ProcessReturnBody): Promise<ProcessedReturnView> {
    return this.settle(ctx, returnId, { mode: 'single', split: (expected) => splitOf(expected, products), notes });
  }

  /** Processes return `returnId` with every expected unit arrived and going one way (D5306); throws as `process` does. */
  processWhole(ctx: Ctx, returnId: string, outcome: BulkProcessBody['outcome']): Promise<ProcessedReturnView> {
    return this.settle(ctx, returnId, { mode: 'bulk', split: (expected) => wholeOf(expected, outcome) });
  }

  private settle(ctx: Ctx, returnId: string, request: ProcessRequest): Promise<ProcessedReturnView> {
    const { orders, signals } = this.ports;
    return signals.processing(async () => {
      let kind: ReturnKind | undefined;
      const read = (found: ReturnRecord): void => {
        kind = found.kind;
      };
      const { record, lines } = await orders
        .run(ctx, 'orders.returns.process', (caller) => this.processAs(caller, returnId, request, read))
        .catch((error: unknown) => {
          signals.settled(ctx, returnId, request.mode, { ...failureOf(error), kind });
          throw error;
        });
      const done = { codOrderId: record.codOrderId, kind: record.kind, units: totalsOf(lines) };
      signals.settled(ctx, returnId, request.mode, { outcome: 'ok', ...done });
      return { id: returnId, lines };
    });
  }

  private async processAs(
    caller: ReturnCaller,
    returnId: string,
    { split, notes }: ProcessRequest,
    read: (found: ReturnRecord) => void,
  ): Promise<ProcessedReturn> {
    const { scope } = caller;
    const { orders, returns, journal, events } = this.ports;
    const found = await returns.find(scope, returnId);
    if (found === null) throw new ReturnRefusalError(C.NOT_FOUND);
    read(found);
    const order = await reachedOrder(orders, caller, found.codOrderId, { lock: true });
    const actorId = await orders.actorOf(scope);
    if (actorId === null) throw new Error('A return is processed by an administrator');
    const at = this.ports.now();
    // Read again under the lock: an exchange's lost event is settled here, and a parcel may have been named meanwhile.
    const heard = (await this.settlement.settlePlanned(scope, order)).find(({ id }) => id === returnId);
    // A refusal below undoes that settlement too; nothing is lost, since every flow that writes settles it again.
    if (heard === undefined) throw new ReturnRefusalError(C.NOT_FOUND);
    const record = { ...heard, state: 'processed', parcelId: await this.parcelOf(scope, heard) } as const;
    const isWithBuyer = heard.kind === 'undelivered' && goodsPlaceOf(order) === 'delivered';
    if (isWithBuyer || !(await returns.claim(scope, returnId, { at, actorId, parcelId: record.parcelId }))) {
      throw new ReturnRefusalError(heard.state === 'processed' ? C.ALREADY_PROCESSED : C.NOT_RETURNED);
    }
    const lines = split(record.items);
    const processed: ProcessedReturn = { record, order, lines, at };
    await returns.addLines(scope, record, lines);
    if (notes !== undefined) await this.ports.notes.add(caller, order.id, notes, at);
    await journal.moved(scope, record, { actorId, units: totalsOf(lines) });
    await journal.asked(scope, record);
    await events.processed(scope, processed);
    await this.settlement.openWaiting(scope, order);
    await this.ports.stock.processed(scope, goodsOf(processed));
    return processed;
  }

  /** The parcel that brought the goods: a published event is never corrected, so one not heard of yet is looked up (R20). */
  private async parcelOf(
    scope: TenantScope,
    { kind, parcelId, codOrderId, exchangeOrderId }: ReturnRecord,
  ): Promise<string | null> {
    if (parcelId !== null || kind === 'after-delivery') return parcelId;
    return this.ports.parcels.takenOf(scope, exchangeOrderId ?? codOrderId);
  }
}
