import type { BuiltInRoleKey, Snowflake, TenantScope } from '@cod/shared';
import type { BusinessRole } from '../business-role';
import type { OperationContext } from './operation-context';

/** What an edit of a custom role, or a new shipped template of a built-in one, writes. */
export type BusinessRolePatch = Pick<BusinessRole, 'name' | 'nameKey' | 'description' | 'permissions' | 'updatedAt'>;

/** The business roles of a tenant. */
export interface BusinessRoleRepositoryPort {
  insert(ctx: OperationContext, scope: TenantScope, role: BusinessRole): Promise<void>;
  /** Every role of the business. */
  all(ctx: OperationContext, scope: TenantScope): Promise<readonly BusinessRole[]>;
  findBuiltIn(ctx: OperationContext, scope: TenantScope, key: BuiltInRoleKey): Promise<BusinessRole | undefined>;
  update(ctx: OperationContext, scope: TenantScope, id: Snowflake, patch: BusinessRolePatch): Promise<void>;
  delete(ctx: OperationContext, scope: TenantScope, id: Snowflake): Promise<void>;
}
