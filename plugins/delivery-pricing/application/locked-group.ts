import { DeliveryFeeGroupNotFoundError, StaleFeeGroupError } from '../domain/errors';
import type { FeeGroupHeader, FeeGroupRecord } from '../domain/fee-group';
import { groupIdOf } from '../domain/group-id';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import type { FeeGroupPorts } from './fee-group-ports';

/** The work of a bulk write on the store's group, given the transactional context and the group as read under lock. */
export type LockedGroupWork = (tx: OperationContext, group: FeeGroupRecord) => Promise<void>;

/** Which group a bulk write locks: the store's group `rawId`, through `ports`, in the request `ctx`. */
export interface LockedGroupTarget {
  readonly ports: FeeGroupPorts;
  readonly ctx: OperationContext;
  readonly scope: StoreScope;
  readonly rawId: string;
  readonly expectedUpdatedAt?: string | null | undefined;
}

/**
 * Refuses a save of prices read before the group's last write. `locked` is the row as read under `FOR UPDATE`, so no
 * write lands between this check and the save; every price write moves `updatedAt`.
 *
 * @throws {StaleFeeGroupError} when `expectedUpdatedAt` is sent and is not the group's.
 */
function assertCurrent(locked: FeeGroupHeader, expectedUpdatedAt: string | null | undefined): void {
  if (expectedUpdatedAt === undefined || expectedUpdatedAt === null) return;
  if (Date.parse(expectedUpdatedAt) !== locked.updatedAt.getTime()) throw new StaleFeeGroupError(locked.id);
}

export async function withLockedGroup(
  { ports, ctx, scope, rawId, expectedUpdatedAt }: LockedGroupTarget,
  work: LockedGroupWork,
): Promise<FeeGroupRecord> {
  const id = groupIdOf(rawId);
  if (id === undefined) throw new DeliveryFeeGroupNotFoundError();
  return ports.transaction.run(ctx, scope, async (tx) => {
    const locked = await ports.groups.lock(tx, scope, id);
    if (locked === undefined) throw new DeliveryFeeGroupNotFoundError();
    assertCurrent(locked, expectedUpdatedAt);
    const group = await ports.groups.find(tx, scope, id);
    if (group === undefined) throw new DeliveryFeeGroupNotFoundError();
    await work(tx, group);
    await ports.news.pricesChanged(tx, scope);
    const written = await ports.groups.find(tx, scope, id);
    if (written === undefined) throw new DeliveryFeeGroupNotFoundError();
    return written;
  });
}
