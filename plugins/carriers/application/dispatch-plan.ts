import {
  CARRIER_ACCOUNT_ERROR_CODES,
  type CarrierAdapter,
  compareLockIds,
  type DispatchFailure,
  type DispatchReason,
  type DispatchRequest,
  type Snowflake,
  type TenantScope,
} from '@cod/shared';
import { CarrierAccountRefusalError } from '../domain/errors';
import { isExchangeBlocked } from '../domain/exchanged-parcel';
import { isLiveParcel, type NewParcel, type ParcelRecord } from '../domain/parcel';
import type { CarrierAccountRecord } from '../domain/ports/account-store.port';
import type { DispatchOrderFacts, DispatchOrders, Places } from '../domain/ports/dispatch-orders.port';
import type { OrderParcels } from '../domain/ports/dispatch-job.port';
import type { DispatchOrigins, LocationSight } from '../domain/ports/dispatch-origins.port';
import type { DispatchAccounts } from '../domain/ports/dispatch-request.port';
import type { DispatchCaller } from '../domain/ports/order-carrier.port';
import type { StockAvailability } from '../domain/ports/stock-availability.port';
import type { UnitsAsSent } from '../domain/ports/doubt.port';
import { type PreflightFacts, refusalOf } from '../domain/preflight';
import { reachesOrder } from '../domain/reach';
import { canReuse, neverMakesASecond, unansweredOf } from '../domain/unanswered';
import type { CarrierAdapterRegistry } from './adapter-registry';
import { type PlannedOrigin, type PlannedOrigins, plannedOrigins } from './requested-origins';

/** What {@link DispatchPlanner} reads; every port joins the caller's transaction. */
export interface PlannerPorts {
  readonly orders: Pick<DispatchOrders, 'placesOf' | 'findForDispatch'>;
  readonly parcels: Pick<OrderParcels, 'ofOrders'>;
  readonly accounts: Pick<DispatchAccounts, 'shareAll'>;
  readonly adapters: Pick<CarrierAdapterRegistry, 'find'>;
  readonly places: Places;
  readonly stock: StockAvailability;
  readonly origins: Pick<DispatchOrigins, 'resolve' | 'originOf' | 'openAt'>;
  readonly units: UnitsAsSent;
}

export interface PlanOptions {
  readonly lock: boolean;
  readonly sight: LocationSight;
  /** The stores for whose parcels the member may answer, and so send a second one. */
  readonly answerableStoreIds: ReadonlySet<string>;
}

/** A parcel to open; it takes over the reference of an unanswered one, with what is known of that call (B1). */
export type PlannedParcel = Pick<NewParcel, 'storeId' | 'codOrderId' | 'orderId' | 'carrierAccountId'> &
  Partial<Pick<NewParcel, 'reference' | 'callStartedAt' | 'inputHash' | 'loginStamp' | 'fulfilmentId'>>;

/** What a dispatch request comes to before any carrier is asked. */
export interface DispatchPlan {
  readonly failures: readonly DispatchFailure[];
  readonly parcels: readonly PlannedParcel[];
  /** The parcels of the orders that are at a carrier already, or on their way: listed, never dispatched twice. */
  readonly live: readonly string[];
  /** The stock location each planned order leaves from, by order id. */
  readonly origins: ReadonlyMap<string, string>;
}

/** What the orders of one request share. */
interface Shared extends PlannedOrigins {
  readonly scope: TenantScope;
  readonly request: DispatchRequest;
  readonly accounts: ReadonlyMap<string, CarrierAccountRecord>;
  readonly parcelsOf: ReadonlyMap<string, readonly ParcelRecord[]>;
  /** The parcels of the orders that exchanges among them give back. */
  readonly originals: readonly ParcelRecord[];
  readonly short: ReadonlySet<string>;
  readonly answerableStoreIds: ReadonlySet<string>;
}

interface ChosenCarrier {
  readonly account: CarrierAccountRecord;
  readonly adapter: CarrierAdapter | undefined;
  readonly isExchange: boolean;
}

/** The parcel to go on with under its reference, and whether the carrier may have one that cannot be. */
interface EarlierParcel extends Pick<PreflightFacts, 'resendNotAllowed' | 'unanswered'> {
  readonly reused: ParcelRecord | undefined;
}

