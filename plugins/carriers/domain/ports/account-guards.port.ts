import type { TenantScope } from '@cod/shared';

/** Whether an account still has work at its carrier, which a delete must not cut off (M13). */
export interface AccountUsage {
  isInUse(scope: TenantScope, accountId: string): Promise<boolean>;
  parcelsAwaitingAnswer(scope: TenantScope, accountId: string): Promise<number>;
  /** How many of its parcels are at the carrier, neither delivered, returned nor deleted there. */
  parcelsOnTheWay(scope: TenantScope, accountId: string): Promise<number>;
}

/** Drops an account from the stores of the business that dispatch with it by default. */
export interface StoreDefaults {
  clear(scope: TenantScope, accountId: string): Promise<void>;
}

/** Forgets the products a deleted account held at its carrier: their ids are worth nothing without it. */
export interface AccountProducts {
  removeAll(scope: TenantScope, accountId: string): Promise<void>;
}

/** A team member who can be the one who delivers. */
export interface CarrierMember {
  /** The administrator id, as orders name their assignee. */
  readonly id: string;
  readonly name: string | null;
  /** Active and not removed. */
  readonly active: boolean;
}

/** The members of the scope's business, removed ones included. */
export interface CarrierMembers {
  list(scope: TenantScope): Promise<readonly CarrierMember[]>;
}
