import type { TenantScope, UnitsInDoubtView } from '@cod/shared';
import type { VisibleOrders } from '../domain/ports/stock-desk.port';
import type { UnitsInDoubt, UnitsInDoubtReads } from '../domain/ports/units-in-doubt.port';

export interface DoubtedUnitsPorts {
  readonly reads: UnitsInDoubtReads;
  readonly visibleOrders: VisibleOrders;
}

export type DoubtsByVariant = ReadonlyMap<string, readonly UnitsInDoubtView[]>;

const NONE: DoubtsByVariant = new Map();

export class DoubtedUnits {
  constructor(private readonly ports: DoubtedUnitsPorts) {}

  async of(scope: TenantScope, storeIds: readonly string[], variantIds: readonly string[]): Promise<DoubtsByVariant> {
    if (variantIds.length === 0) return NONE;
    const rows = await this.ports.reads.ofVariants(scope, storeIds, variantIds);
    if (rows.length === 0) return NONE;
    const orderIds = [...new Set(rows.map(({ codOrderId }) => codOrderId))];
    const visible = await this.ports.visibleOrders.among({ scope }, orderIds);
    const ofVariant = new Map<string, readonly UnitsInDoubtView[]>();
    for (const row of rows) {
      ofVariant.set(row.variantId, withRow(ofVariant.get(row.variantId) ?? [], numberedFor(visible, row)));
    }
    return ofVariant;
  }
}

const numberedFor = (
  visible: ReadonlySet<string>,
  { codOrderId, orderNumber, units }: UnitsInDoubt,
): UnitsInDoubtView => ({ units, orderNumber: visible.has(codOrderId) ? orderNumber : null });

function withRow(views: readonly UnitsInDoubtView[], view: UnitsInDoubtView): readonly UnitsInDoubtView[] {
  const unnamed = views.find(({ orderNumber }) => orderNumber === null);
  if (view.orderNumber !== null || unnamed === undefined) return [...views, view];
  return views.map((each) => (each === unnamed ? { ...each, units: each.units + view.units } : each));
}
