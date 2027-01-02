import type { StockCountView } from '@cod/shared';
import { StockItemNotFoundError } from '../domain/errors';
import { storePlacesOf } from '../domain/locations/store-places';
import type { StoreLocations } from '../domain/ports/locations.port';
import type { AwaitingPickup, StockCaller, StockDeskPorts } from '../domain/ports/stock-desk.port';
import type { CountBasis } from './count-basis.service';
import { ordersSeenAmong } from './open-shipments';

export interface CountQuestionPorts extends Pick<StockDeskPorts, 'items' | 'places' | 'visibleOrders'> {
  readonly basis: Pick<CountBasis, 'shipmentsAt'>;
  readonly locations: Pick<StoreLocations, 'ofStore'>;
  readonly awaiting: AwaitingPickup;
}

interface CountAsked {
  readonly itemId: string;
  readonly locationId?: string | undefined;
  readonly seesUnits: boolean;
}

export class CountQuestions {
  constructor(private readonly ports: CountQuestionPorts) {}

  async of(caller: StockCaller, { itemId, locationId, seesUnits }: CountAsked): Promise<StockCountView> {
    const { items, places, visibleOrders, basis } = this.ports;
    const item = await items.findById(caller, itemId);
    if (item === null) throw new StockItemNotFoundError();
    const { variantId } = item;
    const { id: at } = await places.openAt(caller, locationId);
    const asked = await basis.shipmentsAt(caller, { variantId, at });
    const visible = await ordersSeenAmong(visibleOrders, caller, asked);
    const awaitingPickup = await this.awaitingPickupAt(caller, variantId, at);
    const questions = asked.map(({ fulfilmentId, units, codOrderId, orderNumber, parcel }) => ({
      ...{ shipmentId: fulfilmentId, units, orderNumber: visible.has(codOrderId) ? orderNumber : null },
      ...{ packedAt: parcel.packedAt.toISOString(), company: parcel.company },
    }));
    if (!seesUnits) return { questions, awaitingPickup };
    const onHand = (await places.unitsAt(caller, [variantId], at)).get(variantId) ?? 0;
    return { questions, awaitingPickup, onHand };
  }

  private async awaitingPickupAt(caller: StockCaller, variantId: string, at: string): Promise<number> {
    const waiting = await this.ports.awaiting.ofVariant(caller, variantId);
    if (waiting.length === 0) return 0;
    const { openOrDefault } = storePlacesOf(await this.ports.locations.ofStore(caller));
    return waiting
      .filter(({ locationId }) => openOrDefault(locationId) === at)
      .reduce((sum, { units }) => sum + units, 0);
  }
}