const failureOf = (codOrderId: string, reason: DispatchReason): DispatchFailure => ({
  codOrderId: codOrderId as Snowflake,
  reason,
  detail: null,
});

const originIdsOf = (origins: ReadonlyMap<string, PlannedOrigin>): ReadonlyMap<string, string> =>
  new Map([...origins].flatMap(([id, origin]) => (origin.kind === 'from' ? [[id, origin.originId]] : [])));

function whereUnitsAre(
  reason: DispatchReason,
  { id, storeId }: DispatchOrderFacts,
  origins: ReadonlyMap<string, PlannedOrigin>,
  sight: LocationSight,
): Pick<DispatchFailure, 'unitsAt'> {
  const origin = origins.get(id);
  const isSeen = sight.locations.has(storeId) && sight.units.has(storeId);
  if (reason !== 'locationShort' || origin?.kind !== 'locationShort' || !isSeen) return {};
  return { unitsAt: [...origin.unitsAt] };
}

/** Decides, order by order, what a dispatch request does (D5109, D5112, M11). */
export class DispatchPlanner {
  constructor(private readonly ports: PlannerPorts) {}

  /**
   * The plan of `request` within `caller`'s reach. With `lock` the orders in reach, and no other, stay as they were
   * read until the transaction ends; their rows are locked before the accounts, as in every flow that takes both.
   *
   * @throws {CarrierAccountRefusalError} `account-not-found` when the request names an account the business does not have.
   */
  async plan(caller: DispatchCaller, request: DispatchRequest, options: PlanOptions): Promise<DispatchPlan> {
    const { scope, storeIds } = caller;
    const places = await this.ports.orders.placesOf(scope, storeIds, request.ids);
    const reached = places.filter((place) => reachesOrder(caller, place)).map(({ id }) => id);
    const found = await this.ports.orders.findForDispatch(scope, storeIds, reached, options);
    const orders = new Map(found.filter((order) => reachesOrder(caller, order)).map((order) => [order.id, order]));
    const parcels = await this.ports.parcels.ofOrders(scope, [...orders.keys()]);
    const parcelsOf = new Map([...orders.keys()].map((id) => [id, parcels.filter((p) => p.codOrderId === id)]));
    const open = [...orders.values()].filter(({ id }) => parcelsOf.get(id)?.some(isLiveParcel) !== true);
    const accounts = await this.accountsOf(scope, request, open);
    const confirmed = open.filter(({ status }) => status === 'Confirmed');
    const short = await this.ports.stock.shortOrdersOf(scope, confirmed);
    const { sight, answerableStoreIds } = options;
    const leaving = await plannedOrigins(this.ports, scope, { orders: confirmed, request, sight, parcelsOf });
    const exchanged = open.flatMap(({ exchange }) => (exchange === null ? [] : [exchange.originalId]));
    const originals = await this.ports.parcels.ofOrders(scope, exchanged);
    const shared: Shared = { scope, request, accounts, parcelsOf, originals, short, answerableStoreIds, ...leaving };
    const planned: PlannedParcel[] = [];
    const failures = request.ids.filter((id) => !orders.has(id)).map((id) => failureOf(id, 'notFound'));
    for (const order of open) {
      const decided = await this.decide(shared, order);
      if (typeof decided === 'string')
        failures.push({ ...failureOf(order.id, decided), ...whereUnitsAre(decided, order, leaving.origins, sight) });
      else planned.push(decided);
    }
    return {
      failures,
      parcels: planned,
      live: parcels.filter(isLiveParcel).map(({ id }) => id),
      origins: originIdsOf(leaving.origins),
    };
  }

  private async accountsOf(
    scope: TenantScope,
    { agentId }: DispatchRequest,
    orders: readonly DispatchOrderFacts[],
  ): Promise<ReadonlyMap<string, CarrierAccountRecord>> {
    const own = orders.flatMap(({ carrierAccountId }) => (carrierAccountId === null ? [] : [carrierAccountId]));
    const ids = [...new Set(agentId === undefined ? own : [agentId])].sort(compareLockIds);
    const accounts = await this.ports.accounts.shareAll(scope, ids);
    if (agentId !== undefined && accounts.length === 0) {
      throw new CarrierAccountRefusalError(CARRIER_ACCOUNT_ERROR_CODES.NOT_FOUND);
    }
    return new Map(accounts.map((account) => [account.id, account]));
  }

