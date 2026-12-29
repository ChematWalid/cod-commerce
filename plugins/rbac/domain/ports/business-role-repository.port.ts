import type { BuiltInRoleKey, Snowflake, TenantScope } from '@cod/shared';
import type { BusinessRole } from '../business-role';
import type { OperationContext } from './operation-context';

/** What an edit of a custom role writes. */
export type BusinessRolePatch = Pick<BusinessRole, 'name' | 'nameKey' | 'description' | 'permissions' | 'updatedAt'>;

/** What a changed template writes to its built-in role; the stored name stays, since a business's own role may hold the new one. */
export type BuiltInRolePatch = Pick<BusinessRole, 'description' | 'permissions' | 'updatedAt'>;

/** The business roles of a tenant. */
export interface BusinessRoleRepositoryPort {
  insert(ctx: OperationContext, scope: TenantScope, role: BusinessRole): Promise<void>;
  /** Every role of the business. */
  all(ctx: OperationContext, scope: TenantScope): Promise<readonly BusinessRole[]>;
  findBuiltIn(ctx: OperationContext, scope: TenantScope, key: BuiltInRoleKey): Promise<BusinessRole | undefined>;
  update(
    ctx: OperationContext,
    scope: TenantScope,
    id: Snowflake,
    patch: BusinessRolePatch | BuiltInRolePatch,
  ): Promise<void>;
  delete(ctx: OperationContext, scope: TenantScope, id: Snowflake): Promise<void>;
}
