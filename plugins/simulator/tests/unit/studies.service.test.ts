import { calculateStudy } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { MAX_STUDIES } from '../../domain/constants';
import { StudiesFullError, StudyNotFoundError } from '../../domain/errors';
import { INPUTS, SCOPE, studiesWorld } from '../fakes/studies-world';

const BODY = { name: 'Desk lamp', inputs: INPUTS };

describe('saved studies', () => {
  it('answers a study with the results of its inputs, the same when it is reopened', async () => {
    const { service } = studiesWorld();

    const saved = await service.create(SCOPE, BODY);
    const reopened = await service.get(SCOPE, saved.id);

    expect(saved).toEqual({
      id: '1',
      ...BODY,
      outputs: calculateStudy(INPUTS),
      createdAt: '2026-12-28T10:00:00.000Z',
      updatedAt: '2026-12-28T10:00:00.000Z',
    });
    expect(reopened).toEqual(saved);
  });

  it('works the results out again when the inputs change', async () => {
    const { service } = studiesWorld();
    const { id } = await service.create(SCOPE, BODY);
    const inputs = { ...INPUTS, salePrice: 4500 };

    const updated = await service.update(SCOPE, id, { name: 'Lamp', inputs });

    expect(updated).toMatchObject({ id, name: 'Lamp', inputs, outputs: calculateStudy(inputs) });
  });

  it('copies the inputs of a study under the given name', async () => {
    const { service } = studiesWorld();
    const { id } = await service.create(SCOPE, BODY);

    const copy = await service.duplicate(SCOPE, id, 'Copy');
    const listed = await service.list(SCOPE);

    expect(copy).toMatchObject({ id: '2', name: 'Copy', inputs: INPUTS });
    expect(listed.map(({ name }) => name)).toEqual(['Copy', 'Desk lamp']);
  });

  it('starts a new study with the default fees and the USD rate of the newest one', async () => {
    const { service } = studiesWorld();

    const first = await service.defaults(SCOPE);
    await service.create(SCOPE, BODY);
    await service.create(SCOPE, { ...BODY, inputs: { ...INPUTS, usdRate: 250 } });
    const next = await service.defaults(SCOPE);

    expect(first).toEqual({ returnFee: 200, codFee: 0, usdRate: null });
    expect(next).toEqual({ returnFee: 200, codFee: 0, usdRate: 250 });
  });

  it('refuses a new study and a copy at the limit, counted under the lock of the business', async () => {
    const { service, studies, lockedBusinesses } = studiesWorld();
    for (let index = 0; index < MAX_STUDIES - 1; index += 1) await studies.insert(SCOPE, BODY);

    await service.create(SCOPE, BODY);
    const created = service.create(SCOPE, BODY);
    const copied = service.duplicate(SCOPE, '1', 'Copy');

    await expect(created).rejects.toThrow(StudiesFullError);
    await expect(copied).rejects.toThrow(StudiesFullError);
    expect(studies.rows).toHaveLength(MAX_STUDIES);
    expect(lockedBusinesses).toEqual([SCOPE.businessId, SCOPE.businessId, SCOPE.businessId]);
  });

  it('answers an unknown study as not found, whatever is asked of it', async () => {
    const { service } = studiesWorld();

    const attempts = [
      service.get(SCOPE, '9'),
      service.update(SCOPE, '9', BODY),
      service.duplicate(SCOPE, '9', 'Copy'),
      service.remove(SCOPE, '9'),
    ];

    for (const attempt of attempts) await expect(attempt).rejects.toThrow(StudyNotFoundError);
  });

  it('deletes a study', async () => {
    const { service, studies } = studiesWorld();
    const { id } = await service.create(SCOPE, BODY);

    await service.remove(SCOPE, id);

    expect(studies.rows).toEqual([]);
  });

  it('records who changed which study, and nothing for a refusal', async () => {
    const { service, recorded, changes, faults } = studiesWorld();

    const { id } = await service.create(SCOPE, BODY);
    await service.update(SCOPE, id, BODY);
    const copy = await service.duplicate(SCOPE, id, 'Copy');
    await service.remove(SCOPE, copy.id);
    await expect(service.remove(SCOPE, copy.id)).rejects.toThrow(StudyNotFoundError);

    expect(recorded).toEqual([
      ['create', id],
      ['update', id],
      ['duplicate', copy.id],
      ['delete', copy.id],
    ]);
    expect(changes.map(({ change, studyId }) => [change, studyId])).toEqual(recorded);
    expect(faults).toEqual([]);
  });

  it('signals a fault, records no success and passes the fault on', async () => {
    const { service, studies, recorded, changes, faults } = studiesWorld();
    const fault = new Error('database is down');
    vi.spyOn(studies, 'insert').mockRejectedValue(fault);

    await expect(service.create(SCOPE, BODY)).rejects.toBe(fault);

    expect(faults).toEqual([{ change: 'create', businessId: SCOPE.businessId, fault }]);
    expect([...recorded, ...changes]).toEqual([]);
  });
});
