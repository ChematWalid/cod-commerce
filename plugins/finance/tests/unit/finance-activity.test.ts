import type { ClientIpResolver } from '@cod/plugin-rate-limit';
import type { ActivityRecordEvent } from '@cod/plugin-rbac/member-access';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type EventBus, RequestContext } from '@vendure/core';
import { expect, it, vi } from 'vitest';
import { FinanceActivityAdapter } from '../../infrastructure/finance-activity.adapter';

it('an activity entry names the business alone, so that it needs no request', async () => {
  const publish = vi.fn<(event: ActivityRecordEvent) => Promise<void>>(() => Promise.resolve());
  const activity = new FinanceActivityAdapter({ publish } as unknown as EventBus, {} as ClientIpResolver);
  const scope = new RequestTenantScope(RequestContext.empty(), toBusinessId('9'));

  await activity.record({ scope, actorId: undefined }, 'expense-added', '42');

  const [[event] = []] = publish.mock.calls;
  expect(event?.scope).toEqual({ businessId: '9' });
  expect(event?.scope).not.toBeInstanceOf(RequestTenantScope);
  expect(event?.entry).toMatchObject({ entityId: '42', actorAdministratorId: null, diff: {} });
});
