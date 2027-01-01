import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { OverdueDispatches } from '../../application/overdue-dispatches.service';
import { OVERDUE_RUN_PARCELS } from '../../domain/constants';
import type { OverdueParcel } from '../../domain/ports/overdue-dispatch.port';
import { SCOPE } from './accounts-world';

const NOW = new Date('2026-12-22T10:00:00Z');
const parcels = (count: number): OverdueParcel[] =>
  Array.from({ length: count }, (_, index) => ({
    id: String(index + 1),
    businessId: toBusinessId(String((index % 2) + 1)),
    since: new Date(index),
  }));

function worldOf(
  waiting: OverdueParcel[],
  isBroken: (id: string) => boolean = () => false,
  isClosed: (businessId: string) => boolean = () => false,
) {
  const ended: string[] = [];
  const told: unknown[] = [];
  const service = new OverdueDispatches({
    due: {
      overdue: ({ after, limit }) => {
        const later = waiting.filter(({ id, since }) => !ended.includes(id) && since > (after?.since ?? new Date(-1)));
        return Promise.resolve(later.slice(0, limit));
      },
    },
    scopes: {
      of: (businessId) =>
        isClosed(businessId) ? Promise.reject(new TypeError('synthetic')) : Promise.resolve({ ...SCOPE, businessId }),
    },
    runner: {
      endOverdue: (_scope, id) => {
        if (isBroken(id)) return Promise.reject(new RangeError('synthetic'));
        return Promise.resolve(ended.push(id) > 0);
      },
    },
    signals: { giveUpFailed: (failed) => told.push(failed) },
    now: () => NOW,
  });
  return { service, ended, told };
}

describe('OverdueDispatches', () => {
  it('ends the others when one parcel fails, and names the one that did', async () => {
    const { service, ended, told } = worldOf(parcels(3), (id) => id === '1');

    const counts = await service.endAll();

    expect(counts).toEqual({ ended: 2 });
    expect(ended).toEqual(['2', '3']);
    expect(told).toEqual([{ businessId: '1', parcelId: '1', error: 'RangeError' }]);
  });

  it('ends the parcels of other businesses when one business cannot be opened', async () => {
    const { service, ended, told } = worldOf(parcels(3), undefined, (businessId) => businessId === '1');

    await service.endAll();

    expect(ended).toEqual(['2']);
    expect(told).toEqual([
      { businessId: '1', parcelId: '1', error: 'TypeError' },
      { businessId: '1', parcelId: '3', error: 'TypeError' },
    ]);
  });

  it('is not held up by a whole page of parcels that fail', async () => {
    const { service, ended } = worldOf(parcels(OVERDUE_RUN_PARCELS + 1), (id) => Number(id) <= OVERDUE_RUN_PARCELS);

    await service.endAll();

    expect(ended).toEqual([String(OVERDUE_RUN_PARCELS + 1)]);
  });

  it('ends no more than its limit in a run, and goes on in the next', async () => {
    const { service, ended } = worldOf(parcels(OVERDUE_RUN_PARCELS + 1));

    const runs = [await service.endAll(), await service.endAll()];

    expect(runs).toEqual([{ ended: OVERDUE_RUN_PARCELS }, { ended: 1 }]);
    expect(new Set(ended).size).toBe(OVERDUE_RUN_PARCELS + 1);
  });
});
