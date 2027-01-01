import type { EveryStorePermissions } from '@cod/plugin-tenancy';
import type { PermissionKey } from '@cod/shared';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { StudyScopes } from '../../api/study-scopes';

vi.mock('@cod/plugin-tenancy', async (original) => ({
  ...(await original<typeof import('@cod/plugin-tenancy')>()),
  tenantOf: () => ({ businessId: '9101' }),
}));

const scopesOfHolder = (...held: PermissionKey[]) =>
  new StudyScopes({
    heldOf: (_ctx: RequestContext, keys: readonly PermissionKey[]) =>
      Promise.resolve(new Set(keys.filter((key) => held.includes(key)))),
  } as unknown as EveryStorePermissions);
const scopeOfHolder = (...held: PermissionKey[]) =>
  scopesOfHolder(...held).ofHolderOnEveryStore({} as RequestContext, 'finance.study.view', 'finance.study.manage');

describe('the scope of a study caller', () => {
  it('is their business when they hold every key', async () => {
    expect((await scopeOfHolder('finance.study.view', 'finance.study.manage')).businessId).toBe('9101');
  });

  it('is refused when one of two keys is missing', async () => {
    await expect(scopeOfHolder('finance.study.view')).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('a figure of finance', () => {
  it.each<[boolean, PermissionKey[]]>([
    [true, ['finance.carrier-cash.view']],
    [false, ['finance.study.view']],
  ])('is seen: %s, by who holds %j on every store', async (isSeen, held) => {
    const key = 'finance.carrier-cash.view';

    expect(await scopesOfHolder(...held).isHeldOnEveryStore({} as RequestContext, key)).toBe(isSeen);
  });
});
