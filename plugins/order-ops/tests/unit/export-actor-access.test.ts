import type { EveryStorePermissions, MemberContexts, MemberRef } from '@cod/plugin-tenancy';
import { type PermissionKey, toBusinessId } from '@cod/shared';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { ExportActorAccess } from '../../infrastructure/export-actor-access';

const BUSINESS = toBusinessId('9101');
const ACTOR = { administratorId: 5, businessId: BUSINESS };
const KEY = 'finance.carrier-cash.view';
const MEMBER = { member: true } as unknown as RequestContext;

function accessOver({ exists = true, isMember = true, held = [KEY] as PermissionKey[] }) {
  const asked: MemberRef[] = [];
  const administrator = exists ? { user: { id: 77, roles: [] } } : null;
  const connection = { getRepository: () => ({ findOne: () => Promise.resolve(administrator) }) };
  const members = { of: (ref: MemberRef) => (asked.push(ref), Promise.resolve(isMember ? MEMBER : undefined)) };
  const everyStore = {
    heldOf: (ctx: RequestContext, keys: readonly PermissionKey[]) =>
      Promise.resolve(new Set(ctx === MEMBER ? keys.filter((key) => held.includes(key)) : [])),
  };
  const access = new ExportActorAccess(
    connection as unknown as TransactionalConnection,
    members as unknown as MemberContexts,
    everyStore as unknown as EveryStorePermissions,
  );
  return { asked, holds: () => access.holdsOnEveryStore({} as RequestContext, ACTOR, '3', KEY) };
}

describe("an export worker's check of a key on every store", () => {
  it('asks as the member who requested the export, with the roles they hold now', async () => {
    const { asked, holds } = accessOver({});

    expect(await holds()).toBe(true);
    expect(asked).toEqual([{ businessId: BUSINESS, userId: '77', channelId: '3' }]);
  });

  it.each([
    ['a store of the business lacks the key', { held: [] }],
    ['the member is gone from the store', { isMember: false }],
    ['the account is gone', { exists: false }],
  ])('is refused when %s', async (_case, world) => {
    expect(await accessOver(world).holds()).toBe(false);
  });
});
