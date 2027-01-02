import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { expect, it, vi } from 'vitest';
import { VendureAdministratorNames } from '../../infrastructure/detail/administrator-names.adapter';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));

interface Asked {
  readonly where: object;
  readonly select: object;
}

function names() {
  const find = vi.fn<(asked: Asked) => Promise<object[]>>(() =>
    Promise.resolve([{ id: 4, firstName: 'Amina', lastName: '' }]),
  );
  const connection = { getRepository: () => ({ find }) } as unknown as TransactionalConnection;
  return { find, adapter: new VendureAdministratorNames(connection) };
}

it('reads the names of many members of the business at once, removed ones too, and nothing else of them', async () => {
  const { find, adapter } = names();

  const named = await adapter.namesOf(SCOPE, [4, 5]);

  expect(named).toEqual(new Map([[4, 'Amina']]));
  expect(find).toHaveBeenCalledTimes(1);
  const [asked] = find.mock.calls[0] ?? [];
  expect(asked?.where).toMatchObject({ customFields: { businessId: '9' } });
  expect(asked?.where).not.toHaveProperty('deletedAt');
  expect(asked?.select).toEqual({ id: true, firstName: true, lastName: true });
});

it('asks for nobody when no member is named', async () => {
  const { find, adapter } = names();

  expect(await adapter.namesOf(SCOPE, [])).toEqual(new Map());
  expect(find).not.toHaveBeenCalled();
});
