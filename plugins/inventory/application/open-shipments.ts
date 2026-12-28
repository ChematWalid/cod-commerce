import { ShipmentOpenError } from '../domain/errors';
import type { StockCaller, StockDeskPorts } from '../domain/ports/stock-desk.port';
import { assertNoOpenShipment } from './no-open-shipment';

type ShipmentPorts = Pick<StockDeskPorts, 'shipments' | 'visibleOrders'>;

export async function openShipmentsOf(
  ports: ShipmentPorts,
  caller: StockCaller,
  variantIds: readonly string[],
): Promise<ReadonlyMap<string, ShipmentOpenError>> {
  const open = new Map<string, ShipmentOpenError>();
  if (variantIds.length === 0 || (await ports.shipments.ofVariants(caller, variantIds)).length === 0) return open;
  for (const variantId of variantIds) {
    try {
      await assertNoOpenShipment(ports, caller, [variantId]);
    } catch (error: unknown) {
      if (!(error instanceof ShipmentOpenError)) throw error;
      open.set(variantId, error);
    }
  }
  return open;
}
