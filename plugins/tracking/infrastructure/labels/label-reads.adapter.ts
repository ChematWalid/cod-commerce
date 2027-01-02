import { CarrierShipments, ParcelRepository } from '@cod/plugin-carriers';
import { type ProductParcelFacts, ProductParcelFactsReader } from '@cod/plugin-catalog';
import { TOWN_DIRECTORY, type TownDirectory } from '@cod/plugin-geo';
import { type CodOrderDispatchGoods, CodOrderDispatchReader, type CodOrderForDispatch } from '@cod/plugin-order-intake';
import { nationalPhoneOf } from '@cod/plugin-order-ops';
import { isWilayaCode, linesAndPackedGoodsOf, type TenantScope, WILAYAS } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { keptItemsOf, type OrderedItem } from '../../domain/labels/label-model';
import type { CarrierLabelRef, LabelledParcel, LabelReads } from '../../domain/ports/labels.port';

type Parcel = Awaited<ReturnType<ParcelRepository['ofOrders']>>[number];
type Facts = ReadonlyMap<string, ProductParcelFacts>;

/** A dispatched parcel has a number; one on its way there is refused before its label is read. */
const carrierLabelOf = ({ carrierAccountId, reference, trackingNumber, carrierParcelId }: Parcel): CarrierLabelRef => ({
  accountId: carrierAccountId,
  parcel: { reference, trackingNumber: trackingNumber ?? reference, carrierParcelId },
});

/** {@link LabelReads}: the parcel is carriers', the buyer and lines are `cod_order`'s, never the Vendure order's. */
@Injectable()
export class LabelReadsAdapter implements LabelReads {
  // eslint-disable-next-line max-params -- wiring: one argument per source of a label
  constructor(
    private readonly parcels: ParcelRepository,
    private readonly orders: CodOrderDispatchReader,
    private readonly shipments: CarrierShipments,
    private readonly products: ProductParcelFactsReader,
    @Inject(TOWN_DIRECTORY) private readonly towns: TownDirectory,
  ) {}

  async of(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, LabelledParcel>> {
    const live = (await this.parcels.ofOrders(scope, codOrderIds)).filter(
      ({ state }) => state === 'dispatched' || state === 'dispatching',
    );
    const storeIds = [...new Set(live.map(({ storeId }) => storeId))];
    const orders = await this.orders.findForDispatch(scope, storeIds, codOrderIds);
    const facts = new Map<string, Facts>();
    // One by one, here and below: they share the transaction's one connection.
    for (const storeId of storeIds)
      facts.set(storeId, await this.products.of(scope, storeId, productsIn(orders, storeId)));
    const found = new Map<string, LabelledParcel>();
    for (const order of orders) {
      const parcel = live.find(({ codOrderId }) => codOrderId === order.id);
      if (parcel === undefined) continue;
      found.set(order.id, await this.labelled(scope, order, parcel, facts.get(order.storeId) ?? new Map()));
    }
    return found;
  }

  private async labelled(
    scope: TenantScope,
    order: CodOrderForDispatch,
    parcel: Parcel,
    facts: Facts,
  ): Promise<LabelledParcel> {
    const carrier = await this.shipments.of(scope, parcel.carrierAccountId);
    const { recipient } = order;
    return {
      dispatching: parcel.state === 'dispatching',
      carrierLabel: carrier?.ownLabel === true ? carrierLabelOf(parcel) : null,
      label: {
        carrier: carrier?.name ?? '',
        orderNumber: order.orderNumber ?? order.id,
        orderedAt: order.createdAt,
        trackingNumber: parcel.trackingNumber ?? parcel.reference,
        recipient: recipient.name,
        phone: nationalPhoneOf(recipient.phoneE164),
        ...(await this.placeOf(recipient)),
        address: recipient.address,
        collect: order.collect,
        openingAllowed: parcel.openingAllowed,
        items: keptItemsOf(
          order.items.map((item) => ({
            ...labelGoodsOf(item, facts),
            components: item.components.map((packed) => labelGoodsOf(packed, facts)),
          })),
        ),
      },
    };
  }

  /** Names in the Latin script, as carriers sort parcels by. */
  private async placeOf({
    wilayaCode,
    communeOns,
  }: CodOrderForDispatch['recipient']): Promise<{ wilaya: string; commune: string }> {
    const town = isWilayaCode(wilayaCode) ? await this.towns.townOf(wilayaCode, communeOns) : undefined;
    const wilaya = WILAYAS.find(({ code }) => code === wilayaCode)?.names?.fr;
    return { wilaya: `${wilayaCode} ${wilaya ?? ''}`.trim(), commune: town?.name ?? String(communeOns) };
  }
}

const labelGoodsOf = (
  { productId, label, quantity, refusedQuantity }: CodOrderDispatchGoods,
  facts: Facts,
): Omit<OrderedItem, 'components'> => ({
  label: facts.get(productId ?? '')?.nameInDelivery ?? label,
  quantity,
  refusedQuantity,
});

const productsIn = (orders: readonly CodOrderForDispatch[], storeId: string): string[] =>
  orders
    .filter((order) => order.storeId === storeId)
    .flatMap(({ items }) => linesAndPackedGoodsOf(items).flatMap(({ productId }) => productId ?? []));
