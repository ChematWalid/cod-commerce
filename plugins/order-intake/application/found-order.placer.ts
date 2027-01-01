import type { SentOrder } from '@cod/shared';
import { buildRequestOf, foundOrderOf, type FoundOrderSource, isStreetLeftOut } from '../domain/found-order';
import type { IntakeScope } from '../domain/intake';
import type { CodOrderStore } from '../domain/ports/cod-order-store.port';
import type { OrderNumberPort } from '../domain/ports/intake-effects.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { OrderWriterPort } from '../domain/ports/order-writer.port';
import type { OriginalOrdersPort } from '../domain/ports/original-orders.port';
import type { RowIdPort } from '../domain/ports/row-ids.port';
import type { SentLinesPort } from '../domain/ports/sent-lines.port';
import { goodsLineOf, quotedLineOf, recordedPackOf, sentVariantIdsOf } from '../domain/sent-order';
import type { OrderGoodsWriter } from './order-goods.writer';

export interface FoundOrderPorts {
  readonly originals: OriginalOrdersPort;
  readonly lines: SentLinesPort;
  readonly writer: Pick<OrderWriterPort, 'arrangeOrder' | 'addCodPayment' | 'transitionPending' | 'setOrderNumber'>;
  readonly goods: Pick<OrderGoodsWriter, 'write'>;
  readonly orders: Pick<CodOrderStore, 'insertOrder' | 'bumpCounter'>;
  readonly numbers: OrderNumberPort;
  readonly ids: RowIdPort;
}

export interface FoundOrderRequest extends Omit<FoundOrderSource, 'original'> {
  readonly originalId: string;
}

export interface PlacedFoundOrder {
  readonly codOrderId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly isStreetLeftOut: boolean;
}

/** Places the order of a parcel that left already, from what it was sent with. */
export class FoundOrderPlacer {
  constructor(private readonly ports: FoundOrderPorts) {}

  canPlace(ctx: OperationContext, sent: SentOrder): Promise<boolean> {
    return this.ports.lines.areAllInStore(ctx, sentVariantIdsOf(sent));
  }

  async place(ctx: OperationContext, { originalId, ...request }: FoundOrderRequest): Promise<PlacedFoundOrder> {
    const { scope, sent } = request;
    const source = { ...request, original: await this.ports.originals.find(ctx, scope, originalId) };
    const items = sent.items.map((item) => ({ ...item, id: this.ports.ids.next() }));
    const orderId = await this.ports.lines.openOrder(ctx, sent.items.map(quotedLineOf));
    const goods = { scope, orderId, lines: items.map(goodsLineOf), recorded: sent.items.flatMap(recordedPackOf) };
    await this.ports.goods.write(ctx, goods, this.ports.lines);
    const built = await this.ports.writer.arrangeOrder(ctx, orderId, buildRequestOf(source));
    const orderNumber = await this.numbered(ctx, scope, orderId);
    const codOrderId = await this.ports.orders.insertOrder(ctx, foundOrderOf(source, items, built, orderNumber));
    await this.ports.orders.bumpCounter(ctx, scope, 'Pending');
    return { codOrderId, orderId, orderNumber, isStreetLeftOut: isStreetLeftOut(source) };
  }

  private async numbered(ctx: OperationContext, scope: IntakeScope, orderId: string): Promise<string> {
    const { writer, numbers } = this.ports;
    await writer.addCodPayment(ctx, orderId);
    await writer.transitionPending(ctx, orderId);
    const orderNumber = await numbers.next(ctx, scope.businessId);
    await writer.setOrderNumber(ctx, orderId, orderNumber);
    return orderNumber;
  }
}
