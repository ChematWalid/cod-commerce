import { asOperationContext as asRbacContext, MemberAccessService } from '@cod/plugin-rbac/member-access';
import { requestContextOf, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { MemberStatus, PermissionKey, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';
import { activityNameOf } from '../domain/member-activity';
import { TeamMemberEntity } from './team-member.entity';

/** The permission that lets a member see, and so be handed, a store's orders (R3). */
const ORDERS_VIEW: PermissionKey = 'orders.view';

/** Where a member holds `orders.view`: every store, or the selected ones (rbac's reach, shared by all its roles, D54). */
export interface OrdersViewAccess {
  readonly storeAccess: 'all' | 'selected';
  readonly storeIds: readonly string[];
}

/** A member with an administrator account, as distribution hands it orders (D4408). Ids are decimal strings. */
export interface AssignableMemberRecord {
  readonly memberId: string;
  readonly administratorId: string;
  /** The display name, or null while the member has none; never an address. */
  readonly name: string | null;
  readonly status: MemberStatus;
  readonly removedAt: Date | null;
  readonly receivingOrders: boolean;
  readonly maxOpenOrders: number | null;
  /** Null when none of the member's roles holds `orders.view`. */
  readonly ordersView: OrdersViewAccess | null;
}

/** A scope without a request context: rbac's reads need the caller's (and its transaction's) connection. */
export class AssignableMembersScopeError extends Error {
  constructor() {
    super('Assignable members are read with a request scope');
    this.name = 'AssignableMembersScopeError';
  }
}

/**
 * Every member of one business who has an administrator account, with where they may see orders, for distribution
 * (D4408). Business-scoped with no actor, unlike the members list (D211); a member of another business is never read.
 * Every read runs on the scope's request context, so a pick reads inside its own transaction (M10).
 */
@Injectable()
export class AssignableMembersReader {
  private readonly members: TenantRepository<TeamMemberEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly access: MemberAccessService,
  ) {
    this.members = repositories.for(TeamMemberEntity);
  }

  /** The business's members with an administrator, removed ones included, by administrator id. */
  async list(scope: TenantScope): Promise<readonly AssignableMemberRecord[]> {
    const request = requestContextOf(scope);
    if (request === undefined) throw new AssignableMembersScopeError();
    const ctx = asRbacContext(request);
    // One after the other: inside a transaction they share one pg client, which runs a single query at a time.
    const rows = await this.members.find(scope, {
      where: { administratorId: Not(IsNull()) },
      order: { administratorId: 'ASC' },
    });
    const holders = await this.access.accessOfHolders(ctx, scope);
    const rolePermissions = await this.access.rolePermissions(ctx, scope);
    return rows.map((row) => {
      const held = holders.get(row.administratorId ?? 0);
      const viewsOrders = held?.roles.some((role) => rolePermissions.get(role.id)?.includes(ORDERS_VIEW)) === true;
      return {
        memberId: row.id,
        administratorId: String(row.administratorId),
        name: activityNameOf(row),
        status: row.status,
        removedAt: row.removedAt,
        receivingOrders: row.receivingOrders,
        maxOpenOrders: row.maxOpenOrders,
        ordersView:
          held !== undefined && viewsOrders ? { storeAccess: held.storeAccess, storeIds: held.storeIds } : null,
      };
    });
  }
}