  private async decide(shared: Shared, order: DispatchOrderFacts): Promise<PlannedParcel | DispatchReason> {
    const { request, accounts, originals, heldFulfilments } = shared;
    const { id: codOrderId, orderId, storeId, recipient, exchange } = order;
    // An order may still name an account deleted since: that is no carrier (M14).
    const account = accounts.get(request.agentId ?? order.carrierAccountId ?? '');
    if (account === undefined) return order.status === 'Confirmed' ? 'noCarrier' : 'notConfirmed';
    const adapter = this.ports.adapters.find(account.system);
    const carrier = { account, adapter, isExchange: exchange !== null };
    const { reused, ...unsure } = await this.earlierParcelOf(shared, order, carrier);
    const place = await this.ports.places.check(recipient.wilayaCode, recipient.communeOns);
    const refusal = refusalOf({
      status: order.status,
      phoneE164: recipient.phoneE164,
      accountStatus: account.status,
      ...adapterFactsOf(adapter),
      exchangeBlocked: isExchangeBlocked(exchange, originals, { accountId: account.id, adapter }),
      wilayaKnown: place.wilaya,
      communeKnown: place.commune,
      ...stockFactsOf(shared, codOrderId),
      ...unsure,
    });
    const fulfilmentId = heldFulfilments.get(codOrderId) ?? null;
    const parcel = { codOrderId, orderId, storeId, carrierAccountId: account.id, fulfilmentId };
    return refusal ?? { ...parcel, ...takenOverOf(reused) };
  }

  private async earlierParcelOf(
    { scope, request, parcelsOf, answerableStoreIds }: Shared,
    { id, storeId }: DispatchOrderFacts,
    carrier: ChosenCarrier,
  ): Promise<EarlierParcel> {
    const wantsAgain = request.retryUnanswered === true;
    const acceptsRisk = wantsAgain && answerableStoreIds.has(storeId);
    const unanswered = unansweredOf(parcelsOf.get(id) ?? []);
    const reused = await this.reusedOf(scope, unanswered, { ...carrier, acceptsRisk });
    const isUnsure = unanswered !== reused && !acceptsRisk;
    return { reused, resendNotAllowed: isUnsure && wantsAgain, unanswered: isUnsure };
  }

  private async reusedOf(
    scope: TenantScope,
    unanswered: ParcelRecord | undefined,
    carrier: ChosenCarrier & { readonly acceptsRisk: boolean },
  ): Promise<ParcelRecord | undefined> {
    const wantsASecond = carrier.acceptsRisk && !neverMakesASecond(carrier.adapter, carrier);
    if (unanswered === undefined || wantsASecond) return undefined;
    if (!canReuse(unanswered, carrier.account, carrier.adapter)) return undefined;
    const { codOrderId, storeId, fulfilmentId } = unanswered;
    if (fulfilmentId === null) return undefined;
    return (await this.ports.units.stillHeld(scope, { codOrderId, storeId, fulfilmentId })) ? unanswered : undefined;
  }
}

const adapterFactsOf = (adapter: CarrierAdapter | undefined): Pick<PreflightFacts, 'hasAdapter' | 'connectOnly'> => ({
  hasAdapter: adapter !== undefined,
  connectOnly: adapter?.capabilities.connectOnly === true,
});

const stockFactsOf = (
  { short, origins }: Shared,
  id: string,
): Pick<PreflightFacts, 'stockShort' | 'locationShort' | 'locationInDoubt'> => ({
  stockShort: short.has(id),
  locationShort: origins.get(id)?.kind === 'locationShort',
  locationInDoubt: origins.get(id)?.kind === 'locationInDoubt',
});

const takenOverOf = (reused: ParcelRecord | undefined): Partial<NewParcel> => {
  if (reused === undefined) return {};
  const { reference, callStartedAt, inputHash, loginStamp, fulfilmentId } = reused;
  return { reference, callStartedAt, inputHash, loginStamp, fulfilmentId };
};
