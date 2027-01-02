import type { TenantScope } from '@cod/shared';

/** Whether a business has neither added a cost that comes back nor said that it has none. */
export abstract class FixedCosts {
  abstract areUntold(scope: TenantScope): Promise<boolean>;
}
