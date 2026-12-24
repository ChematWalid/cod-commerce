import type { CarrierCredentialView, TenantScope } from '@cod/shared';

/** The credentials of carrier accounts by field key (D5104). Writes join the scope's transaction. */
export interface AccountSecrets {
  put(scope: TenantScope, accountId: string, values: Readonly<Record<string, string>>): Promise<void>;
  /** What is shown of every stored credential of the business, by account id then field key. */
  states(scope: TenantScope): Promise<ReadonlyMap<string, Readonly<Record<string, CarrierCredentialView>>>>;
  /**
   * The values themselves, for a call to the carrier: never log or return them. One removed while they are read is left
   * out, so the caller reads the account again before it uses them (`isSameSave`).
   *
   * @param keys the fields to read; every stored one when absent.
   * @throws {CarrierFieldsError} naming as `required` the ones that can no longer be decrypted: they must be typed again.
   */
  reveal(scope: TenantScope, accountId: string, keys?: readonly string[]): Promise<Readonly<Record<string, string>>>;
  removeAll(scope: TenantScope, accountId: string): Promise<void>;
}
