import { ShipmentOpenError } from '../domain/errors';
import type { StockCaller, StockDeskPorts } from '../domain/ports/stock-desk.port';

export async function assertNoOpenShipment(
  { shipments }: Pick<StockDeskPorts, 'shipments'>,
  caller: StockCaller,
  lockedVariantIds: readonly string[],
): Promise<void> {
  const open = await shipments.ofVariants(caller, lockedVariantIds);
  if (open.length > 0) throw new ShipmentOpenError(open);
}
