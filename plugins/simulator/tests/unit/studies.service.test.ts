import { calculateStudy, FINANCE_DEFAULTS } from '@cod/shared';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { MAX_STUDIES } from '../../domain/constants';
import { StudiesFullError, StudyKeyReusedError, StudyNotFoundError } from '../../domain/errors';
import { BUSINESS_RETURN_FEE, INPUTS, SCOPE, studiesWorld } from '../fakes/studies-world';

const BODY = { name: 'Desk lamp', inputs: INPUTS };

describe('saved studies', () => {
  it('answers a study with the results of its inputs, the same when it is reopened', async () => {
    const { service } = studiesWorld();

    const saved = await service.create(SCOPE, BODY, randomUUID());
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
    const { id } = await service.create(SCOPE, BODY, randomUUID());
    const inputs = { ...INPUTS, salePrice: 4500 };

    const updated = await service.update(SCOPE, id, { name: 'Lamp', inputs });

    expect(updated).toMatchObject({ id, name: 'Lamp', inputs, outputs: calculateStudy(inputs) });
  });

  it('copies the inputs of a study under the given name', async () => {
    const { service } = studiesWorld();
    const { id } = await service.create(SCOPE, BODY, randomUUID());

    const copy = await service.duplicate(SCOPE, id, 'Copy', randomUUID());
    const listed = await service.list(SCOPE);

    expect(copy).toMatchObject({ id: '2', name: 'Copy', inputs: INPUTS });
    expect(listed.map(({ name }) => name)).toEqual(['Copy', 'Desk lamp']);
  });

  it('starts a new study with the default fees and the USD rate of the newest one', async () => {
    const { service } = studiesWorld();

    const first = await service.defaults(SCOPE, true);
    await service.create(SCOPE, BODY, randomUUID());
    await service.create(SCOPE, { ...BODY, inputs: { ...INPUTS, usdRate: 250 } }, randomUUID());
    const next = await service.defaults(SCOPE, true);

    expect(first).toEqual({ returnFee: BUSINESS_RETURN_FEE, codFee: 0, usdRate: null });
    expect(next).toEqual({ returnFee: BUSINESS_RETURN_FEE, codFee: 0, usdRate: 250 });
  });

  it('starts with the product default for a reader who may not see the return fee of the business', async () => {
    const { service } = studiesWorld();

    expect(await service.defaults(SCOPE, false)).toMatchObject({ returnFee: FINANCE_DEFAULTS.returnFee });
  });

  it('refuses a new study and a copy at the limit, counted under the lock of the business', async () => {
    const { service, studies, lockedBusinesses } = studiesWorld();
    for (let index = 0; index < MAX_STUDIES - 1; index += 1)
      await studies.insert(SCOPE, BODY, { idempotencyKey: randomUUID(), bodyHash: '' });

    await service.create(SCOPE, BODY, randomUUID());
    const created = service.create(SCOPE, BODY, randomUUID());
    const copied = service.duplicate(SCOPE, '1', 'Copy', randomUUID());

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
      service.duplicate(SCOPE, '9', 'Copy', randomUUID()),
      service.remove(SCOPE, '9'),
    ];

    for (const attempt of attempts) await expect(attempt).rejects.toThrow(StudyNotFoundError);
  });

  it('deletes a study', async () => {
    const { service, studies } = studiesWorld();
    const { id } = await service.create(SCOPE, BODY, randomUUID());

    await service.remove(SCOPE, id);

    expect(studies.rows).toEqual([]);
  });

  it('records who changed which study, and nothing for a refusal', async () => {
    const { service, recorded, changes, faults } = studiesWorld();

    const { id } = await service.create(SCOPE, BODY, randomUUID());
    await service.update(SCOPE, id, { ...BODY, name: 'Lamp' });
    const copy = await service.duplicate(SCOPE, id, 'Copy', randomUUID());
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

  it('writes and records nothing for an update that changes nothing', async () => {
    const { service, studies, recorded, changes } = studiesWorld();
    const saved = await service.create(SCOPE, BODY, randomUUID());
    const update = vi.spyOn(studies, 'update');
    const sameValues = { name: BODY.name, inputs: Object.fromEntries(Object.entries(INPUTS).toReversed()) };

    const answer = await service.update(SCOPE, saved.id, sameValues as typeof BODY);

    expect(answer).toEqual(saved);
    expect(update).not.toHaveBeenCalled();
    expect(recorded).toEqual([['create', saved.id]]);
    expect(changes).toHaveLength(1);
  });

  it('answers a repeated create with the first study, as it stands now, and records it once', async () => {
    const { service, studies, recorded, changes } = studiesWorld();
    const key = randomUUID();
    const first = await service.create(SCOPE, BODY, key);
    const changed = await service.update(SCOPE, first.id, { ...BODY, name: 'Lamp' });

    const repeated = await service.create(SCOPE, BODY, key);

    expect(repeated).toEqual(changed);
    expect(studies.rows).toHaveLength(1);
    expect(recorded).toEqual([
      ['create', first.id],
      ['update', first.id],
    ]);
    expect(changes).toHaveLength(2);
  });

  it('answers a repeated copy with the first copy, even when its source is gone', async () => {
    const { service, studies, recorded } = studiesWorld();
    const { id } = await service.create(SCOPE, BODY, randomUUID());
    const key = randomUUID();
    const first = await service.duplicate(SCOPE, id, 'Copy', key);
    await service.remove(SCOPE, id);

    const repeated = await service.duplicate(SCOPE, id, 'Copy', key);

    expect(repeated).toEqual(first);
    expect(studies.rows).toHaveLength(1);
    expect(recorded.filter(([change]) => change === 'duplicate')).toHaveLength(1);
  });

  it('answers the study that took the last place when its create is repeated', async () => {
    const { service, studies } = studiesWorld();
    for (let index = 0; index < MAX_STUDIES - 1; index += 1) {
      await studies.insert(SCOPE, BODY, { idempotencyKey: randomUUID(), bodyHash: '' });
    }
    const key = randomUUID();
    const last = await service.create(SCOPE, BODY, key);

    await expect(service.create(SCOPE, BODY, key)).resolves.toEqual(last);
    expect(studies.rows).toHaveLength(MAX_STUDIES);
  });

  it('refuses a key sent again for another body, another source or another action', async () => {
    const { service, studies } = studiesWorld();
    const key = randomUUID();
    const { id } = await service.create(SCOPE, BODY, key);
    const copyKey = randomUUID();
    const copy = await service.duplicate(SCOPE, id, 'Copy', copyKey);

    const attempts = [
      service.create(SCOPE, { ...BODY, name: 'Lamp' }, key),
      service.duplicate(SCOPE, id, 'Copy', key),
      service.duplicate(SCOPE, copy.id, 'Copy', copyKey),
    ];

    for (const attempt of attempts) await expect(attempt).rejects.toThrow(StudyKeyReusedError);
    expect(studies.rows).toHaveLength(2);
  });

  it('signals a fault, records no success and passes the fault on', async () => {
    const { service, studies, recorded, changes, faults } = studiesWorld();
    const fault = new Error('database is down');
    vi.spyOn(studies, 'insert').mockRejectedValue(fault);

    await expect(service.create(SCOPE, BODY, randomUUID())).rejects.toBe(fault);

    expect(faults).toEqual([{ change: 'create', businessId: SCOPE.businessId, fault }]);
    expect([...recorded, ...changes]).toEqual([]);
  });
});
