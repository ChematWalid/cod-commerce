import type { TenantScope } from '@cod/shared';

/** The names of a business's costs, by id. */
export abstract class ExpenseNames {
  abstract namesOf(scope: TenantScope, ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
