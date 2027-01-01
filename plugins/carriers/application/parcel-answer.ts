import {
  type CarrierAdapter,
  carrierIdSchema,
  linesAndPackedGoodsOf,
  type ParcelInput,
  type ParcelOutcome,
  type TenantScope,
} from '@cod/shared';
import { type ExchangeCarrier, exchangedParcelOf } from '../domain/exchanged-parcel';
import { type ExchangeSources, parcelInputOf } from '../domain/parcel-input';
import type { CarrierAccountRecord } from '../domain/ports/account-store.port';
import type { DispatchOrderFacts, ParcelProducts } from '../domain/ports/dispatch-orders.port';
import type { AcceptedParcel, OrderParcels } from '../domain/ports/dispatch-job.port';
import type { ReturnedGoods } from '../domain/ports/returned-goods.port';

type Accepted = Extract<ParcelOutcome, { kind: 'accepted' }>;

/** What we keep of a yes, or null when it names no parcel we could follow. */
export function acceptedOf({ trackingNumber, carrierParcelId, awaitingValidation }: Accepted): AcceptedParcel | null {
  const number = carrierIdSchema.safeParse(trackingNumber);
  if (!number.success) return null;
  return {
    trackingNumber: number.data,
    carrierParcelId: carrierIdSchema.safeParse(carrierParcelId).data ?? null,
    trackingStatus: awaitingValidation ? 'awaiting-validation' : 'to-desk',
  };
}

/** What the parcel of an order is read from. */
export interface InputPorts {
  readonly products: ParcelProducts;
  readonly returnedGoods: ReturnedGoods;
  readonly parcels: Pick<OrderParcels, 'ofOrders'>;
}

/**
 * The order as its parcel is asked of the carrier, all of it read now. Null for an exchange that must not leave: no
 * parcel or no goods to take back. `asSent` reads it as a parcel already at the carrier was built
 * ({@link ReturnedGoods.of}).
 */
export async function inputOf(
  ports: InputPorts,
  scope: TenantScope,
  parcel: {
    readonly reference: string;
    readonly order: DispatchOrderFacts;
    readonly account: CarrierAccountRecord;
    readonly adapter: CarrierAdapter | undefined;
    readonly asSent?: boolean;
  },
): Promise<ParcelInput | null> {
  const { reference, order, account, adapter, asSent = false } = parcel;
  const exchange = await exchangeOf(ports, scope, order, { accountId: account.id, adapter, asSent });
  if (exchange === null && order.exchange !== null) return null;
  const ids = [...linesAndPackedGoodsOf(order.items), ...(exchange?.returned ?? [])].flatMap(({ productId }) =>
    productId === null ? [] : [productId],
  );
  const products = await ports.products.of(scope, order.storeId, ids);
  return parcelInputOf({ reference, order, account, products, exchange });
}

/** Null for an ordinary order, and for an exchange that must not leave. */
async function exchangeOf(
  { parcels, returnedGoods }: InputPorts,
  scope: TenantScope,
  { id, storeId, exchange }: DispatchOrderFacts,
  carrier: ExchangeCarrier & { readonly asSent: boolean },
): Promise<ExchangeSources | null> {
  if (exchange === null) return null;
  const { originalId, goodsValue } = exchange;
  const parcel = exchangedParcelOf(exchange, await parcels.ofOrders(scope, [originalId]), carrier);
  if (parcel === null) return null;
  const returned = await returnedGoods.of(scope, storeId, { originalId, exchangeId: id, asSent: carrier.asSent });
  return returned.length === 0 ? null : { parcel, returned, goodsValue };
}

/**
 * The version the row keeps once a create starts. A later create of another version leaves none: either create may have
 * made the parcel, so no version may pass for it, not even the first one once the order is edited back (issue 691).
 */
export function createHashOf(
  { callStartedAt, inputHash }: { readonly callStartedAt: Date | null; readonly inputHash: string | null },
  hash: string,
): { readonly inputHash?: string | null } {
  if (callStartedAt === null) return { inputHash: hash };
  return inputHash === hash ? {} : { inputHash: null };
}

/**
 * Which version of the order a create's yes is of. The one before it, when the parcel may be an earlier call's: the
 * adapter says it was there already, or the carrier dedupes and there was such a call (issue 691).
 */
export function versionOf(
  outcome: ParcelOutcome | undefined,
  { capabilities }: CarrierAdapter,
  sent: { readonly callStartedAt: Date | null; readonly inputHash: string | null; readonly hash: string },
): string | null {
  if (outcome?.kind !== 'accepted') return sent.hash;
  const isEarlier =
    outcome.alreadyExisted === true || (capabilities.idempotentReference && sent.callStartedAt !== null);
  return isEarlier ? sent.inputHash : sent.hash;
}
