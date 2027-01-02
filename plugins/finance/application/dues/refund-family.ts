import type { TenantScope } from '@cod/shared';
import { type Due, type DueStanding, dueStateOf } from '../../domain/dues/due';
import type { RefundOrder } from '../../domain/dues/proposal';
import type { RefundSources } from '../../domain/ports/refund-sources.port';
import type { DuePorts } from './due-ports';

export type OtherRefunds = (refund: Due) => readonly DueStanding[];

const idsOf = (orders: readonly RefundOrder[] = []): readonly string[] => orders.map(({ id }) => id);

export async function lockFamilyOf(
  sources: RefundSources,
  tx: TenantScope,
  codOrderId: string,
): Promise<readonly RefundOrder[]> {
  const read = async () => (await sources.familiesOf(tx, [codOrderId])).get(codOrderId) ?? [];
  await sources.lockOrders(tx, idsOf(await read()));
  return read();
}

export async function otherRefundsOf(
  { dues, sources }: Pick<DuePorts, 'dues' | 'sources'>,
  scope: TenantScope,
  codOrderIds: readonly string[],
): Promise<OtherRefunds> {
  const families = await sources.familiesOf(scope, codOrderIds);
  const familyOf = (id: string): ReadonlySet<string> => new Set([id, ...idsOf(families.get(id))]);
  const orderIds = new Set(codOrderIds.flatMap((id) => [...familyOf(id)]));
  const { refunds, entries } = await dues.refundsOfOrders(scope, [...orderIds]);
  return ({ id, codOrderId }) => {
    const family = familyOf(codOrderId);
    return refunds
      .filter((refund) => refund.id !== id && family.has(refund.codOrderId))
      .map((refund) => dueStateOf(entries.filter(({ dueId }) => dueId === refund.id)));
  };
}
