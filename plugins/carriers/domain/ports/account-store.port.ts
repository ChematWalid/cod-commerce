import type { CarrierAccountStatus, TenantScope } from '@cod/shared';

/** A connected account as stored (D5105). */
export interface CarrierAccountRecord {
  readonly id: string;
  readonly system: string;
  readonly name: string;
  readonly status: CarrierAccountStatus;
  readonly autoValidate: boolean;
  readonly writeOpeningNote: boolean;
  readonly openingAllowed: boolean;
  readonly overweightAllowanceKg: number | null;
  readonly overweightRate: number | null;
  readonly volumetricAllowance: number | null;
  readonly returnFeeHome: number | null;
  readonly returnFeeDesk: number | null;
  readonly config: Readonly<Record<string, string>>;
  readonly assigneeId: string | null;
  readonly webhookKey: string;
  readonly credentialsVersion: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** What connecting a carrier sets; refund rates have their own route (D5106). */
export type NewCarrierAccount = Omit<
  CarrierAccountRecord,
  'status' | 'returnFeeHome' | 'returnFeeDesk' | 'credentialsVersion' | 'createdAt' | 'updatedAt'
>;

type Changeable = Omit<CarrierAccountRecord, 'id' | 'system' | 'webhookKey' | 'createdAt' | 'updatedAt'>;
/** What a save may change (undefined: unchanged); the system and the webhook key never do. */
export type CarrierAccountPatch = { readonly [K in keyof Changeable]?: Changeable[K] | undefined };

/** The business's carrier accounts; another business's or a deleted one is not found. */
export interface CarrierAccountStore {
  /** A fresh id, so an adapter can be shown the account it is asked about before the row exists. */
  newId(): string;
  /** Oldest first. */
  list(scope: TenantScope): Promise<readonly CarrierAccountRecord[]>;
  find(scope: TenantScope, id: string): Promise<CarrierAccountRecord | null>;
  /** Like {@link find}, with the row locked `FOR UPDATE` until the scope's transaction ends (M13). */
  lock(scope: TenantScope, id: string): Promise<CarrierAccountRecord | null>;
  insert(scope: TenantScope, account: NewCarrierAccount): Promise<void>;
  /** The one way to change an account: every call moves `updatedAt` forward, which {@link isSameSave} relies on. */
  update(scope: TenantScope, id: string, patch: CarrierAccountPatch): Promise<void>;
  markDeleted(scope: TenantScope, id: string): Promise<void>;
}

/** Whether nobody saved the account between two reads of it, even to put the same values back. */
export const isSameSave = (now: CarrierAccountRecord, before: CarrierAccountRecord): boolean =>
  now.credentialsVersion === before.credentialsVersion && now.updatedAt.getTime() === before.updatedAt.getTime();
