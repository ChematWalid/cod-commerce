import {
  type CodOrderEditSource,
  CodOrderProjector,
  CodOrderReader,
  FixedOrderLinesError,
} from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { DashboardOrderClient, QuoteRequestInput, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { EditableOrder, EditedOrderFields, OrderEditProjection } from '../../application/edit/ports';
import type { NewEditItem, StoredEditItem } from '../../domain/edit/cart';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderEditRefusedError } from '../../domain/edit/errors';
import { OrderNotFoundError } from '../../domain/errors';
import { RegisteredLiveParcels } from '../live-parcel.registry';
import { actionContextOf, OrderStoreChannels } from '../order-store-channels';

/** The engine prices an order on its placement's channel; an integration's orders price as the dashboard's. */
// shortcut: integrations have no pricing channel of their own yet; give them one when P8 adds integration offers.
const PRICING_CHANNEL_OF: Readonly<Record<CodOrderEditSource['channel'], QuoteRequestInput['channel']>> = {
  storefront: 'storefront',
  dashboard: 'dashboard',
  integration: 'dashboard',
};

const editableOf = (
  row: CodOrderEditSource,
  parcels: Pick<EditableOrder, 'hasParcelInDoubt' | 'hasUnsettledParcel'>,
): EditableOrder => ({
  ...parcels,
  id: row.id,
  orderId: row.orderId,
  storeId: row.storeId,
  status: row.status,
  total: row.total,
  discountTotal: row.discountTotal,
  channel: PRICING_CHANNEL_OF[row.channel],
  buyer: {
    customerName: row.customerName,
    phoneE164: row.phoneE164,
    wilayaCode: row.wilayaCode as DashboardOrderClient['wilayaCode'],
    communeOns: String(row.communeOns),
    address: row.address,
    deliveryType: row.deliveryType === 'stopdesk' ? 'stopdesk' : 'home',
    buyerNote: row.buyerNote,
  },
  shippingPriceSource: row.shippingPriceSource ?? 'quote',
  appliedOffers: row.appliedOffers,
  buyerOrdersBefore: row.buyerOrdersBefore,
  hasFixedLines: row.hasFixedLines,
  isExchange: row.isExchange,
  isForFoundParcel: row.isForFoundParcel,
  items: row.items.map((item): StoredEditItem => ({ ...item, kind: item.kind ?? null })),
  recordedContents: row.recordedContents,
});

/** {@link OrderEditProjection} over intake's reader and projector (D4310), in the caller's transaction. */
@Injectable()
export class CodOrderEditProjection implements OrderEditProjection {
  constructor(
    private readonly reader: CodOrderReader,
    private readonly projector: CodOrderProjector,
    private readonly stores: OrderStoreChannels,
    private readonly parcels: RegisteredLiveParcels,
  ) {}

  async find(scope: TenantScope, id: string): Promise<EditableOrder | null> {
    const row = await this.reader.findForEdit(scope, id);
    if (row === null) return null;
    const hasParcelInDoubt = await this.parcels.hasInDoubt(scope, id);
    return editableOf(row, { hasParcelInDoubt, hasUnsettledParcel: await this.parcels.hasUnsettled(scope, id) });
  }

  async save(
    scope: TenantScope,
    id: string,
    fields: EditedOrderFields,
    items: readonly NewEditItem[] | null,
  ): Promise<void> {
    const { buyer, ...money } = fields;
    const tenant = new RequestTenantScope(actionContextOf(scope), scope.businessId);
    const edited = {
      ...money,
      offerIds: [...money.offerIds],
      appliedOffers: [...money.appliedOffers],
      wilayaCode: buyer.wilayaCode,
      communeOns: Number(buyer.communeOns),
      deliveryType: buyer.deliveryType,
      phoneE164: buyer.phoneE164,
      customerName: buyer.customerName,
      address: buyer.address,
      buyerNote: buyer.buyerNote,
    };
    const saved = await this.projector.applyEdit(tenant, id, edited, items).catch((error: unknown) => {
      if (error instanceof FixedOrderLinesError) throw new OrderEditRefusedError(C.ORDER_NOT_EDITABLE);
      throw error;
    });
    if (!saved) throw new OrderNotFoundError();
  }

  async relinkGuest(scope: TenantScope, storeId: string, id: string, phoneE164: string): Promise<void> {
    const onStore = await this.stores.onStore(scope, storeId);
    const relinked = await this.projector.relinkGuest(new RequestTenantScope(onStore, scope.businessId), id, phoneE164);
    if (!relinked) throw new OrderNotFoundError();
  }
}
