import type { TenantScope, UnitsInDoubtView } from '@cod/shared';
import type { OpenShipment } from '../domain/open-shipment';
import type { StockDeskPorts } from '../domain/ports/stock-desk.port';
import { ordersSeenAmong } from './open-shipments';

export type DoubtsByVariant = ReadonlyMap<string, readonly UnitsInDoubtView[]>;

const NONE: DoubtsByVariant = new Map();

export class DoubtedUnits {
  constructor(private readonly ports: Pick<StockDeskPorts, 'shipments' | 'visibleOrders'>) {}

  async of(scope: TenantScope, storeIds: readonly string[], variantIds: readonly string[]): Promise<DoubtsByVariant> {
    if (variantIds.length === 0) return NONE;
    const { shipments, visibleOrders } = this.ports;
    const open = await shipments.openOrAnswered(scope, storeIds, variantIds);
    const inDoubt = open.filter(({ isInDoubt }) => isInDoubt);
    const visible = await ordersSeenAmong(visibleOrders, { scope }, inDoubt);
    const ofVariant = new Map<string, readonly UnitsInDoubtView[]>();
    for (const shipment of inDoubt) {
      const { variantId } = shipment;
      ofVariant.set(variantId, withUnits(ofVariant.get(variantId) ?? [], numberedFor(visible, shipment)));
    }
    return ofVariant;
  }
}

const numberedFor = (
  visible: ReadonlySet<string>,
  { codOrderId, orderNumber, units }: OpenShipment,
): UnitsInDoubtView => ({ units, orderNumber: visible.has(codOrderId) ? orderNumber : null });

function withUnits(views: readonly UnitsInDoubtView[], view: UnitsInDoubtView): readonly UnitsInDoubtView[] {
  const known = views.find(({ orderNumber }) => orderNumber === view.orderNumber);
  if (known === undefined) return [...views, view];
  return views.map((each) => (each === known ? { ...each, units: each.units + view.units } : each));
}
