import { ShipmentOpenError } from '../domain/errors';
import type { StockCaller, StockDeskPorts } from '../domain/ports/stock-desk.port';

export async function assertNoOpenShipment(
  { shipments, visibleOrders }: Pick<StockDeskPorts, 'shipments' | 'visibleOrders'>,
  caller: StockCaller,
  lockedVariantIds: readonly string[],
): Promise<void> {
  const open = await shipments.ofVariants(caller, lockedVariantIds);
  const [first] = open;
  if (first === undefined) return;
  const orderIds = open.flatMap(({ codOrderId }) => codOrderId ?? []);
  const visible = await visibleOrders.among(caller, orderIds);
  const named = open.find(({ codOrderId }) => codOrderId !== null && visible.has(codOrderId));
  throw new ShipmentOpenError(named ?? { ...first, orderNumber: null });
}
