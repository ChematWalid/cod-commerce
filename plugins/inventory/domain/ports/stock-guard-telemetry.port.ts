import type { UnitsInTheWayKind } from '@cod/shared';
import type { StoreScope } from './stock-desk.port';

export interface StockGuardTelemetry {
  removalBlocked(store: StoreScope, variantIds: readonly string[], kinds: ReadonlySet<UnitsInTheWayKind>): void;
  keptUnderNewOptions(store: StoreScope, variantIds: readonly string[]): void;
}
