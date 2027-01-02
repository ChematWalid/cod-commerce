import type { TenantTransaction } from '@cod/plugin-tenancy';
import type { AdministratorService, RequestContext } from '@vendure/core';
import { expect, it, vi } from 'vitest';
import { FinanceDesk } from '../../api/finance-desk';

vi.mock('@cod/plugin-tenancy', async (original) => ({
  ...(await original<typeof import('@cod/plugin-tenancy')>()),
  tenantOf: () => ({ businessId: '9101' }),
}));

it('reads in one snapshot of its own business, which refuses a write', async () => {
  const [asked, inSnapshot] = [{} as RequestContext, {} as RequestContext];
  const snapshot = vi.fn<TenantTransaction['snapshot']>((_ctx, _scope, work) => work(inSnapshot));
  const run = vi.fn<TenantTransaction['run']>();
  const transactions = { snapshot, run } as unknown as TenantTransaction;
  const desk = new FinanceDesk(transactions, {} as AdministratorService);

  const read = await desk.read(asked, (scope) => Promise.resolve(scope));

  expect(snapshot).toHaveBeenCalledWith(asked, { businessId: '9101' }, expect.any(Function));
  expect(read).toMatchObject({ businessId: '9101', ctx: inSnapshot });
  expect(run).not.toHaveBeenCalled();
});
