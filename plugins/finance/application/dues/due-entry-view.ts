import type { DueEntryView } from '@cod/shared';
import type { DueEntry } from '../../domain/dues/due';

export const dueEntryView = ({
  occurredAt,
  id,
  kind,
  amount,
  walletId,
  method,
  correctsId,
  actorId,
  note,
}: DueEntry): DueEntryView => ({
  ...{ id, kind, amount, occurredAt: occurredAt.toISOString() },
  ...{ walletId, method, correctsId, actorId, note },
});
