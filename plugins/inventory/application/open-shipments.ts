import { ShipmentOpenError } from '../domain/errors';
import type { OpenShipment } from '../domain/open-shipment';
import type { StockCaller, StockDeskPorts, VisibleOrders } from '../domain/ports/stock-desk.port';

type ShipmentPorts = Pick<StockDeskPorts, 'shipments' | 'visibleOrders'>;

const NONE: ReadonlySet<string> = new Set();

export async function ordersSeenAmong(
  visibleOrders: VisibleOrders,
  caller: Pick<StockCaller, 'scope'>,
  shipments: readonly Pick<OpenShipment, 'codOrderId'>[],
): Promise<ReadonlySet<string>> {
  const orderIds = [...new Set(shipments.flatMap(({ codOrderId }) => codOrderId ?? []))];
  return orderIds.length === 0 ? NONE : visibleOrders.among(caller, orderIds);
}

function refusalOf(open: readonly OpenShipment[], visible: ReadonlySet<string>): ShipmentOpenError | undefined {
  const named = open.find(({ codOrderId }) => codOrderId !== null && visible.has(codOrderId));
  const [first] = open;
  if (named !== undefined) return new ShipmentOpenError(named);
  return first === undefined ? undefined : new ShipmentOpenError({ ...first, orderNumber: null });
}

export async function assertNoOpenShipment(
  { shipments, visibleOrders }: ShipmentPorts,
  caller: StockCaller,
  lockedVariantIds: readonly string[],
): Promise<void> {
  const open = await shipments.ofVariants(caller.scope, [caller.storeId], lockedVariantIds);
  const refusal = refusalOf(open, await ordersSeenAmong(visibleOrders, caller, open));
  if (refusal !== undefined) throw refusal;
}

export async function openShipmentsOf(
  { shipments, visibleOrders }: ShipmentPorts,
  caller: StockCaller,
  variantIds: readonly string[],
): Promise<ReadonlyMap<string, ShipmentOpenError>> {
  if (variantIds.length === 0) return new Map();
  const open = await shipments.ofVariants(caller.scope, [caller.storeId], variantIds);
  const visible = await ordersSeenAmong(visibleOrders, caller, open);
  return new Map(
    variantIds.flatMap((variantId) => {
      const refusal = refusalOf(
        open.filter((shipment) => shipment.variantId === variantId),
        visible,
      );
      return refusal === undefined ? [] : [[variantId, refusal] as const];
    }),
  );
}
