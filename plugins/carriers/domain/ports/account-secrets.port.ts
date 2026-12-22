import type { CarrierCredentialView, TenantScope } from '@cod/shared';

/** The credentials of carrier accounts by field key (D5104). Writes join the scope's transaction. */
export interface AccountSecrets {
  put(scope: TenantScope, accountId: string, values: Readonly<Record<string, string>>): Promise<void>;
  /** What is shown of every stored credential of the business, by account id then field key. */
  states(scope: TenantScope): Promise<ReadonlyMap<string, Readonly<Record<string, CarrierCredentialView>>>>;
  /**
   * The values themselves, for a call to the carrier: never log or return them. One removed while they are read is left
   * out, so the caller reads the account again before it uses them ({@link isSameSave}).
   */
  reveal(scope: TenantScope, accountId: string): Promise<Readonly<Record<string, string>>>;
  removeAll(scope: TenantScope, accountId: string): Promise<void>;
}
