import { DoubtedUnits } from '../../application/doubted-units';
import type { VisibleOrders } from '../../domain/ports/stock-desk.port';
import type { UnitsInDoubt } from '../../domain/ports/units-in-doubt.port';

export const doubtedUnitsAmong = (rows: readonly UnitsInDoubt[], visibleOrders: VisibleOrders): DoubtedUnits =>
  new DoubtedUnits({ reads: { ofVariants: () => Promise.resolve(rows) }, visibleOrders });
