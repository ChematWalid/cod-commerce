import { describe, expect, it } from 'vitest';
import { SpamRuleNotFoundError, SpamRuleOutdatedError } from '../../domain/errors';
import { callerOf, DRAFT, refOf, S1, serviceOf } from '../fakes/spam-rules-world';

const SMALLER = { ...DRAFT, name: 'Small orders', conditions: [{ field: 'quantity', op: 'lte', value: 1 }] };

describe('two people changing one spam rule', () => {
  it('keeps the edit of one when the other, whose page is older, turns the rule off', async () => {
    const { service, state } = serviceOf();
    const shown = await service.create(callerOf(), S1, DRAFT);
    await service.update(callerOf(), refOf(S1, shown), SMALLER);
    state.locks.length = 0;

    const off = await service.setEnabled(callerOf(), { storeId: S1, id: shown.id }, false);

    expect(off).toMatchObject({ ...SMALLER, enabled: false });
    expect(state.locks).toEqual([S1]);
  });

  it('refuses a full save of a version somebody changed meanwhile, and keeps theirs', async () => {
    const { service } = serviceOf();
    const shown = await service.create(callerOf(), S1, DRAFT);
    await service.setEnabled(callerOf(), { storeId: S1, id: shown.id }, false);

    const late = service.update(callerOf(), refOf(S1, shown), SMALLER);

    await expect(late).rejects.toBeInstanceOf(SpamRuleOutdatedError);
    expect(await service.list(callerOf(), S1)).toMatchObject([{ ...DRAFT, enabled: false }]);
  });

  it('never turns on a rule that no longer reads', async () => {
    const { service, store } = serviceOf();
    const broken = await service.create(callerOf(), S1, { ...DRAFT, enabled: false });
    store.list = () => Promise.resolve([{ ...broken, conditions: [], invalid: true }]);

    const on = service.setEnabled(callerOf(), { storeId: S1, id: broken.id }, true);

    await expect(on).rejects.toBeInstanceOf(SpamRuleNotFoundError);
  });
});
