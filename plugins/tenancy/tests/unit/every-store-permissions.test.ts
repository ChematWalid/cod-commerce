import { vendurePermissionName } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { EveryStorePermissions } from '../../api/every-store-permissions';
import type { PlatformStorePort } from '../../domain/ports/platform-store.port';

vi.mock('../../api/tenant-of', () => ({ tenantOf: () => ({ businessId: '9101' }) }));

const VIEW = 'finance.wallets.view';
const MANAGE = 'finance.wallets.manage';
type Key = typeof VIEW | typeof MANAGE;

const memberHolding = (byChannel: Readonly<Record<number, readonly Key[]>>): RequestContext => {
  const channelPermissions = Object.entries(byChannel).map(([id, keys]) => ({
    id: Number(id),
    permissions: keys.map(vendurePermissionName),
  }));
  return { session: { user: { channelPermissions } } } as unknown as RequestContext;
};

const heldOver = async (ctx: RequestContext, ...stores: { channelId: number; status: string }[]): Promise<Key[]> => {
  const platform = { findStoreAccess: () => Promise.resolve(stores) } as unknown as PlatformStorePort;
  return [...(await new EveryStorePermissions(platform).heldOf(ctx, [VIEW, MANAGE]))];
};

const [FIRST, SECOND] = [
  { channelId: 1, status: 'active' },
  { channelId: 2, status: 'active' },
];

describe('the permissions held on every store', () => {
  it('leave out one that a store of the business lacks', async () => {
    expect(await heldOver(memberHolding({ 1: [VIEW, MANAGE], 2: [VIEW] }), FIRST, SECOND)).toEqual([VIEW]);
  });

  it('do not ask an archived store', async () => {
    const archived = { channelId: 2, status: 'archived' };

    expect(await heldOver(memberHolding({ 1: [VIEW] }), FIRST, archived)).toEqual([VIEW]);
  });

  it('are none in a business without a live store', async () => {
    expect(await heldOver(memberHolding({ 1: [VIEW] }), { channelId: 1, status: 'archived' })).toEqual([]);
  });

  it('are none for a caller without a session', async () => {
    expect(await heldOver({} as RequestContext, FIRST)).toEqual([]);
  });
});
