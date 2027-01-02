import { DELIVERY_PRICING_LIMITS } from '@cod/shared';
import { PricingOptionsFullError } from '../domain/errors';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import type { FeeGroupPorts } from './fee-group-ports';

export async function lockRoomForAnOption(
  ports: FeeGroupPorts,
  tx: OperationContext,
  scope: StoreScope,
): Promise<void> {
  await ports.storeDefaults.lockedDefaultGroupOf(tx, scope);
  const kept = await ports.groups.count(tx, scope);
  if (kept >= DELIVERY_PRICING_LIMITS.pricingOptionsPerStore) throw new PricingOptionsFullError();
}
