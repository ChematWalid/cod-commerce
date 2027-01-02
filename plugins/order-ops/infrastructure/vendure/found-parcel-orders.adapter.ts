import {
  asOperationContext,
  CodOrderReader,
  FoundOrderPlacer,
  type OrderUnits,
  type PlacedFoundOrder,
  sentItemsOf,
  sentUnitsOf,
} from '@cod/plugin-order-intake';
import { type SentOrder, type TenantScope, toStoreId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { isGraphQlErrorResult, OrderService, type RequestContext } from '@vendure/core';
import type {
  FoundParcelOrder,
  FoundParcelOrdersPort,
  FoundParcelToOrder,
} from '../../application/dispatch/found-parcel-orders.port';
import {
  type DispatchOrder,
  type OpenedOrder,
  ORDER_DISPATCH,
  type OrderDispatchPort,
} from '../../application/dispatch/order-dispatch.port';
import { ORDER_TIMELINE_WRITER } from '../../application/order-timeline-writer';
import { SYSTEM_ACTION } from '../../domain/order-moves';
import type { OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import { TypeOrmManualDiscounts } from '../discounts/manual-discount.repository';
import { OrderStoreChannels } from '../order-store-channels';
import { refusedBy } from './dispatch-target';
import { RegisteredFoundExchanges } from './found-exchange.registry';
import { FulfilmentOpening } from './fulfilment-opening';
import { withOrderOpsAction } from './order-ops-action.context';
import { OrderStockHold } from './order-stock-hold';

const unitsOf = (sent: SentOrder): OrderUnits => ({
  lines: sentUnitsOf(sent).map(({ variantId, quantity }) => ({ productVariantId: variantId, quantity })),
});

@Injectable()
export class FoundParcelOrders implements FoundParcelOrdersPort {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly rows: CodOrderReader,
    private readonly stores: OrderStoreChannels,
    private readonly orders: OrderService,
    private readonly opening: FulfilmentOpening,
    private readonly stock: OrderStockHold,
    private readonly placer: FoundOrderPlacer,
    private readonly discounts: TypeOrmManualDiscounts,
    private readonly exchanges: RegisteredFoundExchanges,
    @Inject(ORDER_DISPATCH) private readonly dispatch: OrderDispatchPort,
    @Inject(ORDER_TIMELINE_WRITER) private readonly timeline: OrderTimelineWriter,
  ) {}

  async lockExchanged(scope: TenantScope, order: DispatchOrder): Promise<void> {
    const codOrderId = await this.exchangedBy(scope, order);
    if (codOrderId !== null) await this.dispatch.lock(scope, { ...order, codOrderId });
  }

  private async exchangedBy(scope: TenantScope, { codOrderId, storeId }: DispatchOrder): Promise<string | null> {
    const order = await this.rows.findById(scope, [storeId], codOrderId);
    return order?.exchange?.ofOrderId ?? null;
  }

  async sentWith(scope: TenantScope, { codOrderId, storeId, fulfilmentId }: OpenedOrder): Promise<SentOrder | null> {
    const row = await this.rows.findForEdit(scope, codOrderId);
    if (row === null || row.storeId !== storeId) return null;
    const onStore = await this.stores.onStore(scope, storeId);
    const order = await this.orders.findOne(onStore, row.orderId);
    const target = { onStore, orderId: row.orderId };
    if (order === undefined || !(await this.opening.holdsUnitsOf(target, order, fulfilmentId))) return null;
    const { total, discountTotal, shippingPriceSource, wilayaCode, communeOns, deliveryType } = row;
    const discounts = await this.discounts.listOf(scope, { id: codOrderId, storeId });
    return {
      ...{ total, discountTotal, shippingPriceSource, wilayaCode, communeOns, deliveryType },
      ...{ items: sentItemsOf(row.items, row.recordedContents), hasDiscount: row.hasDiscount },
      shipping: order.customFields.quotedShipping ?? order.shippingWithTax,
      quoteDiscounts: order.customFields.quoteDiscounts ?? null,
      manualDiscounts: discounts.map(({ amount, actorId }) => ({ amount, actorId })),
    };
  }

  async canMake(scope: TenantScope, storeId: string, sent: SentOrder): Promise<boolean> {
    return this.placer.canPlace(asOperationContext(await this.stores.onStore(scope, storeId)), sent);
  }

  async make(scope: TenantScope, found: FoundParcelToOrder): Promise<FoundParcelOrder> {
    const onStore = await this.stores.onStore(scope, found.storeId);
    return this.stock.withUnitsAtHand(onStore, unitsOf(found.sent), async (shortages) => {
      const placed = await this.place(onStore, scope, found);
      await this.followExchange(scope, placed.codOrderId, found);
      await this.confirm(onStore, placed.orderId);
      const fulfilmentId = await this.open(scope, placed.codOrderId, found);
      await this.record(scope, placed, found);
      const short = shortages.filter(({ takesOrdersWhenOut }) => !takesOrdersWhenOut);
      const { codOrderId, orderId, orderNumber } = placed;
      return {
        codOrderId,
        orderId,
        orderNumber,
        fulfilmentId,
        shortVariantIds: short.map(({ variantId }) => String(variantId)),
      };
    });
  }

  private place(
    onStore: RequestContext,
    { businessId }: TenantScope,
    { storeId, originalId, sent, carrierAccountId }: FoundParcelToOrder,
  ): Promise<PlacedFoundOrder> {
    return this.placer.place(asOperationContext(onStore), {
      scope: { businessId, storeId: toStoreId(storeId) },
      ...{ originalId, sent, carrierAccountId, placedAt: new Date() },
    });
  }

  private async followExchange(
    scope: TenantScope,
    exchangeId: string,
    { storeId, originalId: sentForId }: FoundParcelToOrder,
  ): Promise<void> {
    if ((await this.exchangedBy(scope, { codOrderId: sentForId, storeId })) === null) return;
    await this.exchanges.follow(scope, { storeId, sentForId, exchangeId });
  }

  private async confirm(onStore: RequestContext, orderId: string): Promise<void> {
    const result = await withOrderOpsAction({ ...SYSTEM_ACTION, orderId }, () =>
      this.orders.transitionToState(onStore, orderId, 'Confirmed'),
    );
    if (isGraphQlErrorResult(result)) throw refusedBy('confirm', orderId, result);
  }

  private async open(
    scope: TenantScope,
    codOrderId: string,
    { storeId, trackingNumber, originId }: FoundParcelToOrder,
  ): Promise<string> {
    const opening = await this.dispatch.open(scope, { codOrderId, storeId, trackingNumber, originId });
    if (opening.kind === 'refused') {
      throw new Error(`The order ${codOrderId} of a found parcel did not open: ${opening.reason}`);
    }
    return opening.fulfilmentId;
  }

  private async record(
    scope: TenantScope,
    { codOrderId, isStreetLeftOut }: PlacedFoundOrder,
    { storeId, originalId, sent }: FoundParcelToOrder,
  ): Promise<void> {
    for (const discount of sent.manualDiscounts) {
      await this.discounts.add(scope, { ...discount, storeId, codOrderId, note: '' });
    }
    const row = { storeId, kind: 'edit', actorKind: 'system' } as const;
    const changedFields = ['madeForFoundParcel', ...(isStreetLeftOut ? ['streetOmitted'] : [])];
    await this.timeline.append(scope, { ...row, codOrderId, payload: { changedFields } });
    await this.timeline.append(scope, {
      ...{ ...row, codOrderId: originalId },
      payload: { changedFields: ['foundParcelOrder'] },
    });
  }
}
