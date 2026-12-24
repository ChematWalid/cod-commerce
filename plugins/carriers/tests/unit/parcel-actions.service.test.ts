import { type ParcelActionKind, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ParcelActions, type ParcelActionsPorts } from '../../application/parcel-actions.service';
import type { NewParcelAction, ParcelActionRecord } from '../../domain/parcel-action';
import type { ParcelRecord } from '../../domain/parcel';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';

const SCOPE = { businessId: toBusinessId('9') };

/** The groups of parcels that `start` puts in one job each, for parcels of the accounts `accountIds`. */
async function jobsOf(kind: ParcelActionKind, accountIds: readonly string[], batch: number): Promise<string[][]> {
  const parcels = accountIds.map((carrierAccountId, index) => ({
    id: String(index + 1),
    storeId: '3',
    carrierAccountId,
    trackingNumber: 'T',
  }));
  let rows: readonly NewParcelAction[] = [];
  let ids = 100;
  const ports: ParcelActionsPorts = {
    actions: {
      newId: () => String((ids += 1)),
      insertAbsent: (_scope, inserted) => {
        rows = inserted;
        return Promise.resolve();
      },
      ofBatch: () => Promise.resolve(rows as readonly ParcelActionRecord[]),
      openOf: () => Promise.resolve([]),
    },
    parcels: { byIds: () => Promise.resolve(parcels as ParcelRecord[]) },
    accounts: {
      shareAll: (_scope, shared) =>
        Promise.resolve(shared.map((id) => ({ id, system: 'demo' }) as CarrierAccountRecord)),
    },
    adapters: { actionBatchOf: () => batch },
    announcer: { opened: () => Promise.resolve() },
  };
  await new ParcelActions(ports).start(SCOPE, { kind, parcelIds: parcels.map(({ id }) => id), requestedById: null });
  const groups = new Map<string, string[]>();
  for (const { groupId, parcelId } of rows) groups.set(groupId, [...(groups.get(groupId) ?? []), parcelId]);
  return [...groups.values()];
}

describe('the jobs of a bulk request', () => {
  it.each([
    [1, [['1'], ['2'], ['3'], ['4'], ['5']]],
    [2, [['1', '3'], ['2', '5'], ['4']]],
    [
      Infinity,
      [
        ['1', '3', '4'],
        ['2', '5'],
      ],
    ],
  ])('hold parcels of one account, %s at most', async (batch, jobs) => {
    expect(await jobsOf('validate', ['7', '8', '7', '7', '8'], batch)).toEqual(jobs);
  });
});
