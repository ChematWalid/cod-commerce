import type { TenantScope } from '@cod/shared';
import { assertShelfHolds } from '../domain/adjustment';
import { answeredBy, type AskedShipment, bookedWithout, canBeAsked, type ShipmentAnswer } from '../domain/count-basis';
import { MovementPlaceRequiredError, ShipmentOpenError } from '../domain/errors';
import { countedIn, leftWithAny } from '../domain/locations/parcel-out';
import { storePlacesOf } from '../domain/locations/store-places';
import { shelfChangeOf } from '../domain/movement';
import type { OpenShipment } from '../domain/open-shipment';
import type { StoreLocations } from '../domain/ports/locations.port';
import type {
  AnsweredCount,
  CountBooks,
  CountReach,
  ItemRef,
  MovementDraft,
  StockItems,
} from '../domain/ports/movement-recorder.port';
import type { ParcelOrigins } from '../domain/ports/placed-moves.port';
import type { OpenShipments, StockPlaces, StoreScope, VisibleOrders } from '../domain/ports/stock-desk.port';
import { ordersSeenAmong } from './open-shipments';

export interface CountBasisPorts {
  readonly shipments: Pick<OpenShipments, 'openOrAnswered'>;
  readonly visibleOrders: VisibleOrders;
  readonly locations: Pick<StoreLocations, 'ofStore'>;
  readonly places: Pick<StockPlaces, 'unitsAt'>;
  readonly origins: Pick<ParcelOrigins, 'lockedOutsOfOrders' | 'setOuts'>;
  readonly items: Pick<StockItems, 'countsOf'>;
}

interface CountPlace {
  readonly variantId: string;
  readonly at: string | null;
  readonly answers?: readonly ShipmentAnswer[];
}

const NOT_ASKED = { isBeingSent: false, isWaitingItsTurn: false, isInDoubt: false } as const;

export class CountBasis implements CountBooks {
  constructor(private readonly ports: CountBasisPorts) {}

  async shipmentsAt(store: StoreScope, { variantId, at, answers = [] }: CountPlace): Promise<readonly AskedShipment[]> {
    const { shipments, locations } = this.ports;
    const answeredIds = answers.map(({ shipmentId }) => shipmentId);
    const open = await shipments.openOrAnswered(store.scope, [store.storeId], [variantId], answeredIds);
    if (open.length === 0) return [];
    const { openOrDefault } = storePlacesOf(await locations.ofStore(store));
    const here = open.filter(({ parcel }) => at === null || openOrDefault(parcel?.originId ?? null) === at);
    const unfinished = here.find((shipment) => !canBeAsked(shipment));
    if (unfinished !== undefined) throw await this.refusalOf(store.scope, unfinished);
    return here.filter(canBeAsked);
  }

  async booked(scope: TenantScope, typed: MovementDraft, reach: CountReach): Promise<MovementDraft> {
    const { item, links } = typed;
    const { countsEveryLocation, answers = [] } = reach;
    const at = countsEveryLocation ? null : links.locationId;
    if (at === undefined) throw new MovementPlaceRequiredError();
    const store = { scope, storeId: item.storeId };
    const asked = await this.shipmentsAt(store, { variantId: item.variantId, at, answers });
    const countedShipments = answeredBy(asked, answers);
    if (countedShipments.length === 0) return typed;
    const booked = { ...bookedWithout(typed, countedShipments), countedShipments };
    const there = await this.ports.places.unitsAt(store, [item.variantId], links.locationId);
    assertShelfHolds(there.get(item.variantId) ?? 0, shelfChangeOf(booked));
    return booked;
  }

  async keepAnswers(scope: TenantScope, item: ItemRef, { shipments, answers }: AnsweredCount): Promise<void> {
    const orderIds = shipments.filter(({ isCounted }) => isCounted).map(({ codOrderId }) => codOrderId);
    if (orderIds.length === 0) return;
    const counted = new Set(answers.filter(({ isCounted }) => isCounted).map(({ shipmentId }) => shipmentId));
    const { origins, items } = this.ports;
    const count = (await items.countsOf(scope, item))?.shelf ?? 0;
    for (const [parcelId, outs] of await origins.lockedOutsOfOrders(scope, orderIds)) {
      if (leftWithAny(outs, counted)) await origins.setOuts(scope, parcelId, countedIn(outs, item.variantId, count));
    }
  }

  private async refusalOf(scope: TenantScope, shipment: OpenShipment): Promise<ShipmentOpenError> {
    const visible = await ordersSeenAmong(this.ports.visibleOrders, { scope }, [shipment]);
    const orderNumber = visible.size === 0 ? null : shipment.orderNumber;
    return new ShipmentOpenError({ ...NOT_ASKED, orderNumber });
  }
}
