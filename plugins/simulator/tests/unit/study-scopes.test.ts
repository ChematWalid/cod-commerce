import type { PlatformStoreLookup } from '@cod/plugin-tenancy';
import { vendurePermissionName } from '@cod/shared';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { StudyScopes } from '../../api/study-scopes';

vi.mock('@cod/plugin-tenancy', async (original) => ({
  ...(await original<typeof import('@cod/plugin-tenancy')>()),
  tenantOf: () => ({ businessId: '9101' }),
}));

const KEY = 'finance.study.view';

const holderOn = (...channelIds: number[]): RequestContext => {
  const channelPermissions = channelIds.map((id) => ({ id, permissions: [vendurePermissionName(KEY)] }));
  return { session: { user: { channelPermissions } } } as unknown as RequestContext;
};

const scopeOver = (ctx: RequestContext, ...stores: { channelId: number; status: string }[]) => {
  const lookup = { findStoreAccess: () => Promise.resolve(stores) } as unknown as PlatformStoreLookup;
  return new StudyScopes(lookup).ofHolderOnEveryStore(ctx, KEY);
};

describe('the stores a study caller must hold the key on', () => {
  it('leave out an archived store', async () => {
    const scope = await scopeOver(
      holderOn(1),
      { channelId: 1, status: 'active' },
      { channelId: 2, status: 'archived' },
    );

    expect(scope.businessId).toBe('9101');
  });

  it('are every active store', async () => {
    const attempt = scopeOver(holderOn(1), { channelId: 1, status: 'active' }, { channelId: 2, status: 'active' });

    await expect(attempt).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('refuse a business whose stores are all archived', async () => {
    const attempt = scopeOver(holderOn(1), { channelId: 1, status: 'archived' });

    await expect(attempt).rejects.toBeInstanceOf(ForbiddenError);
  });
});
