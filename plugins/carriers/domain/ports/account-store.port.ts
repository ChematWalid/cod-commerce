import type { CarrierAccountStatus, CarrierPriceProblem, TenantScope } from '@cod/shared';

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
  /** The carrier could not say whether the saved credentials work. */
  readonly credentialsUnchecked: boolean;
  /** When the price sync looks at the account next; null for never by itself. */
  readonly pricesDueAt: Date | null;
  readonly pricesSyncedAt: Date | null;
  readonly pricesProblem: CarrierPriceProblem | null;
  readonly silentSince: Date | null;
  readonly unansweredAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** What connecting a carrier sets; refund rates have their own route (D5106). */
export type NewCarrierAccount = Omit<
  CarrierAccountRecord,
  | 'status'
  | 'returnFeeHome'
  | 'returnFeeDesk'
  | 'credentialsVersion'
  | 'pricesSyncedAt'
  | 'pricesProblem'
  | 'silentSince'
  | 'unansweredAt'
  | 'createdAt'
  | 'updatedAt'
>;

type Changeable = Omit<CarrierAccountRecord, 'id' | 'system' | 'webhookKey' | 'createdAt' | 'updatedAt'>;
/** What a save may change (undefined: unchanged); the system and the webhook key never do. */
export type CarrierAccountPatch = { readonly [K in keyof Changeable]?: Changeable[K] | undefined };

/** What the platform notes about an account by itself. */
export type CarrierAccountNote = Partial<
  Pick<
    CarrierAccountRecord,
    'credentialsUnchecked' | 'pricesDueAt' | 'pricesSyncedAt' | 'pricesProblem' | 'silentSince' | 'unansweredAt'
  >
>;
/** What the row must still say for a note to be written. */
export type CarrierAccountNoteGuard = Partial<Pick<CarrierAccountRecord, 'credentialsVersion' | 'unansweredAt'>> & {
  readonly pricesDueAt?: Date;
};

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
  /** The one way to save an account: every call moves `updatedAt` forward, which {@link isSameSave} relies on. */
  update(scope: TenantScope, id: string, patch: CarrierAccountPatch): Promise<void>;
  /**
   * Writes a note on a live account while the row still matches `guard`, and says whether it did. It is not a save:
   * `updatedAt` stays, so it never refuses the edit of a merchant.
   */
  note(scope: TenantScope, id: string, note: CarrierAccountNote, guard?: CarrierAccountNoteGuard): Promise<boolean>;
  markDeleted(scope: TenantScope, id: string): Promise<void>;
}

/** Whether nobody saved the account between two reads of it, even to put the same values back. */
export const isSameSave = (now: CarrierAccountRecord, before: CarrierAccountRecord): boolean =>
  now.credentialsVersion === before.credentialsVersion && now.updatedAt.getTime() === before.updatedAt.getTime();
