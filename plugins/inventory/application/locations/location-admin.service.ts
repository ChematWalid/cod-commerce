import { ACTIVITY_ACTIONS as A, type LocationChange, type LocationDetails } from '@cod/shared';
import { unfinishedShipment } from '../../domain/errors';
import {
  LocationAwaitsAnswerError,
  LocationIsSendingError,
  LocationNotFoundError,
} from '../../domain/locations/errors';
import {
  addedLocation,
  assertMayBeDefault,
  assertMayClose,
  assertMayStopShipping,
  assertRoomForAnother,
  type StockLocation,
} from '../../domain/locations/stock-location';
import type { LocationPorts } from '../../domain/ports/locations.port';
import type { ShippingOrder } from '../../domain/ports/placed-moves.port';
import type { StockCaller, StockRequest, StoreScope } from '../../domain/ports/stock-desk.port';
import { ordersSeenAmong } from '../open-shipments';
import { claimRequest } from '../repeated-request';

type AdminPorts = Pick<LocationPorts, 'locations' | 'elsewhere' | 'placed' | 'visibleOrders' | 'requests' | 'activity'>;

const fieldsChangedBy = (change: LocationChange, location: StockLocation): (keyof LocationChange)[] =>
  (Object.keys(change) as (keyof LocationChange)[]).filter((field) => change[field] !== location[field]);

export class LocationAdminService {
  constructor(
    private readonly ports: AdminPorts,
    private readonly now: () => Date,
  ) {}

  ofStore(store: StoreScope): Promise<readonly StockLocation[]> {
    return this.ports.locations.ofStore(store);
  }

  async create(caller: StockCaller, details: LocationDetails, request: StockRequest): Promise<string> {
    const { id: locationId, isRepeated } = await claimRequest(this.ports, caller, request);
    if (isRepeated) return locationId;
    assertRoomForAnother(await this.ports.locations.lock(caller, 'update'));
    await this.ports.locations.insert(caller, addedLocation(locationId, details));
    await this.ports.activity.recordLocation(caller, { action: A.LOCATION_CREATED, locationId, name: details.name });
    return locationId;
  }

  async change(caller: StockCaller, locationId: string, change: LocationChange): Promise<void> {
    const { location } = await this.locked(caller, locationId);
    const changedFields = fieldsChangedBy(change, location);
    if (changedFields.length === 0) return;
    if (change.shipsFromHere === false) assertMayStopShipping(location);
    await this.ports.locations.change(caller, locationId, change);
    await this.ports.activity.recordLocation(caller, {
      action: A.LOCATION_UPDATED,
      locationId,
      name: change.name ?? location.name,
      changedFields,
    });
  }

  async makeDefault(caller: StockCaller, locationId: string): Promise<void> {
    const { location, all } = await this.locked(caller, locationId);
    if (location.isDefault) return;
    assertMayBeDefault(location);
    for (const { id } of all.filter(({ isDefault }) => isDefault)) {
      await this.ports.locations.change(caller, id, { isDefault: false });
    }
    await this.ports.locations.change(caller, locationId, { isDefault: true });
    await this.record(caller, A.LOCATION_DEFAULT_CHANGED, location);
  }

  async close(caller: StockCaller, locationId: string): Promise<void> {
    const { location } = await this.locked(caller, locationId);
    if (!location.isOpen) return;
    assertMayClose(location, await this.ports.elsewhere.isAnyAt(caller, locationId));
    await this.assertNothingLeaves(caller, locationId);
    await this.ports.locations.change(caller, locationId, { isOpen: false, closedAt: this.now() });
    await this.record(caller, A.LOCATION_CLOSED, location);
  }

  async reopen(caller: StockCaller, locationId: string): Promise<void> {
    const { location } = await this.locked(caller, locationId);
    if (location.isOpen) return;
    await this.ports.locations.change(caller, locationId, { isOpen: true, closedAt: null });
    await this.record(caller, A.LOCATION_REOPENED, location);
  }

  private async assertNothingLeaves(caller: StockCaller, locationId: string): Promise<void> {
    const shipping = await this.ports.placed.ordersShippingFrom(caller, locationId);
    if (shipping.length === 0) return;
    const awaiting = shipping.filter(({ isAwaitingAnswer }) => isAwaitingAnswer);
    if (awaiting.length > 0) throw new LocationAwaitsAnswerError(await this.numberSeenIn(caller, awaiting));
    const unfinished = shipping.filter(({ isBeingSent }) => !isBeingSent);
    if (unfinished.length > 0) throw unfinishedShipment(await this.numberSeenIn(caller, unfinished));
    throw new LocationIsSendingError();
  }

  private async numberSeenIn(caller: StockCaller, orders: readonly ShippingOrder[]): Promise<string | null> {
    const visible = await ordersSeenAmong(this.ports.visibleOrders, caller, orders);
    return orders.find(({ codOrderId }) => visible.has(codOrderId))?.orderNumber ?? null;
  }

  private async locked(
    caller: StockCaller,
    locationId: string,
  ): Promise<{ location: StockLocation; all: readonly StockLocation[] }> {
    const all = await this.ports.locations.lock(caller, 'update');
    const location = all.find(({ id }) => id === locationId);
    if (location === undefined) throw new LocationNotFoundError();
    return { location, all };
  }

  private record(
    caller: StockCaller,
    action: (typeof A)[keyof typeof A],
    { id: locationId, name }: StockLocation,
  ): Promise<void> {
    return this.ports.activity.recordLocation(caller, { action, locationId, name });
  }
}
